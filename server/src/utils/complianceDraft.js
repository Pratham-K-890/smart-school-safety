const Issue = require('../models/Issue');
const Asset = require('../models/Asset');
const Drill = require('../models/Drill');
const Inspection = require('../models/Inspection');
const ApiError = require('./ApiError');
const { chatJson } = require('./llm');
const { combinedScore, riskLevel } = require('./scoring');

const DAY = 86400000;
const URGENCIES = ['immediate', 'within_30_days', 'within_90_days'];

/** Facts for one school, taken from the database. Counts and checklist labels only, no personal data. */
async function gatherReportData(school) {
  const now = new Date();
  const d90 = new Date(now.getTime() - 90 * DAY);
  const in30 = new Date(now.getTime() + 30 * DAY);
  const sid = school._id;
  const open = { school: sid, status: { $ne: 'resolved' } };
  const [safety, inclusivity, openIssues, resolved90, poorAssets, overdue, due30, drills, lastDrill] = await Promise.all([
    Inspection.findOne({ school: sid, type: 'safety' }).sort({ createdAt: -1 }),
    Inspection.findOne({ school: sid, type: 'inclusivity' }).sort({ createdAt: -1 }),
    Issue.find(open).select('priority category createdAt').lean(),
    Issue.countDocuments({ school: sid, status: 'resolved', resolvedAt: { $gte: d90 } }),
    Asset.find({ school: sid, condition: { $in: ['poor', 'critical'] } }).limit(10).select('name type condition').lean(),
    Asset.countDocuments({ school: sid, $or: [{ expiryDate: { $lt: now } }, { nextServiceDue: { $lt: now } }] }),
    Asset.countDocuments({ school: sid, $or: [{ expiryDate: { $gte: now, $lte: in30 } }, { nextServiceDue: { $gte: now, $lte: in30 } }] }),
    Drill.find({ school: sid, status: 'completed', completedAt: { $gte: d90 } }).select('type').lean(),
    Drill.findOne({ school: sid, status: 'completed' }).sort({ completedAt: -1 }).select('completedAt'),
  ]);
  const tally = (rows, key) => rows.reduce((m, r) => ({ ...m, [r[key]]: (m[r[key]] || 0) + 1 }), {});
  const failed = (insp) => (insp ? insp.items.filter((i) => !i.compliant).map((i) => i.label) : null);
  const combined = combinedScore(school.safetyScore, school.inclusivityScore);
  return {
    school: { name: school.name, code: school.code, district: school.district || null, students: school.studentCount ?? null },
    scores: { safety: school.safetyScore, inclusivity: school.inclusivityScore, combined, riskLevel: riskLevel(combined) },
    lastAudits: { safety: safety ? safety.createdAt.toISOString().slice(0, 10) : null, inclusivity: inclusivity ? inclusivity.createdAt.toISOString().slice(0, 10) : null },
    safetyItemsNotMet: failed(safety),
    inclusivityItemsNotMet: failed(inclusivity),
    openIssues: {
      total: openIssues.length,
      byPriority: tally(openIssues, 'priority'),
      byCategory: tally(openIssues, 'category'),
      oldestDaysOpen: openIssues.length ? Math.floor((now - Math.min(...openIssues.map((i) => new Date(i.createdAt)))) / DAY) : 0,
    },
    resolvedLast90Days: resolved90,
    assetsInPoorCondition: poorAssets.map((a) => `${a.name} (${a.type}, ${a.condition})`),
    maintenance: { overdue, dueWithin30Days: due30 },
    drills: { completedLast90Days: drills.length, byType: tally(drills, 'type'), lastCompleted: lastDrill && lastDrill.completedAt ? lastDrill.completedAt.toISOString().slice(0, 10) : null },
  };
}

const SYSTEM = [
  'You draft the narrative part of a school safety and inclusivity compliance report that a school submits to the district education office in India.',
  'You are given a JSON of verified facts. Reply with ONE JSON object and nothing else, in exactly this shape:',
  '{"summary": <120 to 180 words: overall position, honest about weaknesses>, "strengths": [<up to 4 short strings>], "gaps": [<up to 6 short strings, each naming a specific unmet item or problem from the JSON>], "inclusivity": <max 80 words on accessibility and inclusion>, "actions": [{"action": <specific step>, "urgency": "immediate"|"within_30_days"|"within_90_days", "reason": <max 25 words>}]}',
  'Rules:',
  '- Use ONLY facts in the JSON. Never invent figures, dates, names, laws, government schemes or costs, and never mention money.',
  '- Every gap and every action must trace back to something in the JSON (an unmet checklist item, open critical issue, poor asset, overdue maintenance, missing drills, missing audit).',
  '- If an audit is missing (null), say it has not been carried out and make carrying it out an action.',
  '- Do not claim anything is complete or compliant unless the JSON says so.',
  '- Up to 6 actions, most urgent first. Plain, formal English.',
].join('\n');

const text = (v, n) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, n);
const list = (v, n, len) => (Array.isArray(v) ? v.map((x) => text(x, len)).filter(Boolean).slice(0, n) : []);

/** Cleans a set of narrative sections (from the AI, or edited by a person). Never throws. */
function normalizeSections(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  return {
    summary: text(r.summary, 1800),
    strengths: list(r.strengths, 5, 250),
    gaps: list(r.gaps, 8, 300),
    inclusivity: text(r.inclusivity, 900),
    actions: (Array.isArray(r.actions) ? r.actions : []).slice(0, 8).map((a) => ({
      action: text(a && a.action, 300),
      urgency: URGENCIES.includes(a && a.urgency) ? a.urgency : 'within_90_days',
      reason: text(a && a.reason, 300),
    })).filter((a) => a.action),
  };
}

/** Stricter check for what the model returns: it must at least contain a summary and one action. */
function validateNarrative(raw) {
  const s = normalizeSections(raw);
  if (s.summary.length < 20 || !s.actions.length) return null;
  return s;
}

async function draftNarrative(facts, ctx) {
  const { json, model } = await chatJson({ system: SYSTEM, user: `<facts>\n${JSON.stringify(facts)}\n</facts>`, maxTokens: 2500 }, ctx);
  const sections = validateNarrative(json);
  if (!sections) throw new ApiError(502, 'The AI returned an answer in an unexpected format. Please try again.');
  return { sections, model };
}

module.exports = { gatherReportData, draftNarrative, validateNarrative, normalizeSections, URGENCIES };

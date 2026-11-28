const PDFDocument = require('pdfkit');
const School = require('../models/School');
const Issue = require('../models/Issue');
const Asset = require('../models/Asset');
const Inspection = require('../models/Inspection');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const { assertSchoolAccess } = require('../middleware/auth');
const { combinedScore, riskLevel } = require('../utils/scoring');
const { requireAi } = require('../utils/llm');
const { gatherReportData, draftNarrative, normalizeSections } = require('../utils/complianceDraft');

const fmt = (d) => (d ? new Date(d).toISOString().slice(0, 10) : '-');

exports.schoolPdf = asyncHandler(async (req, res) => {
  assertSchoolAccess(req.user, req.params.id);
  const school = await School.findById(req.params.id);
  if (!school) throw new ApiError(404, 'School not found');

  const cutoff = new Date(Date.now() + 30 * 86400000);
  const [issues, assets, dueAssets, safety, inclusivity] = await Promise.all([
    Issue.find({ school: school._id, status: { $ne: 'resolved' } }).sort({ createdAt: -1 }).limit(25),
    Asset.find({ school: school._id, condition: { $in: ['poor', 'critical'] } }).limit(25),
    Asset.find({ school: school._id, $or: [{ expiryDate: { $lte: cutoff } }, { nextServiceDue: { $lte: cutoff } }] }).limit(25),
    Inspection.findOne({ school: school._id, type: 'safety' }).sort({ createdAt: -1 }),
    Inspection.findOne({ school: school._id, type: 'inclusivity' }).sort({ createdAt: -1 }),
  ]);
  const combined = combinedScore(school.safetyScore, school.inclusivityScore);

  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${school.code}-inspection-report.pdf"`);
  const doc = new PDFDocument({ margin: 50, size: 'A4' });
  doc.pipe(res);

  const h = (t) => { doc.moveDown(0.8).font('Helvetica-Bold').fontSize(13).text(t).moveDown(0.3).font('Helvetica').fontSize(10); };
  const line = (t) => doc.font('Helvetica').fontSize(10).text(t);

  doc.font('Helvetica-Bold').fontSize(18).text('School Safety & Infrastructure Report');
  doc.font('Helvetica').fontSize(10).fillColor('#555').text(`Generated ${fmt(new Date())}`).fillColor('#000');

  h(school.name);
  line(`Code: ${school.code}   District: ${school.district || '-'}`);
  line(`Address: ${school.address || '-'}`);
  line(`Principal: ${school.principal || '-'}   Students: ${school.studentCount ?? '-'}`);

  h('Scores');
  line(`Safety score: ${school.safetyScore ?? 'not audited'}   (last audit ${fmt(school.lastSafetyAuditAt)})`);
  line(`Inclusivity score: ${school.inclusivityScore ?? 'not audited'}   (last audit ${fmt(school.lastInclusivityAuditAt)})`);
  line(`Combined: ${combined ?? '-'}   Risk level: ${riskLevel(combined).toUpperCase()}`);

  [['Safety checklist - items not met', safety], ['Inclusivity checklist - items not met', inclusivity]].forEach(([title, insp]) => {
    h(title);
    if (!insp) return line('No audit on record.');
    const failed = insp.items.filter((i) => !i.compliant);
    if (!failed.length) return line('All items met.');
    return failed.forEach((i) => line(`- ${i.label}${i.note ? ` (${i.note})` : ''}`));
  });

  h(`Open issues (${issues.length})`);
  if (!issues.length) line('None.');
  issues.forEach((i) => {
    line(`[${i.priority.toUpperCase()}] ${i.title} - ${i.status.replace('_', ' ')}`);
  });

  h(`Assets in poor/critical condition (${assets.length})`);
  if (!assets.length) line('None.');
  assets.forEach((a) => line(`- ${a.name} (${a.type}) - ${a.condition}${a.location ? `, ${a.location}` : ''}`));

  h(`Maintenance due within 30 days (${dueAssets.length})`);
  if (!dueAssets.length) line('None.');
  dueAssets.forEach((a) => line(`- ${a.name}: expiry ${fmt(a.expiryDate)}, service ${fmt(a.nextServiceDue)}`));

  doc.end();
});

// ---- AI-drafted compliance narrative (draft -> person edits -> PDF) ----

// Standard PDF fonts only cover Latin-1, so swap common symbols and drop anything else.
const pdfText = (t) => String(t || '').replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/[\u2013\u2014]/g, '-').replace(/\u20b9/g, 'Rs ').replace(/[^\x09\x0a\x20-\x7e\xa0-\xff]/g, '?');
const URGENCY_LABEL = { immediate: 'Immediate', within_30_days: 'Within 30 days', within_90_days: 'Within 90 days' };

async function findSchoolFor(req) {
  assertSchoolAccess(req.user, req.params.id);
  const school = await School.findById(req.params.id);
  if (!school) throw new ApiError(404, 'School not found');
  return school;
}

exports.narrative = asyncHandler(async (req, res) => {
  requireAi();
  const school = await findSchoolFor(req);
  const facts = await gatherReportData(school);
  const { sections, model } = await draftNarrative(facts);
  res.json({ data: { school: { _id: school._id, name: school.name, code: school.code }, facts, sections, model, generatedAt: new Date().toISOString() } });
});

exports.narrativePdf = asyncHandler(async (req, res) => {
  const school = await findSchoolFor(req);
  const sections = normalizeSections(req.body && req.body.sections);
  if (!sections.summary) throw new ApiError(400, 'The report needs at least a summary');
  const facts = await gatherReportData(school); // header numbers always come from the database, never from the request

  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${school.code}-compliance-report.pdf"`);
  const doc = new PDFDocument({ margin: 50, size: 'A4' });
  doc.pipe(res);
  const T = (t) => pdfText(t);
  const h = (t) => { doc.moveDown(0.8).font('Helvetica-Bold').fontSize(12).fillColor('#000').text(T(t)).moveDown(0.3).font('Helvetica').fontSize(10); };
  const p = (t) => doc.font('Helvetica').fontSize(10).fillColor('#000').text(T(t));
  const bullet = (t) => doc.font('Helvetica').fontSize(10).text(T(`- ${t}`), { indent: 8 });

  doc.font('Helvetica-Bold').fontSize(18).text('School Safety & Inclusivity Compliance Report');
  doc.font('Helvetica-Bold').fontSize(10).fillColor('#b84d44').text('DRAFT - to be reviewed and approved before submission');
  doc.font('Helvetica').fillColor('#555').text(`Generated ${fmt(new Date())}`).fillColor('#000');

  h(facts.school.name);
  p(`Code: ${facts.school.code}   District: ${facts.school.district || '-'}   Students: ${facts.school.students ?? '-'}`);
  p(`Safety score: ${facts.scores.safety ?? 'not audited'} (last audit ${facts.lastAudits.safety || '-'})`);
  p(`Inclusivity score: ${facts.scores.inclusivity ?? 'not audited'} (last audit ${facts.lastAudits.inclusivity || '-'})`);
  p(`Combined: ${facts.scores.combined ?? '-'}   Risk level: ${String(facts.scores.riskLevel).toUpperCase()}`);
  p(`Open issues: ${facts.openIssues.total}   Resolved in last 90 days: ${facts.resolvedLast90Days}   Drills completed in last 90 days: ${facts.drills.completedLast90Days}`);

  h('Summary');
  p(sections.summary);
  if (sections.strengths.length) { h('Strengths'); sections.strengths.forEach(bullet); }
  if (sections.gaps.length) { h('Gaps and concerns'); sections.gaps.forEach(bullet); }
  if (sections.inclusivity) { h('Inclusivity and accessibility'); p(sections.inclusivity); }
  if (sections.actions.length) {
    h('Recommended actions');
    sections.actions.forEach((a, i) => {
      doc.font('Helvetica-Bold').fontSize(10).text(T(`${i + 1}. ${a.action}  [${URGENCY_LABEL[a.urgency]}]`));
      if (a.reason) doc.font('Helvetica').fontSize(9).fillColor('#555').text(T(a.reason), { indent: 12 }).fillColor('#000');
    });
  }
  doc.moveDown(1.2).font('Helvetica').fontSize(8).fillColor('#777')
    .text(T(`Prepared by ${req.user.name} on ${fmt(new Date())}. Figures come from the SchoolSafe database; the narrative was drafted with AI assistance and must be verified before submission.`));
  doc.end();
});

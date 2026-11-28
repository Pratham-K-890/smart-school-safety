const checklists = require('./checklists');

/**
 * Score = compliant items / total template items * 100.
 * Items missing from the submission count as non-compliant, so a school cannot
 * raise its score by skipping hard questions.
 */
function scoreInspection(type, submittedItems) {
  const template = checklists.templates[type];
  if (!template) throw new Error(`Unknown inspection type: ${type}`);
  const byKey = new Map(submittedItems.map((i) => [i.key, i]));
  const items = template.map((t) => {
    const s = byKey.get(t.key);
    return {
      key: t.key,
      label: t.label,
      compliant: !!(s && s.compliant),
      note: s && s.note ? String(s.note).slice(0, 300) : undefined,
    };
  });
  const compliant = items.filter((i) => i.compliant).length;
  return { items, score: Math.round((compliant / template.length) * 100) };
}

function combinedScore(safety, inclusivity) {
  const parts = [safety, inclusivity].filter((s) => typeof s === 'number');
  if (!parts.length) return null;
  return Math.round(parts.reduce((a, b) => a + b, 0) / parts.length);
}

function riskLevel(combined) {
  if (combined === null || combined === undefined) return 'unknown';
  if (combined < 50) return 'high';
  if (combined < 75) return 'medium';
  return 'low';
}

module.exports = { scoreInspection, riskLevel, combinedScore };

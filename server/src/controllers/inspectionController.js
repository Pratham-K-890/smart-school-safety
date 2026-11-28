const Inspection = require('../models/Inspection');
const School = require('../models/School');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const paginate = require('../utils/paginate');
const checklists = require('../utils/checklists');
const { scoreInspection, combinedScore, riskLevel } = require('../utils/scoring');
const { assertSchoolAccess, schoolFilter } = require('../middleware/auth');

exports.templates = (_req, res) => res.json({ data: checklists.templates });

exports.create = asyncHandler(async (req, res) => {
  const { type, items, notes } = req.body;
  if (!checklists.templates[type]) throw new ApiError(400, 'type must be "safety" or "inclusivity"');
  if (!Array.isArray(items)) throw new ApiError(400, 'items must be an array of { key, compliant, note? }');

  const validKeys = new Set(checklists.templates[type].map((t) => t.key));
  const unknown = items.filter((i) => !i || !validKeys.has(i.key)).map((i) => (i && i.key) || '(missing key)');
  if (unknown.length) throw new ApiError(400, 'Unknown checklist item(s)', { unknown });

  const schoolId = req.user.role === 'admin' ? req.body.school : req.user.school;
  if (!schoolId) throw new ApiError(400, 'school is required');
  const school = await School.findById(schoolId);
  if (!school) throw new ApiError(400, 'School not found');

  const { items: scored, score } = scoreInspection(type, items);
  const inspection = await Inspection.create({ school: schoolId, type, items: scored, score, notes, conductedBy: req.user._id });

  if (type === 'safety') { school.safetyScore = score; school.lastSafetyAuditAt = new Date(); }
  else { school.inclusivityScore = score; school.lastInclusivityAuditAt = new Date(); }
  await school.save();

  const combined = combinedScore(school.safetyScore, school.inclusivityScore);
  res.status(201).json({ data: inspection, school: { safetyScore: school.safetyScore, inclusivityScore: school.inclusivityScore, combinedScore: combined, riskLevel: riskLevel(combined) } });
});

exports.list = asyncHandler(async (req, res) => {
  const filter = {};
  const school = schoolFilter(req.user, req.query.school);
  if (school) filter.school = school;
  if (req.query.type) filter.type = req.query.type;
  const q = Inspection.find(filter).populate('school', 'name code').populate('conductedBy', 'name').sort({ createdAt: -1 });
  res.json(await paginate(q, filter, req, { model: Inspection }));
});

exports.get = asyncHandler(async (req, res) => {
  const inspection = await Inspection.findById(req.params.id).populate('school', 'name code').populate('conductedBy', 'name');
  if (!inspection) throw new ApiError(404, 'Inspection not found');
  assertSchoolAccess(req.user, inspection.school._id);
  res.json({ data: inspection });
});

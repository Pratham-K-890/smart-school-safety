const School = require('../models/School');
const Issue = require('../models/Issue');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const pick = require('../utils/pick');
const paginate = require('../utils/paginate');
const { assertSchoolAccess } = require('../middleware/auth');
const { combinedScore, riskLevel } = require('../utils/scoring');

const FIELDS = ['name', 'code', 'address', 'district', 'location', 'studentCount', 'principal'];

exports.publicList = asyncHandler(async (_req, res) => {
  const data = await School.find().select('name code district').sort({ name: 1 });
  res.json({ data });
});

exports.list = asyncHandler(async (req, res) => {
  const filter = {};
  if (req.user.role !== 'admin' && req.user.school) filter._id = req.user.school;
  if (req.query.district) filter.district = req.query.district;
  if (req.query.q) filter.name = new RegExp(String(req.query.q).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
  const q = School.find(filter).sort({ name: 1 });
  res.json(await paginate(q, filter, req, { model: School }));
});

exports.create = asyncHandler(async (req, res) => {
  const school = await School.create(pick(req.body, FIELDS));
  res.status(201).json({ data: school });
});

exports.get = asyncHandler(async (req, res) => {
  assertSchoolAccess(req.user, req.params.id);
  const school = await School.findById(req.params.id);
  if (!school) throw new ApiError(404, 'School not found');
  res.json({ data: school });
});

exports.update = asyncHandler(async (req, res) => {
  const school = await School.findByIdAndUpdate(req.params.id, pick(req.body, FIELDS), { new: true, runValidators: true });
  if (!school) throw new ApiError(404, 'School not found');
  res.json({ data: school });
});

exports.score = asyncHandler(async (req, res) => {
  assertSchoolAccess(req.user, req.params.id);
  const school = await School.findById(req.params.id);
  if (!school) throw new ApiError(404, 'School not found');
  const [openIssues, criticalOpenIssues] = await Promise.all([
    Issue.countDocuments({ school: school._id, status: { $ne: 'resolved' } }),
    Issue.countDocuments({ school: school._id, status: { $ne: 'resolved' }, priority: 'critical' }),
  ]);
  const combined = combinedScore(school.safetyScore, school.inclusivityScore);
  res.json({
    data: {
      schoolId: school._id,
      safetyScore: school.safetyScore,
      inclusivityScore: school.inclusivityScore,
      combinedScore: combined,
      riskLevel: riskLevel(combined),
      lastSafetyAuditAt: school.lastSafetyAuditAt,
      lastInclusivityAuditAt: school.lastInclusivityAuditAt,
      openIssues,
      criticalOpenIssues,
    },
  });
});

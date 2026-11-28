const Drill = require('../models/Drill');
const School = require('../models/School');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const pick = require('../utils/pick');
const paginate = require('../utils/paginate');
const { assertSchoolAccess, schoolFilter } = require('../middleware/auth');

exports.create = asyncHandler(async (req, res) => {
  const schoolId = req.user.role === 'admin' ? req.body.school : req.user.school;
  if (!schoolId) throw new ApiError(400, 'school is required');
  if (!(await School.exists({ _id: schoolId }))) throw new ApiError(400, 'School not found');
  const drill = await Drill.create({ ...pick(req.body, ['type', 'scheduledAt', 'notes']), school: schoolId, createdBy: req.user._id });
  res.status(201).json({ data: drill });
});

exports.list = asyncHandler(async (req, res) => {
  const filter = {};
  const school = schoolFilter(req.user, req.query.school);
  if (school) filter.school = school;
  if (req.query.status) filter.status = req.query.status;
  if (req.query.upcoming === 'true') { filter.status = 'scheduled'; filter.scheduledAt = { $gte: new Date() }; }
  const q = Drill.find(filter).populate('school', 'name code').sort({ scheduledAt: req.query.upcoming === 'true' ? 1 : -1 });
  res.json(await paginate(q, filter, req, { model: Drill }));
});

async function loadDrill(req) {
  const drill = await Drill.findById(req.params.id);
  if (!drill) throw new ApiError(404, 'Drill not found');
  assertSchoolAccess(req.user, drill.school);
  return drill;
}

exports.update = asyncHandler(async (req, res) => {
  const drill = await loadDrill(req);
  if (drill.status !== 'scheduled') throw new ApiError(400, `Cannot edit a ${drill.status} drill`);
  const updates = pick(req.body, ['type', 'scheduledAt', 'notes', 'status']);
  if (updates.status && updates.status !== 'cancelled') throw new ApiError(400, 'status can only be set to "cancelled" here; use /complete to finish a drill');
  Object.assign(drill, updates);
  await drill.save();
  res.json({ data: drill });
});

exports.complete = asyncHandler(async (req, res) => {
  const drill = await loadDrill(req);
  if (drill.status !== 'scheduled') throw new ApiError(400, `Drill is already ${drill.status}`);
  Object.assign(drill, pick(req.body, ['durationSeconds', 'participants', 'notes']));
  drill.status = 'completed';
  drill.completedAt = new Date();
  await drill.save();
  res.json({ data: drill });
});

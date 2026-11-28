const Alert = require('../models/Alert');
const School = require('../models/School');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const pick = require('../utils/pick');
const paginate = require('../utils/paginate');
const { assertSchoolAccess, schoolFilter } = require('../middleware/auth');
const { emitSchoolEvent } = require('../socket');

const POPULATE = [{ path: 'school', select: 'name code' }, { path: 'raisedBy', select: 'name role phone' }];

exports.sos = asyncHandler(async (req, res) => {
  const { user } = req;
  const schoolId = user.role === 'staff' ? user.school : req.body.school || user.school;
  if (!schoolId) throw new ApiError(400, 'school is required');
  assertSchoolAccess(user, schoolId);
  if (!(await School.exists({ _id: schoolId }))) throw new ApiError(400, 'School not found');

  const alert = await Alert.create({ ...pick(req.body, ['type', 'message', 'location']), school: schoolId, raisedBy: user._id });
  await alert.populate(POPULATE);
  emitSchoolEvent(req.app, 'alert:new', schoolId, alert);
  res.status(201).json({ data: alert });
});

exports.list = asyncHandler(async (req, res) => {
  const filter = {};
  const school = schoolFilter(req.user, req.query.school);
  if (school) filter.school = school;
  if (req.query.status) filter.status = req.query.status;
  if (req.query.type) filter.type = req.query.type;
  const q = Alert.find(filter).populate(POPULATE).sort({ createdAt: -1 });
  res.json(await paginate(q, filter, req, { model: Alert }));
});

exports.resolve = asyncHandler(async (req, res) => {
  const alert = await Alert.findById(req.params.id);
  if (!alert) throw new ApiError(404, 'Alert not found');
  assertSchoolAccess(req.user, alert.school);
  if (alert.status === 'resolved') throw new ApiError(400, 'Alert already resolved');
  alert.status = 'resolved';
  alert.resolvedBy = req.user._id;
  alert.resolvedAt = new Date();
  await alert.save();
  await alert.populate(POPULATE);
  emitSchoolEvent(req.app, 'alert:resolved', alert.school._id, alert);
  res.json({ data: alert });
});

const User = require('../models/User');
const School = require('../models/School');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const pick = require('../utils/pick');
const paginate = require('../utils/paginate');

exports.list = asyncHandler(async (req, res) => {
  const filter = {};
  ['role', 'school'].forEach((k) => req.query[k] && (filter[k] = req.query[k]));
  if (req.query.active !== undefined) filter.active = req.query.active === 'true';
  const q = User.find(filter).populate('school', 'name code').sort({ createdAt: -1 });
  res.json(await paginate(q, filter, req, { model: User }));
});

exports.create = asyncHandler(async (req, res) => {
  const body = pick(req.body, ['name', 'email', 'password', 'role', 'school', 'phone']);
  if (body.role === 'staff' && !body.school) throw new ApiError(400, 'school is required for staff');
  if (body.school && !(await School.exists({ _id: body.school }))) throw new ApiError(400, 'School not found');
  if (typeof body.password !== 'string' || body.password.length < 8) throw new ApiError(400, 'Password must be at least 8 characters');
  const user = await User.create(body);
  res.status(201).json({ data: user });
});

exports.update = asyncHandler(async (req, res) => {
  const updates = pick(req.body, ['name', 'role', 'school', 'phone', 'active']);
  if (String(req.params.id) === String(req.user._id) && (updates.active === false || (updates.role && updates.role !== 'admin'))) {
    throw new ApiError(400, 'You cannot disable or demote your own account');
  }
  const user = await User.findById(req.params.id);
  if (!user) throw new ApiError(404, 'User not found');
  Object.assign(user, updates);
  if (user.role === 'staff' && !user.school) throw new ApiError(400, 'school is required for staff');
  await user.save();
  res.json({ data: user });
});

// Technicians who can be assigned in the caller's school (own-school + district-wide).
exports.technicians = asyncHandler(async (req, res) => {
  const filter = { role: 'technician', active: true };
  const school = req.user.role === 'admin' ? req.query.school : req.user.school;
  if (school) filter.$or = [{ school }, { school: { $exists: false } }, { school: null }];
  const data = await User.find(filter).select('name email phone school').sort({ name: 1 });
  res.json({ data });
});

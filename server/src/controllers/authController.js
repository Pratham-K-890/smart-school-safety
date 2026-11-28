const User = require('../models/User');
const School = require('../models/School');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const { signToken } = require('../middleware/auth');

exports.register = asyncHandler(async (req, res) => {
  const { name, email, password, role = 'staff', school, phone } = req.body;
  if (!['staff', 'technician'].includes(role)) {
    throw new ApiError(403, 'Only staff or technician accounts can self-register. Admins are created by an existing admin.');
  }
  if (role === 'staff' && !school) throw new ApiError(400, 'school is required for staff');
  if (school && !(await School.exists({ _id: school }))) throw new ApiError(400, 'School not found');
  if (typeof password !== 'string' || password.length < 8) throw new ApiError(400, 'Password must be at least 8 characters');

  const user = await User.create({ name, email, password, role, school, phone });
  res.status(201).json({ data: { token: signToken(user), user } });
});

exports.login = asyncHandler(async (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) throw new ApiError(400, 'Email and password are required');
  const user = await User.findOne({ email: String(email).toLowerCase() }).select('+password');
  if (!user || !(await user.comparePassword(String(password)))) throw new ApiError(401, 'Invalid email or password');
  if (!user.active) throw new ApiError(403, 'Account disabled');
  res.json({ data: { token: signToken(user), user } });
});

exports.me = asyncHandler(async (req, res) => {
  const user = await User.findById(req.user._id).populate('school', 'name code');
  res.json({ data: user });
});

exports.changePassword = asyncHandler(async (req, res) => {
  const { currentPassword, newPassword } = req.body;
  if (typeof newPassword !== 'string' || newPassword.length < 8) throw new ApiError(400, 'New password must be at least 8 characters');
  const user = await User.findById(req.user._id).select('+password');
  if (!(await user.comparePassword(String(currentPassword || '')))) throw new ApiError(401, 'Current password is incorrect');
  user.password = newPassword;
  await user.save();
  res.json({ data: { message: 'Password updated' } });
});

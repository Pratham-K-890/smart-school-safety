const jwt = require('jsonwebtoken');
const config = require('../config/env');
const User = require('../models/User');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');

const signToken = (user) =>
  jwt.sign({ id: user._id, role: user.role }, config.jwtSecret, { expiresIn: config.jwtExpiresIn });

const protect = asyncHandler(async (req, _res, next) => {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) throw new ApiError(401, 'Authentication required');
  const payload = jwt.verify(token, config.jwtSecret);
  const user = await User.findById(payload.id);
  if (!user || !user.active) throw new ApiError(401, 'Account not found or disabled');
  req.user = user;
  next();
});

const authorize = (...roles) => (req, _res, next) => {
  if (!roles.includes(req.user.role)) return next(new ApiError(403, 'You do not have permission to do this'));
  next();
};

const sameId = (a, b) => a && b && String(a) === String(b);

/** Admin: any school. Staff/technician: only their own school (district-wide technicians have none). */
function canAccessSchool(user, schoolId) {
  if (user.role === 'admin') return true;
  if (user.role === 'technician' && !user.school) return true;
  return sameId(user.school, schoolId);
}

function assertSchoolAccess(user, schoolId) {
  if (!canAccessSchool(user, schoolId)) throw new ApiError(403, 'You do not have access to this school');
}

/** For list endpoints: returns the school id a non-admin is limited to, or the requested one for admins. */
function schoolFilter(user, requestedSchool) {
  if (user.role === 'admin') return requestedSchool || undefined;
  if (user.school) return user.school;
  return requestedSchool || undefined; // district-wide technician
}

module.exports = { signToken, protect, authorize, canAccessSchool, assertSchoolAccess, schoolFilter, sameId };

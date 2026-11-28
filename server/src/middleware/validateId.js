const mongoose = require('mongoose');
const ApiError = require('../utils/ApiError');

/** router.param helper: rejects malformed ObjectIds with 400 instead of a CastError 500. */
module.exports = (_req, _res, next, value) =>
  mongoose.isValidObjectId(value) ? next() : next(new ApiError(400, 'Invalid id'));

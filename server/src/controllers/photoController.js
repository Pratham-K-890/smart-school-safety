const Photo = require('../models/Photo');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');

const KEY_RE = /^[A-Za-z0-9_-]{16,32}$/;

// Public on purpose: <img src> cannot send an Authorization header. The key is a random 128-bit value.
exports.get = asyncHandler(async (req, res) => {
  if (!KEY_RE.test(req.params.key)) throw new ApiError(404, 'Photo not found');
  const photo = await Photo.findOne({ key: req.params.key }).select('data contentType');
  if (!photo) throw new ApiError(404, 'Photo not found');
  res.setHeader('Content-Type', photo.contentType);
  res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  res.send(photo.data);
});

const multer = require('multer');
const ApiError = require('../utils/ApiError');

// Files are held in memory just long enough to be compressed and saved to MongoDB (see utils/photos.js).
// The 8 MB cap is for the raw upload; stored photos are far smaller.
const ALLOWED = new Set(['image/jpeg', 'image/png', 'image/webp']);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 8 * 1024 * 1024, files: 5 },
  fileFilter: (_req, file, cb) =>
    ALLOWED.has(file.mimetype) ? cb(null, true) : cb(new ApiError(400, 'Only JPEG, PNG or WebP images are allowed')),
});

module.exports = { uploadPhotos: upload.array('photos', 5) };

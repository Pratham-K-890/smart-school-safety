const mongoose = require('mongoose');

const schoolSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 150 },
    code: { type: String, required: true, unique: true, uppercase: true, trim: true, maxlength: 30 },
    address: { type: String, trim: true, maxlength: 300 },
    district: { type: String, trim: true, maxlength: 100 },
    location: {
      lat: { type: Number, min: -90, max: 90 },
      lng: { type: Number, min: -180, max: 180 },
    },
    studentCount: { type: Number, min: 0 },
    principal: { type: String, trim: true, maxlength: 100 },
    // Latest scores, updated whenever an inspection is submitted.
    safetyScore: { type: Number, min: 0, max: 100, default: null },
    inclusivityScore: { type: Number, min: 0, max: 100, default: null },
    lastSafetyAuditAt: Date,
    lastInclusivityAuditAt: Date,
  },
  { timestamps: true }
);

schoolSchema.set('toJSON', { transform: (_d, r) => { delete r.__v; return r; } });

module.exports = mongoose.model('School', schoolSchema);

const mongoose = require('mongoose');

const ALERT_TYPES = ['sos', 'fire', 'medical', 'security', 'other'];

const alertSchema = new mongoose.Schema(
  {
    school: { type: mongoose.Schema.Types.ObjectId, ref: 'School', required: true, index: true },
    type: { type: String, enum: ALERT_TYPES, default: 'sos' },
    message: { type: String, trim: true, maxlength: 500 },
    location: { type: String, trim: true, maxlength: 150 },
    raisedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    status: { type: String, enum: ['active', 'resolved'], default: 'active', index: true },
    resolvedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    resolvedAt: Date,
  },
  { timestamps: true }
);

alertSchema.set('toJSON', { transform: (_d, r) => { delete r.__v; return r; } });

module.exports = mongoose.model('Alert', alertSchema);
module.exports.ALERT_TYPES = ALERT_TYPES;

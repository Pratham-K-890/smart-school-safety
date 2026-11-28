const mongoose = require('mongoose');

const DRILL_TYPES = ['fire', 'earthquake', 'evacuation', 'lockdown', 'other'];

const drillSchema = new mongoose.Schema(
  {
    school: { type: mongoose.Schema.Types.ObjectId, ref: 'School', required: true, index: true },
    type: { type: String, enum: DRILL_TYPES, required: true },
    scheduledAt: { type: Date, required: true },
    status: { type: String, enum: ['scheduled', 'completed', 'cancelled'], default: 'scheduled' },
    durationSeconds: { type: Number, min: 0 }, // time taken to evacuate / complete
    participants: { type: Number, min: 0 },
    notes: { type: String, maxlength: 1000 },
    completedAt: Date,
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true }
);

drillSchema.set('toJSON', { transform: (_d, r) => { delete r.__v; return r; } });

module.exports = mongoose.model('Drill', drillSchema);
module.exports.DRILL_TYPES = DRILL_TYPES;

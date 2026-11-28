const mongoose = require('mongoose');

const inspectionSchema = new mongoose.Schema(
  {
    school: { type: mongoose.Schema.Types.ObjectId, ref: 'School', required: true, index: true },
    type: { type: String, enum: ['safety', 'inclusivity'], required: true },
    items: [
      {
        key: String,
        label: String,
        compliant: Boolean,
        note: String,
        _id: false,
      },
    ],
    score: { type: Number, min: 0, max: 100, required: true },
    conductedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    notes: { type: String, maxlength: 1000 },
  },
  { timestamps: true }
);

inspectionSchema.set('toJSON', { transform: (_d, r) => { delete r.__v; return r; } });

module.exports = mongoose.model('Inspection', inspectionSchema);

const mongoose = require('mongoose');

const STATUSES = ['open', 'assigned', 'in_progress', 'resolved'];
const PRIORITIES = ['low', 'medium', 'high', 'critical'];
const CATEGORIES = ['safety', 'infrastructure', 'accessibility', 'sanitation', 'electrical', 'other'];

const issueSchema = new mongoose.Schema(
  {
    school: { type: mongoose.Schema.Types.ObjectId, ref: 'School', required: true, index: true },
    asset: { type: mongoose.Schema.Types.ObjectId, ref: 'Asset' },
    title: { type: String, required: true, trim: true, maxlength: 150 },
    description: { type: String, required: true, trim: true, maxlength: 2000 },
    category: { type: String, enum: CATEGORIES, default: 'other' },
    priority: { type: String, enum: PRIORITIES, default: 'medium' },
    status: { type: String, enum: STATUSES, default: 'open', index: true },
    reportedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    anonymous: { type: Boolean, default: false },
    source: { type: String, enum: ['web', 'anonymous', 'qr'], default: 'web' }, // how it was reported
    assignedTo: { type: mongoose.Schema.Types.ObjectId, ref: 'User', index: true },
    photos: [String],
    resolvedAt: Date,
    statusHistory: [
      {
        status: { type: String, enum: STATUSES },
        by: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
        at: { type: Date, default: Date.now },
        note: String,
        _id: false,
      },
    ],
  },
  { timestamps: true }
);

issueSchema.set('toJSON', { transform: (_d, r) => { delete r.__v; return r; } });

module.exports = mongoose.model('Issue', issueSchema);
module.exports.STATUSES = STATUSES;
module.exports.PRIORITIES = PRIORITIES;
module.exports.CATEGORIES = CATEGORIES;

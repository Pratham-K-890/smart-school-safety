const crypto = require('crypto');
const mongoose = require('mongoose');

const ASSET_TYPES = [
  'classroom', 'lab', 'toilet', 'ramp', 'lift', 'fire_extinguisher', 'fire_alarm', 'cctv',
  'first_aid_kit', 'water_supply', 'electrical', 'exit', 'furniture', 'other',
];
const CONDITIONS = ['good', 'fair', 'poor', 'critical'];

const assetSchema = new mongoose.Schema(
  {
    school: { type: mongoose.Schema.Types.ObjectId, ref: 'School', required: true, index: true },
    name: { type: String, required: true, trim: true, maxlength: 150 },
    type: { type: String, enum: ASSET_TYPES, required: true },
    location: { type: String, trim: true, maxlength: 150 }, // e.g. "Block A, 2nd floor"
    condition: { type: String, enum: CONDITIONS, default: 'good' },
    lastInspectedAt: Date,
    expiryDate: Date, // e.g. fire extinguisher refill date
    nextServiceDue: Date,
    notes: { type: String, maxlength: 500 },
    // Random, unguessable id printed in the QR code. Not the Mongo _id. Can be regenerated if a label leaks.
    qrToken: { type: String, unique: true, sparse: true },
  },
  { timestamps: true }
);

const newQrToken = () => crypto.randomBytes(9).toString('base64url'); // 12 chars

assetSchema.pre('validate', function addToken(next) {
  if (this.isNew && !this.qrToken) this.qrToken = newQrToken();
  next();
});

assetSchema.set('toJSON', { transform: (_d, r) => { delete r.__v; delete r.qrToken; return r; } });

module.exports = mongoose.model('Asset', assetSchema);
module.exports.ASSET_TYPES = ASSET_TYPES;
module.exports.CONDITIONS = CONDITIONS;
module.exports.newQrToken = newQrToken;

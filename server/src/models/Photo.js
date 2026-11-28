const mongoose = require('mongoose');

// Compressed photos live in MongoDB so the app works on hosts with an ephemeral filesystem (e.g. Render free tier).
// `key` is a random public id used in the URL (/api/photos/<key>); it is not the Mongo _id.
const photoSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true },
    data: { type: Buffer, required: true },
    contentType: { type: String, default: 'image/jpeg' },
    size: Number,
    width: Number,
    height: Number,
  },
  { timestamps: true }
);

module.exports = mongoose.model('Photo', photoSchema);

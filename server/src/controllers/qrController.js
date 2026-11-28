const QRCode = require('qrcode');
const PDFDocument = require('pdfkit');
const config = require('../config/env');
const Asset = require('../models/Asset');
const School = require('../models/School');
const Issue = require('../models/Issue');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const { assertSchoolAccess } = require('../middleware/auth');
const { emitSchoolEvent } = require('../socket');
const { withPhotos } = require('../utils/photos');
const { newQrToken } = Asset;

const TOKEN_RE = /^[A-Za-z0-9_-]{8,32}$/;
const qrUrl = (token) => `${config.publicAppUrl.replace(/\/+$/, '')}/r/${token}`;

// Assets created before QR support have no token yet; give them one the first time it is needed.
async function ensureToken(asset) {
  if (!asset.qrToken) {
    asset.qrToken = newQrToken();
    await asset.save();
  }
  return asset.qrToken;
}

async function loadAsset(req) {
  const asset = await Asset.findById(req.params.id);
  if (!asset) throw new ApiError(404, 'Asset not found');
  assertSchoolAccess(req.user, asset.school);
  return asset;
}

const png = (url) => QRCode.toBuffer(url, { errorCorrectionLevel: 'Q', type: 'png', width: 800, margin: 2 });

// ---------- staff-side: get / print / rotate ----------
exports.info = asyncHandler(async (req, res) => {
  const asset = await loadAsset(req);
  res.json({ data: { assetId: asset._id, name: asset.name, url: qrUrl(await ensureToken(asset)) } });
});

exports.image = asyncHandler(async (req, res) => {
  const asset = await loadAsset(req);
  const url = qrUrl(await ensureToken(asset));
  res.setHeader('Content-Type', 'image/png');
  res.setHeader('Content-Disposition', `inline; filename="qr-${asset._id}.png"`);
  res.send(await png(url));
});

exports.regenerate = asyncHandler(async (req, res) => {
  const asset = await loadAsset(req);
  asset.qrToken = newQrToken();
  await asset.save();
  res.json({ data: { assetId: asset._id, url: qrUrl(asset.qrToken), message: 'Old QR code no longer works. Print the new label.' } });
});

// Printable A4 sheet: 2 x 4 labels per page, one per asset (cut out and paste on the door/wall).
exports.sheet = asyncHandler(async (req, res) => {
  assertSchoolAccess(req.user, req.params.id);
  const school = await School.findById(req.params.id);
  if (!school) throw new ApiError(404, 'School not found');

  const filter = { school: school._id };
  if (req.query.type) filter.type = req.query.type;
  if (req.query.ids) filter._id = { $in: String(req.query.ids).split(',').filter(Boolean).slice(0, 200) };
  const assets = await Asset.find(filter).sort({ name: 1 }).limit(200);
  if (!assets.length) throw new ApiError(400, 'No matching rooms/assets. Add rooms first.');
  await Promise.all(assets.map(ensureToken));

  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${school.code}-qr-labels.pdf"`);
  const doc = new PDFDocument({ size: 'A4', margin: 0 });
  doc.pipe(res);

  const COLS = 2; const ROWS = 4; const M = 28;
  const w = (doc.page.width - 2 * M) / COLS;
  const h = (doc.page.height - 2 * M) / ROWS;
  const perPage = COLS * ROWS;

  for (let i = 0; i < assets.length; i += 1) {
    if (i > 0 && i % perPage === 0) doc.addPage();
    const a = assets[i];
    const slot = i % perPage;
    const x = M + (slot % COLS) * w;
    const y = M + Math.floor(slot / COLS) * h;
    const url = qrUrl(a.qrToken);
    // eslint-disable-next-line no-await-in-loop
    const img = await QRCode.toBuffer(url, { errorCorrectionLevel: 'Q', type: 'png', width: 400, margin: 1 });

    doc.save().dash(4, { space: 4 }).lineWidth(0.5).strokeColor('#999').rect(x + 6, y + 6, w - 12, h - 12).stroke().undash().restore();
    const qrSize = 104;
    doc.image(img, x + 16, y + (h - qrSize) / 2, { width: qrSize });

    // Text column to the right of the QR; each block starts where the previous one ended.
    const tx = x + 16 + qrSize + 12;
    const tw = x + w - 16 - tx;
    let ty = y + 24;
    doc.fillColor('#666').font('Helvetica').fontSize(8).text(school.name, tx, ty, { width: tw, height: 20, ellipsis: true });
    ty = doc.y + 6;

    // Shrink the room name to fit on one line; very long names wrap at the smallest size.
    doc.font('Helvetica-Bold');
    let size = 26;
    while (size > 12 && doc.fontSize(size).widthOfString(a.name) > tw) size -= 1;
    doc.fillColor('#000').fontSize(size).text(a.name, tx, ty, { width: tw, height: size * 2.4, ellipsis: true });
    ty = doc.y + 4;

    const sub = [a.type.replace(/_/g, ' '), a.location].filter(Boolean).join(' - ');
    doc.fillColor('#444').font('Helvetica').fontSize(8.5).text(sub, tx, ty, { width: tw, height: 24, ellipsis: true });
    ty = doc.y + 10;

    doc.fillColor('#000').font('Helvetica-Bold').fontSize(10).text('Scan to report a problem', tx, ty, { width: tw });
    ty = doc.y + 3;
    doc.fillColor('#666').font('Helvetica').fontSize(7).text('Broken, unsafe or needs repair? Take a photo and tell us.', tx, ty, { width: tw });
  }
  doc.end();
});

// ---------- public: anyone who scans the label ----------
const categoryFor = (type) => ({
  toilet: 'sanitation', water_supply: 'sanitation', ramp: 'accessibility', lift: 'accessibility',
  electrical: 'electrical', fire_extinguisher: 'safety', fire_alarm: 'safety', first_aid_kit: 'safety', exit: 'safety', cctv: 'safety',
}[type] || 'infrastructure');

async function assetByToken(token) {
  if (!TOKEN_RE.test(token)) throw new ApiError(404, 'This QR code is not valid');
  const asset = await Asset.findOne({ qrToken: token }).populate('school', 'name code');
  if (!asset) throw new ApiError(404, 'This QR code is no longer valid. Ask the school office for a new label.');
  return asset;
}

// Minimal public view so the scan page can say "Class 503, Govt High School" and warn about known problems.
exports.resolve = asyncHandler(async (req, res) => {
  const asset = await assetByToken(req.params.token);
  const open = await Issue.find({ asset: asset._id, status: { $ne: 'resolved' } }).sort({ createdAt: -1 }).limit(5).select('title status createdAt');
  res.json({
    data: {
      asset: { _id: asset._id, name: asset.name, type: asset.type, location: asset.location },
      school: { _id: asset.school._id, name: asset.school.name, code: asset.school.code },
      openIssues: open.map((i) => ({ title: i.title, status: i.status, reportedAt: i.createdAt })),
    },
  });
});

exports.report = asyncHandler(async (req, res) => {
  const asset = await assetByToken(req.params.token);
  const description = String(req.body.description || '').trim();
  if (!description) throw new ApiError(400, 'Please describe the problem');
  const title = String(req.body.title || '').trim() || `${asset.name}: ${description.slice(0, 60)}`;

  const issue = await withPhotos(req.files, (photos) =>
    Issue.create({
      title: title.slice(0, 150),
      description,
      category: req.body.category || categoryFor(asset.type),
      school: asset.school._id,
      asset: asset._id,
      anonymous: true,
      source: 'qr',
      priority: 'medium',
      photos,
      statusHistory: [{ status: 'open', note: `Reported via QR code (${asset.name})` }],
    }));
  emitSchoolEvent(req.app, 'issue:new', asset.school._id, issue);
  res.status(201).json({ data: { id: issue._id, status: issue.status, room: asset.name, message: 'Report received. Thank you.' } });
});

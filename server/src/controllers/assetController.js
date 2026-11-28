const Asset = require('../models/Asset');
const School = require('../models/School');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const pick = require('../utils/pick');
const paginate = require('../utils/paginate');
const { assertSchoolAccess, schoolFilter } = require('../middleware/auth');

const FIELDS = ['name', 'type', 'location', 'condition', 'lastInspectedAt', 'expiryDate', 'nextServiceDue', 'notes'];

exports.list = asyncHandler(async (req, res) => {
  const filter = {};
  const school = schoolFilter(req.user, req.query.school);
  if (school) filter.school = school;
  ['type', 'condition'].forEach((k) => req.query[k] && (filter[k] = req.query[k]));
  const q = Asset.find(filter).sort({ createdAt: -1 });
  res.json(await paginate(q, filter, req, { model: Asset }));
});

exports.create = asyncHandler(async (req, res) => {
  const schoolId = req.user.role === 'admin' ? req.body.school : req.user.school;
  if (!schoolId) throw new ApiError(400, 'school is required');
  if (!(await School.exists({ _id: schoolId }))) throw new ApiError(400, 'School not found');
  const asset = await Asset.create({ ...pick(req.body, FIELDS), school: schoolId });
  res.status(201).json({ data: asset });
});

async function loadAsset(req) {
  const asset = await Asset.findById(req.params.id);
  if (!asset) throw new ApiError(404, 'Asset not found');
  assertSchoolAccess(req.user, asset.school);
  return asset;
}

exports.get = asyncHandler(async (req, res) => res.json({ data: await loadAsset(req) }));

exports.update = asyncHandler(async (req, res) => {
  const asset = await loadAsset(req);
  Object.assign(asset, pick(req.body, FIELDS));
  await asset.save();
  res.json({ data: asset });
});

exports.remove = asyncHandler(async (req, res) => {
  const asset = await loadAsset(req);
  await asset.deleteOne();
  res.json({ data: { message: 'Asset deleted' } });
});

// Maintenance reminders: assets whose expiry or next service falls within the next N days (or already passed).
exports.due = asyncHandler(async (req, res) => {
  const days = Math.min(Math.max(parseInt(req.query.days, 10) || 30, 1), 365);
  const cutoff = new Date(Date.now() + days * 86400000);
  const filter = { $or: [{ expiryDate: { $lte: cutoff } }, { nextServiceDue: { $lte: cutoff } }] };
  const school = schoolFilter(req.user, req.query.school);
  if (school) filter.school = school;
  const now = new Date();
  const assets = await Asset.find(filter).populate('school', 'name code').sort({ expiryDate: 1, nextServiceDue: 1 }).limit(200);
  const data = assets.map((a) => {
    const dueDates = [a.expiryDate, a.nextServiceDue].filter(Boolean);
    const earliest = new Date(Math.min(...dueDates.map((d) => d.getTime())));
    return { ...a.toJSON(), dueDate: earliest, overdue: earliest < now };
  });
  res.json({ data, total: data.length, days });
});

// Add many rooms at once, e.g. { type: "classroom", names: ["501","502","503"] }.
// Existing assets with the same name and type in the school are skipped, not duplicated.
exports.bulkCreate = asyncHandler(async (req, res) => {
  const schoolId = req.user.role === 'admin' ? req.body.school : req.user.school;
  if (!schoolId) throw new ApiError(400, 'school is required');
  if (!(await School.exists({ _id: schoolId }))) throw new ApiError(400, 'School not found');
  const { type, names } = req.body;
  if (!Array.isArray(names) || !names.length || names.length > 200) throw new ApiError(400, 'names must be an array of 1-200 room names');

  const clean = [...new Set(names.map((n) => String(n).trim()).filter(Boolean))];
  const existing = await Asset.find({ school: schoolId, type, name: { $in: clean } }).select('name');
  const have = new Set(existing.map((a) => a.name));
  const toCreate = clean.filter((n) => !have.has(n));
  const base = pick(req.body, ['type', 'location', 'condition']);
  const created = toCreate.length ? await Asset.create(toCreate.map((name) => ({ ...base, name, school: schoolId }))) : [];
  res.status(201).json({ data: created, created: created.length, skipped: clean.filter((n) => have.has(n)) });
});

const Issue = require('../models/Issue');
const School = require('../models/School');
const Asset = require('../models/Asset');
const User = require('../models/User');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const pick = require('../utils/pick');
const paginate = require('../utils/paginate');
const { assertSchoolAccess, schoolFilter, sameId } = require('../middleware/auth');
const { emitSchoolEvent } = require('../socket');
const { withPhotos } = require('../utils/photos');

const POPULATE = [
  { path: 'school', select: 'name code' },
  { path: 'assignedTo', select: 'name email phone' },
  { path: 'reportedBy', select: 'name role' },
  { path: 'asset', select: 'name type location' },
];

async function validateAsset(assetId, schoolId) {
  if (!assetId) return;
  const asset = await Asset.findById(assetId);
  if (!asset || !sameId(asset.school, schoolId)) throw new ApiError(400, 'Asset does not belong to this school');
}

exports.list = asyncHandler(async (req, res) => {
  const filter = {};
  const { user } = req;
  if (user.role === 'technician') {
    filter.assignedTo = user._id;
  } else {
    const school = schoolFilter(user, req.query.school);
    if (school) filter.school = school;
    if (req.query.assignedTo) filter.assignedTo = req.query.assignedTo;
  }
  ['status', 'priority', 'category'].forEach((k) => req.query[k] && (filter[k] = req.query[k]));
  if (req.query.mine === 'true') filter.reportedBy = user._id;
  if (req.query.unassigned === 'true') filter.assignedTo = null;
  const q = Issue.find(filter).populate(POPULATE).sort({ createdAt: -1 });
  res.json(await paginate(q, filter, req, { model: Issue }));
});

exports.create = asyncHandler(async (req, res) => {
  const { user } = req;
  const schoolId = user.role === 'staff' ? user.school : req.body.school || user.school;
  if (!schoolId) throw new ApiError(400, 'school is required');
  assertSchoolAccess(user, schoolId);
  if (!(await School.exists({ _id: schoolId }))) throw new ApiError(400, 'School not found');
  await validateAsset(req.body.asset, schoolId);

  const issue = await withPhotos(req.files, (photos) =>
    Issue.create({
      ...pick(req.body, ['title', 'description', 'category', 'priority', 'asset']),
      school: schoolId,
      reportedBy: user._id,
      photos,
      statusHistory: [{ status: 'open', by: user._id, note: 'Reported' }],
    }));
  const populated = await issue.populate(POPULATE);
  emitSchoolEvent(req.app, 'issue:new', schoolId, populated);
  res.status(201).json({ data: populated });
});

// Public endpoint: students/parents can report without an account. Staff can also use it on a
// student's behalf (e.g. when the student has no phone). Priority is set by staff during triage.
exports.createAnonymous = asyncHandler(async (req, res) => {
  const { school: schoolId } = req.body;
  if (!schoolId) throw new ApiError(400, 'school is required');
  if (!(await School.exists({ _id: schoolId }))) throw new ApiError(400, 'School not found');
  const issue = await withPhotos(req.files, (photos) =>
    Issue.create({
      ...pick(req.body, ['title', 'description', 'category']),
      school: schoolId,
      anonymous: true,
      source: 'anonymous',
      priority: 'medium',
      photos,
      statusHistory: [{ status: 'open', note: 'Reported anonymously' }],
    }));
  emitSchoolEvent(req.app, 'issue:new', schoolId, issue);
  // Return minimal data: the reporter is anonymous and has no account.
  res.status(201).json({ data: { id: issue._id, status: issue.status, message: 'Report received. Thank you.' } });
});

async function loadIssue(req) {
  const issue = await Issue.findById(req.params.id).populate(POPULATE);
  if (!issue) throw new ApiError(404, 'Issue not found');
  const { user } = req;
  if (user.role === 'technician') {
    if (!sameId(issue.assignedTo && issue.assignedTo._id, user._id)) throw new ApiError(403, 'This issue is not assigned to you');
  } else {
    assertSchoolAccess(user, issue.school._id);
  }
  return issue;
}

exports.get = asyncHandler(async (req, res) => res.json({ data: await loadIssue(req) }));

exports.update = asyncHandler(async (req, res) => {
  const issue = await loadIssue(req);
  const updates = pick(req.body, ['title', 'description', 'category', 'priority', 'asset']);
  if (updates.asset) await validateAsset(updates.asset, issue.school._id);
  Object.assign(issue, updates);
  await issue.save();
  emitSchoolEvent(req.app, 'issue:updated', issue.school._id, issue);
  res.json({ data: issue });
});

exports.assign = asyncHandler(async (req, res) => {
  const issue = await loadIssue(req);
  if (!['open', 'assigned'].includes(issue.status)) throw new ApiError(400, `Cannot assign an issue that is ${issue.status}`);
  const tech = await User.findById(req.body.technicianId);
  if (!tech || tech.role !== 'technician' || !tech.active) throw new ApiError(400, 'technicianId must be an active technician');
  if (tech.school && !sameId(tech.school, issue.school._id)) throw new ApiError(400, 'Technician belongs to a different school');

  issue.assignedTo = tech._id;
  issue.status = 'assigned';
  issue.statusHistory.push({ status: 'assigned', by: req.user._id, note: req.body.note || `Assigned to ${tech.name}` });
  await issue.save();
  await issue.populate(POPULATE);
  emitSchoolEvent(req.app, 'issue:updated', issue.school._id, issue);
  res.json({ data: issue });
});

// Allowed moves. open -> assigned happens only through /assign.
const TRANSITIONS = { assigned: ['in_progress'], in_progress: ['resolved'], resolved: ['open'] };

exports.setStatus = asyncHandler(async (req, res) => {
  const issue = await loadIssue(req);
  const { status, note } = req.body;
  if (!TRANSITIONS[issue.status] || !TRANSITIONS[issue.status].includes(status)) {
    throw new ApiError(400, `Cannot move an issue from ${issue.status} to ${status}`);
  }
  if (status === 'open' && req.user.role === 'technician') throw new ApiError(403, 'Only admin or staff can reopen an issue');

  issue.status = status;
  if (status === 'resolved') issue.resolvedAt = new Date();
  if (status === 'open') {
    issue.assignedTo = undefined;
    issue.resolvedAt = undefined;
  }
  issue.statusHistory.push({ status, by: req.user._id, note });
  await issue.save();
  emitSchoolEvent(req.app, 'issue:updated', issue.school._id, issue);
  res.json({ data: issue });
});

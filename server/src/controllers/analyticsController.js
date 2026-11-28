const mongoose = require('mongoose');
const Issue = require('../models/Issue');
const Asset = require('../models/Asset');
const Alert = require('../models/Alert');
const Drill = require('../models/Drill');
const School = require('../models/School');
const asyncHandler = require('../utils/asyncHandler');
const { schoolFilter } = require('../middleware/auth');
const { combinedScore, riskLevel } = require('../utils/scoring');

const oid = (id) => new mongoose.Types.ObjectId(String(id));
const toMap = (rows) => rows.reduce((m, r) => ({ ...m, [r._id]: r.count }), {});
const countBy = (Model, match, field) =>
  Model.aggregate([{ $match: match }, { $group: { _id: `$${field}`, count: { $sum: 1 } } }]);

exports.overview = asyncHandler(async (req, res) => {
  const school = schoolFilter(req.user, req.query.school);
  const match = school ? { school: oid(school) } : {};

  const [byStatus, byPriority, byCategory, assetsByCondition, resolution, activeAlerts, upcomingDrills] = await Promise.all([
    countBy(Issue, match, 'status'),
    countBy(Issue, { ...match, status: { $ne: 'resolved' } }, 'priority'),
    countBy(Issue, match, 'category'),
    countBy(Asset, match, 'condition'),
    Issue.aggregate([
      { $match: { ...match, status: 'resolved', resolvedAt: { $exists: true } } },
      { $group: { _id: null, avgMs: { $avg: { $subtract: ['$resolvedAt', '$createdAt'] } }, count: { $sum: 1 } } },
    ]),
    Alert.countDocuments({ ...match, status: 'active' }),
    Drill.countDocuments({ ...match, status: 'scheduled', scheduledAt: { $gte: new Date() } }),
  ]);

  const status = toMap(byStatus);
  res.json({
    data: {
      issues: {
        byStatus: { open: 0, assigned: 0, in_progress: 0, resolved: 0, ...status },
        openByPriority: { low: 0, medium: 0, high: 0, critical: 0, ...toMap(byPriority) },
        byCategory: toMap(byCategory),
        totalOpen: (status.open || 0) + (status.assigned || 0) + (status.in_progress || 0),
        avgResolutionHours: resolution[0] ? Math.round((resolution[0].avgMs / 3600000) * 10) / 10 : null,
      },
      assets: { byCondition: { good: 0, fair: 0, poor: 0, critical: 0, ...toMap(assetsByCondition) } },
      activeAlerts,
      upcomingDrills,
    },
  });
});

// Schools ranked worst-first (lowest combined score). Schools never audited are listed last.
exports.ranking = asyncHandler(async (_req, res) => {
  const [schools, openCounts] = await Promise.all([
    School.find(),
    Issue.aggregate([{ $match: { status: { $ne: 'resolved' } } }, { $group: { _id: '$school', count: { $sum: 1 } } }]),
  ]);
  const open = new Map(openCounts.map((r) => [String(r._id), r.count]));
  const data = schools
    .map((s) => {
      const combined = combinedScore(s.safetyScore, s.inclusivityScore);
      return {
        schoolId: s._id,
        name: s.name,
        code: s.code,
        district: s.district,
        location: s.location,
        safetyScore: s.safetyScore,
        inclusivityScore: s.inclusivityScore,
        combinedScore: combined,
        riskLevel: riskLevel(combined),
        openIssues: open.get(String(s._id)) || 0,
      };
    })
    .sort((a, b) => (a.combinedScore ?? 101) - (b.combinedScore ?? 101) || b.openIssues - a.openIssues);
  res.json({ data });
});

// Reported vs resolved per month for the last N months (default 6), for trend charts.
exports.issuesByMonth = asyncHandler(async (req, res) => {
  const months = Math.min(Math.max(parseInt(req.query.months, 10) || 6, 1), 24);
  const school = schoolFilter(req.user, req.query.school);
  const match = school ? { school: oid(school) } : {};
  const start = new Date();
  start.setUTCDate(1);
  start.setUTCHours(0, 0, 0, 0);
  start.setUTCMonth(start.getUTCMonth() - (months - 1));

  const [reported, resolved] = await Promise.all([
    Issue.aggregate([{ $match: { ...match, createdAt: { $gte: start } } }, { $group: { _id: { $dateToString: { format: '%Y-%m', date: '$createdAt' } }, count: { $sum: 1 } } }]),
    Issue.aggregate([{ $match: { ...match, resolvedAt: { $gte: start } } }, { $group: { _id: { $dateToString: { format: '%Y-%m', date: '$resolvedAt' } }, count: { $sum: 1 } } }]),
  ]);
  const rMap = toMap(reported);
  const sMap = toMap(resolved);
  const data = [];
  for (let i = 0; i < months; i += 1) {
    const d = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + i, 1));
    const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
    data.push({ month: key, reported: rMap[key] || 0, resolved: sMap[key] || 0 });
  }
  res.json({ data });
});

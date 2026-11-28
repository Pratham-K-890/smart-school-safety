const mongoose = require('mongoose');
const Issue = require('../models/Issue');
const Asset = require('../models/Asset');
const Alert = require('../models/Alert');
const Drill = require('../models/Drill');
const School = require('../models/School');
const { clean } = require('./llm');

const DAY = 86400000;
const oid = (id) => new mongoose.Types.ObjectId(String(id));
const toMap = (rows) => rows.reduce((m, r) => ({ ...m, [r._id]: r.count }), {});
const countBy = (Model, match, field) => Model.aggregate([{ $match: match }, { $group: { _id: `$${field}`, count: { $sum: 1 } } }]);

/**
 * A compact, factual picture of the school (or all schools) computed from the database.
 * This is the ONLY thing the weekly brief and the "ask your data" assistant are allowed to talk about,
 * so every number the AI quotes exists here. Titles are public-written text and are cleaned and shortened.
 */
async function buildSnapshot({ schoolId } = {}) {
  const now = new Date();
  const match = schoolId ? { school: oid(schoolId) } : {};
  const open = { ...match, status: { $ne: 'resolved' } };
  const weekAgo = new Date(now.getTime() - 7 * DAY);
  const d90 = new Date(now.getTime() - 90 * DAY);
  const in30 = new Date(now.getTime() + 30 * DAY);

  const [byStatus, openByPriority, openByCategory, byCondition, reported7, resolved7, resolution, oldest, critical, overdue, due30, activeAlerts, upcoming, drillsDone, schools, openPerSchool] = await Promise.all([
    countBy(Issue, match, 'status'),
    countBy(Issue, open, 'priority'),
    countBy(Issue, open, 'category'),
    countBy(Asset, match, 'condition'),
    Issue.countDocuments({ ...match, createdAt: { $gte: weekAgo } }),
    Issue.countDocuments({ ...match, status: 'resolved', resolvedAt: { $gte: weekAgo } }),
    Issue.aggregate([
      { $match: { ...match, status: 'resolved', resolvedAt: { $exists: true } } },
      { $group: { _id: null, avgMs: { $avg: { $subtract: ['$resolvedAt', '$createdAt'] } } } },
    ]),
    Issue.find(open).sort({ createdAt: 1 }).limit(5).populate('school', 'name').lean(),
    Issue.find({ ...open, priority: 'critical' }).sort({ createdAt: 1 }).limit(5).populate('school', 'name').lean(),
    Asset.countDocuments({ ...match, $or: [{ expiryDate: { $lt: now } }, { nextServiceDue: { $lt: now } }] }),
    Asset.countDocuments({ ...match, $or: [{ expiryDate: { $gte: now, $lte: in30 } }, { nextServiceDue: { $gte: now, $lte: in30 } }] }),
    Alert.countDocuments({ ...match, status: 'active' }),
    Drill.find({ ...match, status: 'scheduled', scheduledAt: { $gte: now } }).sort({ scheduledAt: 1 }).limit(5).populate('school', 'name').lean(),
    Drill.countDocuments({ ...match, status: 'completed', completedAt: { $gte: d90 } }),
    School.find(schoolId ? { _id: schoolId } : {}).sort({ name: 1 }).limit(50).lean(),
    Issue.aggregate([{ $match: open }, { $group: { _id: '$school', open: { $sum: 1 }, critical: { $sum: { $cond: [{ $eq: ['$priority', 'critical'] }, 1, 0] } } } }]),
  ]);

  const status = { open: 0, assigned: 0, in_progress: 0, resolved: 0, ...toMap(byStatus) };
  const conditions = { good: 0, fair: 0, poor: 0, critical: 0, ...toMap(byCondition) };
  const perSchool = new Map(openPerSchool.map((r) => [String(r._id), r]));
  const issueLine = (i) => ({
    title: clean(i.title, 80),
    school: i.school && i.school.name,
    priority: i.priority,
    status: i.status,
    daysOpen: Math.floor((now - new Date(i.createdAt)) / DAY),
  });

  return {
    generatedAt: now.toISOString(),
    scope: schoolId && schools[0] ? schools[0].name : 'All schools',
    issues: {
      totalOpen: status.open + status.assigned + status.in_progress,
      byStatus: status,
      openByPriority: { low: 0, medium: 0, high: 0, critical: 0, ...toMap(openByPriority) },
      openByCategory: toMap(openByCategory),
      reportedLast7Days: reported7,
      resolvedLast7Days: resolved7,
      avgResolutionHours: resolution[0] ? Math.round((resolution[0].avgMs / 3600000) * 10) / 10 : null,
      oldestOpen: oldest.map(issueLine),
      criticalOpen: critical.map(issueLine),
    },
    assets: {
      total: Object.values(conditions).reduce((a, b) => a + b, 0),
      byCondition: conditions,
      maintenanceOverdue: overdue,
      maintenanceDueWithin30Days: due30,
    },
    alerts: { active: activeAlerts },
    drills: {
      completedLast90Days: drillsDone,
      upcoming: upcoming.map((d) => ({ type: d.type, school: d.school && d.school.name, date: new Date(d.scheduledAt).toISOString().slice(0, 10) })),
    },
    schools: schools.map((s) => {
      const p = perSchool.get(String(s._id)) || { open: 0, critical: 0 };
      return { name: s.name, safetyScore: s.safetyScore, inclusivityScore: s.inclusivityScore, openIssues: p.open, openCriticalIssues: p.critical };
    }),
  };
}

module.exports = { buildSnapshot };

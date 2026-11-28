const { api, connect, disconnect, clearDb, makeWorld } = require('./helpers');
const checklists = require('../src/utils/checklists');
const Issue = require('../src/models/Issue');

let w;
beforeAll(connect);
afterAll(disconnect);
beforeEach(async () => { await clearDb(); w = await makeWorld(); });

async function seedActivity() {
  const mk = (as, body) => api().post('/api/issues').set(as).send({ description: 'd', ...body }).then((r) => r.body.data);
  const i1 = await mk(w.as.staff1, { title: 'Ramp broken', priority: 'high', category: 'accessibility' });
  await mk(w.as.staff1, { title: 'Light fan not working', priority: 'low', category: 'electrical' });
  await mk(w.as.staff2, { title: 'Wall crack', priority: 'critical', category: 'infrastructure' });

  await api().patch(`/api/issues/${i1._id}/assign`).set(w.as.staff1).send({ technicianId: String(w.tech._id) });
  await api().patch(`/api/issues/${i1._id}/status`).set(w.as.tech).send({ status: 'in_progress' });
  await api().patch(`/api/issues/${i1._id}/status`).set(w.as.tech).send({ status: 'resolved' });
  // make resolution time deterministic: created 48h before it was resolved
  await Issue.collection.updateOne({ _id: new (require('mongoose').Types.ObjectId)(i1._id) }, { $set: { createdAt: new Date(Date.now() - 48 * 3600000) } });

  await api().post('/api/assets').set(w.as.staff1).send({ name: 'Ramp', type: 'ramp', condition: 'poor' });
  await api().post('/api/assets').set(w.as.staff1).send({ name: 'Extinguisher', type: 'fire_extinguisher', condition: 'good' });
  await api().post('/api/alerts/sos').set(w.as.staff1).send({ message: 'x' });
  await api().post('/api/drills').set(w.as.staff1).send({ type: 'fire', scheduledAt: new Date(Date.now() + 86400000).toISOString() });
}

describe('analytics overview', () => {
  test('admin sees district totals', async () => {
    await seedActivity();
    const { data } = (await api().get('/api/analytics/overview').set(w.as.admin)).body;
    expect(data.issues.byStatus).toEqual({ open: 2, assigned: 0, in_progress: 0, resolved: 1 });
    expect(data.issues.totalOpen).toBe(2);
    expect(data.issues.openByPriority).toEqual({ low: 1, medium: 0, high: 0, critical: 1 });
    expect(data.issues.avgResolutionHours).toBeGreaterThan(47);
    expect(data.issues.avgResolutionHours).toBeLessThan(49);
    expect(data.assets.byCondition).toEqual({ good: 1, fair: 0, poor: 1, critical: 0 });
    expect(data.activeAlerts).toBe(1);
    expect(data.upcomingDrills).toBe(1);
  });

  test('staff numbers are limited to their own school and cannot be widened', async () => {
    await seedActivity();
    const own = (await api().get('/api/analytics/overview').set(w.as.staff2)).body.data;
    expect(own.issues.totalOpen).toBe(1);
    expect(own.activeAlerts).toBe(0);
    const widened = (await api().get(`/api/analytics/overview?school=${w.school1._id}`).set(w.as.staff2)).body.data;
    expect(widened.issues.totalOpen).toBe(1);
    const filtered = (await api().get(`/api/analytics/overview?school=${w.school1._id}`).set(w.as.admin)).body.data;
    expect(filtered.issues.totalOpen).toBe(1);
    expect(filtered.activeAlerts).toBe(1);
  });

  test('empty database returns zeros, not errors', async () => {
    const { data } = (await api().get('/api/analytics/overview').set(w.as.admin)).body;
    expect(data.issues.totalOpen).toBe(0);
    expect(data.issues.avgResolutionHours).toBeNull();
  });

  test('technicians are blocked', async () => {
    expect((await api().get('/api/analytics/overview').set(w.as.tech)).status).toBe(403);
    expect((await api().get('/api/analytics/issues-by-month').set(w.as.tech)).status).toBe(403);
  });
});

describe('ranking', () => {
  test('worst schools first, unaudited last, admin only', async () => {
    const keys = checklists.templates.safety.map((t) => t.key);
    await api().post('/api/inspections').set(w.as.staff1).send({ type: 'safety', items: keys.map((key) => ({ key, compliant: true })) }); // 100
    await api().post('/api/inspections').set(w.as.staff2).send({ type: 'safety', items: keys.slice(0, 3).map((key) => ({ key, compliant: true })) }); // 25
    await api().post('/api/schools').set(w.as.admin).send({ name: 'Unaudited', code: 'S3' });
    await api().post('/api/issues').set(w.as.staff2).send({ title: 'Wall crack', description: 'big' });

    const res = await api().get('/api/analytics/ranking').set(w.as.admin);
    expect(res.status).toBe(200);
    expect(res.body.data.map((r) => r.code)).toEqual(['S2', 'S1', 'S3']);
    expect(res.body.data[0]).toMatchObject({ combinedScore: 25, riskLevel: 'high', openIssues: 1 });
    expect(res.body.data[0].location).toMatchObject({ lat: 13 });
    expect(res.body.data[2]).toMatchObject({ combinedScore: null, riskLevel: 'unknown' });
    expect((await api().get('/api/analytics/ranking').set(w.as.staff1)).status).toBe(403);
  });
});

describe('issues by month', () => {
  test('returns a zero-filled series for the requested window', async () => {
    await seedActivity();
    const res = await api().get('/api/analytics/issues-by-month?months=3').set(w.as.admin);
    expect(res.body.data).toHaveLength(3);
    const last = res.body.data[2];
    expect(last.month).toMatch(/^\d{4}-\d{2}$/);
    expect(last.reported).toBeGreaterThanOrEqual(2);
    expect(last.resolved).toBe(1);
    expect(res.body.data[0]).toMatchObject({ reported: 0, resolved: 0 });
  });
});

describe('PDF report', () => {
  test('generates a PDF for a school the user can access', async () => {
    await seedActivity();
    const res = await api().get(`/api/reports/school/${w.school1._id}/pdf`).set(w.as.staff1).buffer(true).parse((r, cb) => {
      const chunks = [];
      r.on('data', (c) => chunks.push(c));
      r.on('end', () => cb(null, Buffer.concat(chunks)));
    });
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toBe('application/pdf');
    expect(res.headers['content-disposition']).toContain('S1-inspection-report.pdf');
    expect(res.body.slice(0, 5).toString()).toBe('%PDF-');
    expect(res.body.length).toBeGreaterThan(1000);
  });

  test('access control and error cases', async () => {
    expect((await api().get(`/api/reports/school/${w.school2._id}/pdf`).set(w.as.staff1)).status).toBe(403);
    expect((await api().get(`/api/reports/school/${w.school1._id}/pdf`).set(w.as.tech)).status).toBe(403);
    expect((await api().get('/api/reports/school/64b7f0f0f0f0f0f0f0f0f0f0/pdf').set(w.as.admin)).status).toBe(404);
    expect((await api().get(`/api/reports/school/${w.school1._id}/pdf`)).status).toBe(401);
  });
});

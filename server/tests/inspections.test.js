const { api, connect, disconnect, clearDb, makeWorld } = require('./helpers');
const checklists = require('../src/utils/checklists');
const { scoreInspection, combinedScore, riskLevel } = require('../src/utils/scoring');

let w;
beforeAll(connect);
afterAll(disconnect);
beforeEach(async () => { await clearDb(); w = await makeWorld(); });

const allKeys = (type) => checklists.templates[type].map((t) => t.key);

describe('scoring (unit)', () => {
  test('score is compliant / total; skipped items count as failed', () => {
    const keys = allKeys('safety');
    expect(scoreInspection('safety', keys.map((key) => ({ key, compliant: true }))).score).toBe(100);
    expect(scoreInspection('safety', []).score).toBe(0);
    const half = scoreInspection('safety', keys.slice(0, keys.length / 2).map((key) => ({ key, compliant: true })));
    expect(half.score).toBe(50);
    expect(half.items).toHaveLength(keys.length);
  });

  test('risk levels and combined score', () => {
    expect(combinedScore(80, 60)).toBe(70);
    expect(combinedScore(80, null)).toBe(80);
    expect(combinedScore(null, null)).toBeNull();
    expect([riskLevel(null), riskLevel(10), riskLevel(49), riskLevel(50), riskLevel(74), riskLevel(75)]).toEqual(['unknown', 'high', 'high', 'medium', 'medium', 'low']);
  });
});

describe('inspections API', () => {
  test('templates are available to any logged-in user', async () => {
    const res = await api().get('/api/inspections/templates').set(w.as.tech);
    expect(res.status).toBe(200);
    expect(res.body.data.safety.length).toBeGreaterThan(5);
    expect(res.body.data.inclusivity[0]).toHaveProperty('key');
  });

  test('submitting updates the school score and returns the risk level', async () => {
    const items = allKeys('safety').slice(0, 6).map((key) => ({ key, compliant: true })); // 6 of 12
    const res = await api().post('/api/inspections').set(w.as.staff1).send({ type: 'safety', items, notes: 'Term 2 audit' });
    expect(res.status).toBe(201);
    expect(res.body.data.score).toBe(50);
    expect(res.body.school).toMatchObject({ safetyScore: 50, inclusivityScore: null, combinedScore: 50, riskLevel: 'medium' });

    const inc = await api().post('/api/inspections').set(w.as.staff1).send({ type: 'inclusivity', items: allKeys('inclusivity').map((key) => ({ key, compliant: true })) });
    expect(inc.body.school).toMatchObject({ safetyScore: 50, inclusivityScore: 100, combinedScore: 75, riskLevel: 'low' });

    const score = await api().get(`/api/schools/${w.school1._id}/score`).set(w.as.staff1);
    expect(score.body.data).toMatchObject({ safetyScore: 50, inclusivityScore: 100, combinedScore: 75, riskLevel: 'low' });
    expect(score.body.data.lastSafetyAuditAt).toBeTruthy();
  });

  test('the latest audit replaces the previous score; history is kept', async () => {
    await api().post('/api/inspections').set(w.as.staff1).send({ type: 'safety', items: [] });
    await api().post('/api/inspections').set(w.as.staff1).send({ type: 'safety', items: allKeys('safety').map((key) => ({ key, compliant: true })) });
    expect((await api().get(`/api/schools/${w.school1._id}/score`).set(w.as.staff1)).body.data.safetyScore).toBe(100);
    expect((await api().get('/api/inspections?type=safety').set(w.as.staff1)).body.total).toBe(2);
  });

  test('rejects unknown types, unknown items and non-array items', async () => {
    expect((await api().post('/api/inspections').set(w.as.staff1).send({ type: 'fun', items: [] })).status).toBe(400);
    expect((await api().post('/api/inspections').set(w.as.staff1).send({ type: 'safety', items: 'yes' })).status).toBe(400);
    const res = await api().post('/api/inspections').set(w.as.staff1).send({ type: 'safety', items: [{ key: 'made_up', compliant: true }] });
    expect(res.status).toBe(400);
    expect(res.body.error.details.unknown).toEqual(['made_up']);
  });

  test('permissions: technicians blocked, staff limited to own school, admin must name a school', async () => {
    expect((await api().post('/api/inspections').set(w.as.tech).send({ type: 'safety', items: [] })).status).toBe(403);
    expect((await api().post('/api/inspections').set(w.as.admin).send({ type: 'safety', items: [] })).status).toBe(400);
    const adminRes = await api().post('/api/inspections').set(w.as.admin).send({ type: 'safety', items: [], school: String(w.school2._id) });
    expect(adminRes.status).toBe(201);
    const own = await api().post('/api/inspections').set(w.as.staff1).send({ type: 'safety', items: [], school: String(w.school2._id) });
    expect(String(own.body.data.school)).toBe(String(w.school1._id)); // body.school ignored for staff
    const other = await api().get(`/api/inspections/${adminRes.body.data._id}`).set(w.as.staff1);
    expect(other.status).toBe(403);
  });
});

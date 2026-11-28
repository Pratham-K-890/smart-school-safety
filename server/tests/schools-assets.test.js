const { api, connect, disconnect, clearDb, makeWorld } = require('./helpers');

let w;
beforeAll(connect);
afterAll(disconnect);
beforeEach(async () => { await clearDb(); w = await makeWorld(); });

describe('schools', () => {
  test('public school list needs no auth and exposes only basic fields', async () => {
    const res = await api().get('/api/public/schools');
    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(2);
    expect(Object.keys(res.body.data[0]).sort()).toEqual(['_id', 'code', 'district', 'name']);
  });

  test('admin sees all schools, staff only their own', async () => {
    expect((await api().get('/api/schools').set(w.as.admin)).body.total).toBe(2);
    const staff = await api().get('/api/schools').set(w.as.staff1);
    expect(staff.body.data).toHaveLength(1);
    expect(staff.body.data[0].code).toBe('S1');
  });

  test('only admin creates schools; duplicate code is rejected', async () => {
    const body = { name: 'New', code: 's3', district: 'South' };
    expect((await api().post('/api/schools').set(w.as.staff1).send(body)).status).toBe(403);
    const ok = await api().post('/api/schools').set(w.as.admin).send(body);
    expect(ok.status).toBe(201);
    expect(ok.body.data.code).toBe('S3');
    expect((await api().post('/api/schools').set(w.as.admin).send(body)).status).toBe(409);
  });

  test('staff cannot open another school', async () => {
    expect((await api().get(`/api/schools/${w.school2._id}`).set(w.as.staff1)).status).toBe(403);
    expect((await api().get(`/api/schools/${w.school1._id}`).set(w.as.staff1)).status).toBe(200);
    expect((await api().get(`/api/schools/${w.school2._id}/score`).set(w.as.staff1)).status).toBe(403);
  });

  test('score endpoint reports unknown risk before any audit', async () => {
    const res = await api().get(`/api/schools/${w.school1._id}/score`).set(w.as.staff1);
    expect(res.body.data).toMatchObject({ safetyScore: null, combinedScore: null, riskLevel: 'unknown', openIssues: 0 });
  });
});

describe('assets', () => {
  const asset = { name: 'Corridor extinguisher', type: 'fire_extinguisher', condition: 'good' };

  test('staff creates assets in their own school regardless of body.school', async () => {
    const res = await api().post('/api/assets').set(w.as.staff1).send({ ...asset, school: String(w.school2._id) });
    expect(res.status).toBe(201);
    expect(String(res.body.data.school)).toBe(String(w.school1._id));
  });

  test('admin must name a school; technicians cannot create', async () => {
    expect((await api().post('/api/assets').set(w.as.admin).send(asset)).status).toBe(400);
    expect((await api().post('/api/assets').set(w.as.admin).send({ ...asset, school: String(w.school2._id) })).status).toBe(201);
    expect((await api().post('/api/assets').set(w.as.tech).send(asset)).status).toBe(403);
  });

  test('validates enums', async () => {
    const res = await api().post('/api/assets').set(w.as.staff1).send({ name: 'x', type: 'spaceship' });
    expect(res.status).toBe(400);
    expect(res.body.error.details[0].field).toBe('type');
  });

  test('list is scoped to school and filterable', async () => {
    await api().post('/api/assets').set(w.as.staff1).send({ ...asset, condition: 'poor' });
    await api().post('/api/assets').set(w.as.staff1).send(asset);
    await api().post('/api/assets').set(w.as.staff2).send(asset);
    expect((await api().get('/api/assets').set(w.as.staff1)).body.total).toBe(2);
    expect((await api().get('/api/assets?condition=poor').set(w.as.staff1)).body.total).toBe(1);
    expect((await api().get('/api/assets').set(w.as.admin)).body.total).toBe(3);
    // staff cannot widen their scope with ?school=
    expect((await api().get(`/api/assets?school=${w.school2._id}`).set(w.as.staff1)).body.total).toBe(2);
  });

  test('cross-school update/delete is forbidden', async () => {
    const created = await api().post('/api/assets').set(w.as.staff2).send(asset);
    const id = created.body.data._id;
    expect((await api().patch(`/api/assets/${id}`).set(w.as.staff1).send({ condition: 'critical' })).status).toBe(403);
    expect((await api().delete(`/api/assets/${id}`).set(w.as.staff1)).status).toBe(403);
    expect((await api().patch(`/api/assets/${id}`).set(w.as.staff2).send({ condition: 'critical' })).body.data.condition).toBe('critical');
    expect((await api().delete(`/api/assets/${id}`).set(w.as.staff2)).status).toBe(200);
    expect((await api().get(`/api/assets/${id}`).set(w.as.staff2)).status).toBe(404);
  });

  test('maintenance reminders list overdue and soon-due assets only', async () => {
    const day = 86400000;
    const mk = (name, extra) => api().post('/api/assets').set(w.as.staff1).send({ name, type: 'fire_extinguisher', ...extra });
    await mk('overdue', { expiryDate: new Date(Date.now() - 3 * day) });
    await mk('soon', { nextServiceDue: new Date(Date.now() + 10 * day) });
    await mk('later', { expiryDate: new Date(Date.now() + 200 * day) });
    await mk('no dates', {});
    const res = await api().get('/api/assets/due?days=30').set(w.as.staff1);
    expect(res.body.data.map((a) => a.name).sort()).toEqual(['overdue', 'soon']);
    expect(res.body.data.find((a) => a.name === 'overdue').overdue).toBe(true);
    expect(res.body.data.find((a) => a.name === 'soon').overdue).toBe(false);
  });
});

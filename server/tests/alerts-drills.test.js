const http = require('http');
const { io: ioClient } = require('socket.io-client');
const { api, connect, disconnect, clearDb, makeWorld } = require('./helpers');
const app = require('../src/app');
const { initSocket } = require('../src/socket');
const { signToken } = require('../src/middleware/auth');

let w;
let server;
let url;
beforeAll(async () => {
  await connect();
  server = http.createServer(app);
  app.set('io', initSocket(server));
  await new Promise((r) => server.listen(0, r));
  url = `http://localhost:${server.address().port}`;
});
afterAll(async () => {
  app.get('io').close();
  await disconnect();
});
beforeEach(async () => { await clearDb(); w = await makeWorld(); });

const connectSocket = (user) =>
  new Promise((resolve, reject) => {
    const s = ioClient(url, { auth: { token: signToken(user) }, transports: ['websocket'], reconnection: false });
    s.on('connect', () => resolve(s));
    s.on('connect_error', reject);
  });
const waitFor = (socket, event, ms = 1500) =>
  new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`timeout waiting for ${event}`)), ms);
    socket.once(event, (p) => { clearTimeout(t); resolve(p); });
  });
const expectSilence = (socket, event, ms = 400) =>
  new Promise((resolve, reject) => {
    const t = setTimeout(resolve, ms);
    socket.once(event, () => { clearTimeout(t); reject(new Error(`unexpected ${event}`)); });
  });

describe('SOS alerts', () => {
  test('raising an SOS stores it and broadcasts to admins and the same school only', async () => {
    const [adminS, staff1S, staff2S] = await Promise.all([connectSocket(w.admin), connectSocket(w.staff1), connectSocket(w.staff2)]);
    const gotAdmin = waitFor(adminS, 'alert:new');
    const gotStaff1 = waitFor(staff1S, 'alert:new');
    const silent = expectSilence(staff2S, 'alert:new');

    const res = await api().post('/api/alerts/sos').set(w.as.staff1).send({ type: 'fire', message: 'Smoke in lab', location: 'Science lab' });
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({ type: 'fire', status: 'active' });

    const [a, s] = await Promise.all([gotAdmin, gotStaff1]);
    expect(a.message).toBe('Smoke in lab');
    expect(s.school.code).toBe('S1');
    await silent;
    [adminS, staff1S, staff2S].forEach((x) => x.close());
  });

  test('resolving broadcasts alert:resolved and cannot be repeated', async () => {
    const staffS = await connectSocket(w.staff1);
    const sos = await api().post('/api/alerts/sos').set(w.as.staff1).send({ message: 'Test' });
    const evt = waitFor(staffS, 'alert:resolved');
    const res = await api().patch(`/api/alerts/${sos.body.data._id}/resolve`).set(w.as.staff1);
    expect(res.body.data.status).toBe('resolved');
    expect((await evt).status).toBe('resolved');
    expect((await api().patch(`/api/alerts/${sos.body.data._id}/resolve`).set(w.as.staff1)).status).toBe(400);
    staffS.close();
  });

  test('socket connections without a valid token are refused', async () => {
    await expect(new Promise((resolve, reject) => {
      const s = ioClient(url, { auth: { token: 'bad' }, transports: ['websocket'], reconnection: false });
      s.on('connect', () => { s.close(); resolve(); });
      s.on('connect_error', (e) => { s.close(); reject(e); });
    })).rejects.toThrow('unauthorized');
  });

  test('permissions and scoping', async () => {
    const sos = await api().post('/api/alerts/sos').set(w.as.staff1).send({ message: 'Help' });
    // admin must name a school
    expect((await api().post('/api/alerts/sos').set(w.as.admin).send({ message: 'x' })).status).toBe(400);
    expect((await api().post('/api/alerts/sos').set(w.as.admin).send({ message: 'x', school: String(w.school2._id) })).status).toBe(201);
    // a technician tied to another school cannot raise one for school 1
    expect((await api().post('/api/alerts/sos').set(w.as.techS2).send({ school: String(w.school1._id) })).status).toBe(403);
    // lists are scoped
    expect((await api().get('/api/alerts').set(w.as.staff1)).body.total).toBe(1);
    expect((await api().get('/api/alerts?status=active').set(w.as.admin)).body.total).toBe(2);
    // other school's staff cannot resolve; technicians cannot resolve
    expect((await api().patch(`/api/alerts/${sos.body.data._id}/resolve`).set(w.as.staff2)).status).toBe(403);
    expect((await api().patch(`/api/alerts/${sos.body.data._id}/resolve`).set(w.as.tech)).status).toBe(403);
  });

  test('invalid alert type is rejected', async () => {
    expect((await api().post('/api/alerts/sos').set(w.as.staff1).send({ type: 'prank' })).status).toBe(400);
  });
});

describe('drills', () => {
  const when = (days) => new Date(Date.now() + days * 86400000).toISOString();

  test('schedule, list upcoming, complete with metrics', async () => {
    const created = await api().post('/api/drills').set(w.as.staff1).send({ type: 'fire', scheduledAt: when(7) });
    expect(created.status).toBe(201);
    expect(created.body.data.status).toBe('scheduled');
    await api().post('/api/drills').set(w.as.staff1).send({ type: 'earthquake', scheduledAt: when(30) }).expect(201);

    const upcoming = await api().get('/api/drills?upcoming=true').set(w.as.staff1);
    expect(upcoming.body.data.map((d) => d.type)).toEqual(['fire', 'earthquake']); // soonest first

    const done = await api().patch(`/api/drills/${created.body.data._id}/complete`).set(w.as.staff1).send({ durationSeconds: 210, participants: 480, notes: 'All blocks cleared' });
    expect(done.body.data).toMatchObject({ status: 'completed', durationSeconds: 210, participants: 480 });
    expect(done.body.data.completedAt).toBeTruthy();
    expect((await api().patch(`/api/drills/${created.body.data._id}/complete`).set(w.as.staff1).send({})).status).toBe(400);
    expect((await api().get('/api/drills?upcoming=true').set(w.as.staff1)).body.total).toBe(1);
  });

  test('reschedule and cancel; completed drills are locked', async () => {
    const d = (await api().post('/api/drills').set(w.as.staff1).send({ type: 'evacuation', scheduledAt: when(3) })).body.data;
    const moved = await api().patch(`/api/drills/${d._id}`).set(w.as.staff1).send({ scheduledAt: when(10) });
    expect(new Date(moved.body.data.scheduledAt) > new Date(d.scheduledAt)).toBe(true);
    expect((await api().patch(`/api/drills/${d._id}`).set(w.as.staff1).send({ status: 'completed' })).status).toBe(400);
    expect((await api().patch(`/api/drills/${d._id}`).set(w.as.staff1).send({ status: 'cancelled' })).body.data.status).toBe('cancelled');
    expect((await api().patch(`/api/drills/${d._id}`).set(w.as.staff1).send({ notes: 'x' })).status).toBe(400);
  });

  test('validation and permissions', async () => {
    expect((await api().post('/api/drills').set(w.as.staff1).send({ type: 'fire' })).status).toBe(400); // no date
    expect((await api().post('/api/drills').set(w.as.staff1).send({ type: 'dance', scheduledAt: when(1) })).status).toBe(400);
    expect((await api().post('/api/drills').set(w.as.tech).send({ type: 'fire', scheduledAt: when(1) })).status).toBe(403);
    const d = (await api().post('/api/drills').set(w.as.staff2).send({ type: 'fire', scheduledAt: when(1) })).body.data;
    expect((await api().patch(`/api/drills/${d._id}/complete`).set(w.as.staff1).send({})).status).toBe(403);
    expect((await api().get('/api/drills').set(w.as.staff1)).body.total).toBe(0);
  });
});

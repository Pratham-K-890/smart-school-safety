const { api, connect, disconnect, clearDb, makeWorld, bearer } = require('./helpers');

let w;
beforeAll(connect);
afterAll(disconnect);
beforeEach(async () => { await clearDb(); w = await makeWorld(); });

describe('auth', () => {
  test('staff can register with a school and receives a token', async () => {
    const res = await api().post('/api/auth/register').send({ name: 'New Staff', email: 'NEW@t.test', password: 'Password123', role: 'staff', school: String(w.school1._id) });
    expect(res.status).toBe(201);
    expect(res.body.data.token).toBeTruthy();
    expect(res.body.data.user.email).toBe('new@t.test');
    expect(res.body.data.user.password).toBeUndefined();
  });

  test('cannot self-register as admin', async () => {
    const res = await api().post('/api/auth/register').send({ name: 'Evil', email: 'evil@t.test', password: 'Password123', role: 'admin' });
    expect(res.status).toBe(403);
  });

  test('staff registration requires a school', async () => {
    const res = await api().post('/api/auth/register').send({ name: 'X', email: 'x@t.test', password: 'Password123', role: 'staff' });
    expect(res.status).toBe(400);
  });

  test('rejects short passwords and duplicate emails', async () => {
    const short = await api().post('/api/auth/register').send({ name: 'X', email: 'x@t.test', password: 'short', role: 'technician' });
    expect(short.status).toBe(400);
    const dup = await api().post('/api/auth/register').send({ name: 'Dup', email: 'admin@t.test', password: 'Password123', role: 'technician' });
    expect(dup.status).toBe(409);
  });

  test('login succeeds with correct credentials and fails otherwise', async () => {
    const ok = await api().post('/api/auth/login').send({ email: 'admin@t.test', password: 'Password123' });
    expect(ok.status).toBe(200);
    expect(ok.body.data.user.role).toBe('admin');

    const bad = await api().post('/api/auth/login').send({ email: 'admin@t.test', password: 'wrong-password' });
    expect(bad.status).toBe(401);
    const unknown = await api().post('/api/auth/login').send({ email: 'nobody@t.test', password: 'Password123' });
    expect(unknown.status).toBe(401);
    expect(unknown.body.error.message).toBe(bad.body.error.message); // no account enumeration
  });

  test('protected routes need a valid token', async () => {
    expect((await api().get('/api/auth/me')).status).toBe(401);
    expect((await api().get('/api/auth/me').set(bearer('garbage'))).status).toBe(401);
    const me = await api().get('/api/auth/me').set(w.as.staff1);
    expect(me.status).toBe(200);
    expect(me.body.data.school.name).toBe('School One');
  });

  test('disabled accounts are locked out even with a valid token', async () => {
    await api().patch(`/api/users/${w.staff1._id}`).set(w.as.admin).send({ active: false }).expect(200);
    expect((await api().get('/api/auth/me').set(w.as.staff1)).status).toBe(401);
    const login = await api().post('/api/auth/login').send({ email: 'staffone@t.test', password: 'Password123' });
    expect(login.status).toBe(403);
  });

  test('change password requires the current password', async () => {
    const bad = await api().patch('/api/auth/password').set(w.as.staff1).send({ currentPassword: 'nope', newPassword: 'NewPassword123' });
    expect(bad.status).toBe(401);
    await api().patch('/api/auth/password').set(w.as.staff1).send({ currentPassword: 'Password123', newPassword: 'NewPassword123' }).expect(200);
    await api().post('/api/auth/login').send({ email: 'staffone@t.test', password: 'NewPassword123' }).expect(200);
  });

  test('malformed ids return 400, unknown routes 404', async () => {
    expect((await api().get('/api/schools/not-an-id').set(w.as.admin)).status).toBe(400);
    expect((await api().get('/api/nope')).status).toBe(401); // auth wall comes first, route existence is not leaked
    expect((await api().get('/api/nope').set(w.as.admin)).status).toBe(404);
  });
});

describe('user management', () => {
  test('only admin can list/create users; admin cannot demote themselves', async () => {
    expect((await api().get('/api/users').set(w.as.staff1)).status).toBe(403);
    const list = await api().get('/api/users').set(w.as.admin);
    expect(list.status).toBe(200);
    expect(list.body.total).toBe(5);

    const created = await api().post('/api/users').set(w.as.admin).send({ name: 'Second Admin', email: 'a2@t.test', password: 'Password123', role: 'admin' });
    expect(created.status).toBe(201);

    const self = await api().patch(`/api/users/${w.admin._id}`).set(w.as.admin).send({ role: 'staff' });
    expect(self.status).toBe(400);
  });

  test('technician list is limited to the caller school plus district-wide technicians', async () => {
    const res = await api().get('/api/users/technicians').set(w.as.staff1);
    const names = res.body.data.map((u) => u.name);
    expect(names).toEqual(['Tech Wide']); // Tech Two belongs to school 2
    const res2 = await api().get('/api/users/technicians').set(w.as.staff2);
    expect(res2.body.data.map((u) => u.name).sort()).toEqual(['Tech Two', 'Tech Wide']);
  });
});

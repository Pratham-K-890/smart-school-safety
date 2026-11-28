const fs = require('fs');
const os = require('os');
const path = require('path');
const jsQR = require('jsqr');
const { PNG } = require('pngjs');
const { api, connect, disconnect, clearDb, makeWorld } = require('./helpers');
const Asset = require('../src/models/Asset');
const Issue = require('../src/models/Issue');
const config = require('../src/config/env');

let w;
beforeAll(connect);
afterAll(disconnect);
beforeEach(async () => { await clearDb(); w = await makeWorld(); });

const binary = (r, cb) => { const c = []; r.on('data', (d) => c.push(d)); r.on('end', () => cb(null, Buffer.concat(c))); };
const mkRoom = async (as, name = '503', extra = {}) =>
  (await api().post('/api/assets').set(as).send({ name, type: 'classroom', location: 'Block B, 5th floor', ...extra })).body.data;
const tokenOf = async (id) => (await Asset.findById(id)).qrToken;
const base = () => config.publicAppUrl.replace(/\/+$/, '');

describe('QR token and image', () => {
  test('every new asset gets a random token that is never leaked in API responses', async () => {
    const room = await mkRoom(w.as.staff1);
    expect(room.qrToken).toBeUndefined();
    const token = await tokenOf(room._id);
    expect(token).toMatch(/^[A-Za-z0-9_-]{12}$/);
    const other = await mkRoom(w.as.staff1, '504');
    expect(await tokenOf(other._id)).not.toBe(token);
    const list = await api().get('/api/assets').set(w.as.staff1);
    expect(JSON.stringify(list.body)).not.toContain(token);
  });

  test('qr info returns the scan URL', async () => {
    const room = await mkRoom(w.as.staff1);
    const res = await api().get(`/api/assets/${room._id}/qr`).set(w.as.staff1);
    expect(res.body.data.url).toBe(`${base()}/r/${await tokenOf(room._id)}`);
  });

  test('the PNG is a real QR code that decodes to the scan URL', async () => {
    const room = await mkRoom(w.as.staff1);
    const res = await api().get(`/api/assets/${room._id}/qr.png`).set(w.as.staff1).buffer(true).parse(binary);
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toBe('image/png');
    const img = PNG.sync.read(res.body);
    const decoded = jsQR(new Uint8ClampedArray(img.data), img.width, img.height);
    expect(decoded).not.toBeNull();
    expect(decoded.data).toBe(`${base()}/r/${await tokenOf(room._id)}`);
  });

  test('only admin/staff of the right school can fetch or rotate it', async () => {
    const room = await mkRoom(w.as.staff1);
    expect((await api().get(`/api/assets/${room._id}/qr.png`).set(w.as.staff2)).status).toBe(403);
    expect((await api().get(`/api/assets/${room._id}/qr`).set(w.as.tech)).status).toBe(403);
    expect((await api().post(`/api/assets/${room._id}/qr/regenerate`).set(w.as.staff2)).status).toBe(403);
    expect((await api().get(`/api/assets/${room._id}/qr`)).status).toBe(401);
  });

  test('assets created before QR support get a token lazily', async () => {
    const { insertedId } = await Asset.collection.insertOne({ school: w.school1._id, name: 'Old lab', type: 'lab', condition: 'good', createdAt: new Date(), updatedAt: new Date() });
    const res = await api().get(`/api/assets/${insertedId}/qr`).set(w.as.staff1);
    expect(res.status).toBe(200);
    const token = await tokenOf(insertedId);
    expect(token).toBeTruthy();
    expect((await api().get(`/api/assets/${insertedId}/qr`).set(w.as.staff1)).body.data.url).toContain(token); // stable on repeat
  });

  test('regenerating kills the old code and activates the new one', async () => {
    const room = await mkRoom(w.as.staff1);
    const oldToken = await tokenOf(room._id);
    const res = await api().post(`/api/assets/${room._id}/qr/regenerate`).set(w.as.staff1);
    expect(res.status).toBe(200);
    const newToken = await tokenOf(room._id);
    expect(newToken).not.toBe(oldToken);
    expect(res.body.data.url).toContain(newToken);
    expect((await api().get(`/api/public/qr/${oldToken}`)).status).toBe(404);
    expect((await api().get(`/api/public/qr/${newToken}`)).status).toBe(200);
  });
});

describe('scanning (public)', () => {
  test('resolve shows room and school with no login and exposes nothing sensitive', async () => {
    const room = await mkRoom(w.as.staff1, '503', { notes: 'internal note', condition: 'poor' });
    const res = await api().get(`/api/public/qr/${await tokenOf(room._id)}`);
    expect(res.status).toBe(200);
    expect(res.body.data.asset).toMatchObject({ name: '503', type: 'classroom', location: 'Block B, 5th floor' });
    expect(res.body.data.school).toMatchObject({ name: 'School One', code: 'S1' });
    expect(res.body.data.openIssues).toEqual([]);
    const text = JSON.stringify(res.body);
    expect(text).not.toContain('internal note');
    expect(text).not.toContain('qrToken');
  });

  test('malformed or unknown tokens are 404', async () => {
    expect((await api().get('/api/public/qr/short')).status).toBe(404);
    expect((await api().get('/api/public/qr/' + 'A'.repeat(12))).status).toBe(404);
    expect((await api().get('/api/public/qr/%24ne')).status).toBe(404);
    expect((await api().post('/api/public/qr/' + 'A'.repeat(12) + '/issues').send({ description: 'x' })).status).toBe(404);
  });

  test('reporting via QR creates an issue tied to that room, school and the QR source', async () => {
    const room = await mkRoom(w.as.staff1, '503');
    const token = await tokenOf(room._id);
    const res = await api().post(`/api/public/qr/${token}/issues`).send({ title: 'Fan falling', description: 'Ceiling fan is wobbling and may fall', priority: 'critical' });
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({ status: 'open', room: '503' });
    expect(res.body.data.reportedBy).toBeUndefined();

    const stored = await Issue.findById(res.body.data.id);
    expect(String(stored.asset)).toBe(String(room._id));
    expect(String(stored.school)).toBe(String(w.school1._id));
    expect(stored).toMatchObject({ anonymous: true, source: 'qr', priority: 'medium', category: 'infrastructure' });
    expect(stored.reportedBy).toBeUndefined();

    // staff of that school see it linked to the room; the other school does not
    const mine = await api().get('/api/issues').set(w.as.staff1);
    expect(mine.body.data[0].asset.name).toBe('503');
    expect((await api().get('/api/issues').set(w.as.staff2)).body.total).toBe(0);
  });

  test('title is optional (generated), description is required, category follows the room type', async () => {
    const toilet = await mkRoom(w.as.staff1, 'Girls toilet', { });
    await Asset.updateOne({ _id: toilet._id }, { type: 'toilet' });
    const token = await tokenOf(toilet._id);
    expect((await api().post(`/api/public/qr/${token}/issues`).send({ title: 'x' })).status).toBe(400);
    const ok = await api().post(`/api/public/qr/${token}/issues`).send({ description: 'Tap is leaking and the floor is slippery' });
    const stored = await Issue.findById(ok.body.data.id);
    expect(stored.title).toMatch(/^Girls toilet: Tap is leaking/);
    expect(stored.category).toBe('sanitation');
  });

  test('photos can be attached from the phone camera; non-images are refused', async () => {
    const room = await mkRoom(w.as.staff1);
    const token = await tokenOf(room._id);
    const png = path.join(os.tmpdir(), 'qr-pixel.png');
    fs.writeFileSync(png, Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64'));
    const ok = await api().post(`/api/public/qr/${token}/issues`).field('description', 'Window glass cracked').attach('photos', png).attach('photos', png);
    expect(ok.status).toBe(201);
    const stored = await Issue.findById(ok.body.data.id);
    expect(stored.photos).toHaveLength(2);
    expect((await api().get(stored.photos[0])).status).toBe(200);

    const txt = path.join(os.tmpdir(), 'qr-evil.txt');
    fs.writeFileSync(txt, 'nope');
    const bad = await api().post(`/api/public/qr/${token}/issues`).field('description', 'x').attach('photos', txt, { contentType: 'text/plain' });
    expect(bad.status).toBe(400);
  });

  test('scan page lists problems already reported for the room (to avoid duplicates); resolved ones disappear', async () => {
    const room = await mkRoom(w.as.staff1);
    const token = await tokenOf(room._id);
    const r1 = await api().post(`/api/public/qr/${token}/issues`).send({ title: 'Broken bench', description: 'Bench leg broken' });
    await api().post(`/api/public/qr/${token}/issues`).send({ title: 'Light flickers', description: 'Tube light flickers' });
    let view = await api().get(`/api/public/qr/${token}`);
    expect(view.body.data.openIssues.map((i) => i.title).sort()).toEqual(['Broken bench', 'Light flickers']);

    const id = r1.body.data.id;
    await api().patch(`/api/issues/${id}/assign`).set(w.as.staff1).send({ technicianId: String(w.tech._id) });
    await api().patch(`/api/issues/${id}/status`).set(w.as.tech).send({ status: 'in_progress' });
    await api().patch(`/api/issues/${id}/status`).set(w.as.tech).send({ status: 'resolved' });
    view = await api().get(`/api/public/qr/${token}`);
    expect(view.body.data.openIssues.map((i) => i.title)).toEqual(['Light flickers']);
  });
});

describe('bulk room creation', () => {
  test('creates many rooms, skips duplicates, each with its own token', async () => {
    const res = await api().post('/api/assets/bulk').set(w.as.staff1).send({ type: 'classroom', names: ['501', '502', '503', '503', ' 504 '], location: 'Block B' });
    expect(res.status).toBe(201);
    expect(res.body.created).toBe(4);
    const again = await api().post('/api/assets/bulk').set(w.as.staff1).send({ type: 'classroom', names: ['503', '505'] });
    expect(again.body.created).toBe(1);
    expect(again.body.skipped).toEqual(['503']);
    const tokens = (await Asset.find({ school: w.school1._id })).map((a) => a.qrToken);
    expect(tokens).toHaveLength(5);
    expect(new Set(tokens).size).toBe(5);
  });

  test('validation and permissions', async () => {
    expect((await api().post('/api/assets/bulk').set(w.as.staff1).send({ type: 'classroom', names: [] })).status).toBe(400);
    expect((await api().post('/api/assets/bulk').set(w.as.staff1).send({ type: 'spaceship', names: ['1'] })).status).toBe(400);
    expect((await api().post('/api/assets/bulk').set(w.as.tech).send({ type: 'classroom', names: ['1'] })).status).toBe(403);
    expect((await api().post('/api/assets/bulk').set(w.as.admin).send({ type: 'classroom', names: ['1'] })).status).toBe(400); // admin must name a school
    const ok = await api().post('/api/assets/bulk').set(w.as.admin).send({ type: 'classroom', names: ['1'], school: String(w.school2._id) });
    expect(String(ok.body.data[0].school)).toBe(String(w.school2._id));
  });
});

describe('printable label sheet', () => {
  const getSheet = (as, id, qs = '') => api().get(`/api/schools/${id}/qr-sheet.pdf${qs}`).set(as).buffer(true).parse(binary);

  test('produces a multi-page PDF with a label per room', async () => {
    await api().post('/api/assets/bulk').set(w.as.staff1).send({ type: 'classroom', names: Array.from({ length: 10 }, (_, i) => String(501 + i)) });
    const res = await getSheet(w.as.staff1, w.school1._id);
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toBe('application/pdf');
    expect(res.headers['content-disposition']).toContain('S1-qr-labels.pdf');
    expect(res.body.slice(0, 5).toString()).toBe('%PDF-');
    expect((res.body.toString('latin1').match(/\/Type \/Page\b/g) || []).length).toBe(2); // 10 labels, 8 per page
  });

  test('can be limited by type or ids; empty selection is a clear error', async () => {
    await api().post('/api/assets/bulk').set(w.as.staff1).send({ type: 'classroom', names: ['501', '502'] });
    await api().post('/api/assets').set(w.as.staff1).send({ name: 'Boys toilet', type: 'toilet' });
    expect((await getSheet(w.as.staff1, w.school1._id, '?type=toilet')).status).toBe(200);
    expect((await getSheet(w.as.staff1, w.school1._id, '?type=lab')).status).toBe(400);
  });

  test('access control', async () => {
    await api().post('/api/assets').set(w.as.staff1).send({ name: '501', type: 'classroom' });
    expect((await getSheet(w.as.staff2, w.school1._id)).status).toBe(403);
    expect((await getSheet(w.as.tech, w.school1._id)).status).toBe(403);
    expect((await getSheet(w.as.admin, w.school1._id)).status).toBe(200);
  });
});

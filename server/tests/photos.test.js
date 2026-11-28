const crypto = require('crypto');
const sharp = require('sharp');
const { api, connect, disconnect, clearDb, makeWorld } = require('./helpers');
const Photo = require('../src/models/Photo');
const Issue = require('../src/models/Issue');
const Asset = require('../src/models/Asset');

let w;
beforeAll(connect);
afterAll(disconnect);
beforeEach(async () => { await clearDb(); w = await makeWorld(); });

// A noisy picture compresses badly, so it behaves like a real phone photo.
async function noisyJpeg(width, height, { orientation, quality = 95 } = {}) {
  const raw = crypto.randomBytes(width * height * 3);
  let img = sharp(raw, { raw: { width, height, channels: 3 } });
  img = img.jpeg({ quality });
  if (orientation) img = img.withMetadata({ orientation });
  return img.toBuffer();
}
const bytes = (r, cb) => { const c = []; r.on('data', (d) => c.push(d)); r.on('end', () => cb(null, Buffer.concat(c))); };

describe('photo storage in MongoDB', () => {
  test('uploads are compressed, resized, stored in the database and served publicly', async () => {
    const original = await noisyJpeg(1600, 1200);
    const res = await api().post('/api/issues').set(w.as.staff1)
      .field('title', 'Broken bench').field('description', 'Bench leg is broken')
      .attach('photos', original, { filename: 'bench.jpg', contentType: 'image/jpeg' });
    expect(res.status).toBe(201);
    const [url] = res.body.data.photos;
    expect(url).toMatch(/^\/api\/photos\/[A-Za-z0-9_-]{22}$/);

    expect(await Photo.countDocuments()).toBe(1);
    const stored = await Photo.findOne();
    expect(stored.size).toBeLessThan(original.length);
    expect(stored.data.length).toBe(stored.size);
    expect(Math.max(stored.width, stored.height)).toBe(1280);

    // served with no login (so <img src> works), cached, and really is the compressed JPEG
    const served = await api().get(url).buffer(true).parse(bytes);
    expect(served.status).toBe(200);
    expect(served.headers['content-type']).toBe('image/jpeg');
    expect(served.headers['cache-control']).toContain('immutable');
    expect(served.body.length).toBe(stored.size);
    expect(served.body.slice(0, 2).toString('hex')).toBe('ffd8'); // JPEG magic bytes
  });

  test('small images are not enlarged', async () => {
    const small = await sharp({ create: { width: 300, height: 200, channels: 3, background: '#336699' } }).png().toBuffer();
    await api().post('/api/issues').set(w.as.staff1).field('title', 't').field('description', 'd').attach('photos', small, { filename: 'a.png', contentType: 'image/png' }).expect(201);
    const stored = await Photo.findOne();
    expect([stored.width, stored.height]).toEqual([300, 200]);
  });

  test('phone rotation (EXIF) is applied and all metadata is stripped', async () => {
    // Stored as 400x200 with orientation 6 (rotate 90 degrees): should come out upright as 200x400.
    const tilted = await noisyJpeg(400, 200, { orientation: 6 });
    expect((await sharp(tilted).metadata()).orientation).toBe(6);
    await api().post('/api/issues').set(w.as.staff1).field('title', 't').field('description', 'd').attach('photos', tilted, { filename: 'a.jpg', contentType: 'image/jpeg' }).expect(201);
    const stored = await Photo.findOne();
    expect([stored.width, stored.height]).toEqual([200, 400]);
    const meta = await sharp(stored.data).metadata();
    expect(meta.exif).toBeUndefined();        // no GPS / camera data survives
    expect(meta.orientation).toBeUndefined();
  });

  test('the file contents are checked, not just the claimed type', async () => {
    const res = await api().post('/api/issues').set(w.as.staff1).field('title', 't').field('description', 'd')
      .attach('photos', Buffer.from('<html>definitely not an image</html>'), { filename: 'evil.png', contentType: 'image/png' });
    expect(res.status).toBe(400);
    expect(res.body.error.message).toMatch(/not a valid image/);
    expect(await Photo.countDocuments()).toBe(0);
    expect(await Issue.countDocuments()).toBe(0);
  });

  test('all-or-nothing: one bad file among good ones saves nothing', async () => {
    const good = await noisyJpeg(200, 200);
    const res = await api().post('/api/issues').set(w.as.staff1).field('title', 't').field('description', 'd')
      .attach('photos', good, { filename: 'a.jpg', contentType: 'image/jpeg' })
      .attach('photos', Buffer.from('garbage'), { filename: 'b.jpg', contentType: 'image/jpeg' });
    expect(res.status).toBe(400);
    expect(await Photo.countDocuments()).toBe(0);
  });

  test('no orphan photos when the issue itself is rejected', async () => {
    const good = await noisyJpeg(200, 200);
    const res = await api().post('/api/issues').set(w.as.staff1).field('title', 'no description here')
      .attach('photos', good, { filename: 'a.jpg', contentType: 'image/jpeg' });
    expect(res.status).toBe(400);
    expect(await Photo.countDocuments()).toBe(0);
  });

  test('limits: at most 5 files, and a clear error for oversized uploads', async () => {
    const tiny = await noisyJpeg(50, 50);
    let req = api().post('/api/issues').set(w.as.staff1).field('title', 't').field('description', 'd');
    for (let i = 0; i < 6; i += 1) req = req.attach('photos', tiny, { filename: `p${i}.jpg`, contentType: 'image/jpeg' });
    expect((await req).status).toBe(400);

    const huge = Buffer.alloc(9 * 1024 * 1024, 1);
    const big = await api().post('/api/issues').set(w.as.staff1).field('title', 't').field('description', 'd').attach('photos', huge, { filename: 'big.jpg', contentType: 'image/jpeg' });
    expect(big.status).toBe(400);
    expect(await Photo.countDocuments()).toBe(0);
  });

  test('unknown or malformed photo keys give 404 and the photo document never leaks via other endpoints', async () => {
    expect((await api().get('/api/photos/short')).status).toBe(404);
    expect((await api().get('/api/photos/' + 'A'.repeat(22))).status).toBe(404);
    expect((await api().get('/api/photos/%24ne')).status).toBe(404);

    const good = await noisyJpeg(100, 100);
    const created = await api().post('/api/issues').set(w.as.staff1).field('title', 't').field('description', 'd').attach('photos', good, { filename: 'a.jpg', contentType: 'image/jpeg' });
    const list = await api().get('/api/issues').set(w.as.staff1);
    expect(JSON.stringify(list.body)).not.toContain('"data":{"type":"Buffer"'); // only the URL is exposed in issue JSON
    expect(created.body.data.photos).toHaveLength(1);
  });
});

describe('anonymous and QR reports store photos the same way', () => {
  test('anonymous report', async () => {
    const good = await noisyJpeg(800, 600);
    const res = await api().post('/api/issues/anonymous').field('school', String(w.school1._id)).field('title', 'Hazard').field('description', 'Exposed wires')
      .attach('photos', good, { filename: 'a.jpg', contentType: 'image/jpeg' });
    expect(res.status).toBe(201);
    expect(await Photo.countDocuments()).toBe(1);
    expect((await Issue.findById(res.body.data.id)).photos[0]).toMatch(/^\/api\/photos\//);
  });

  test('QR report works end to end, and a bad image leaves nothing behind', async () => {
    const room = (await api().post('/api/assets').set(w.as.staff1).send({ name: '503', type: 'classroom' })).body.data;
    const token = (await Asset.findById(room._id)).qrToken;
    const good = await noisyJpeg(640, 480);
    const ok = await api().post(`/api/public/qr/${token}/issues`).field('description', 'Window glass cracked').attach('photos', good, { filename: 'a.jpg', contentType: 'image/jpeg' });
    expect(ok.status).toBe(201);
    const url = (await Issue.findById(ok.body.data.id)).photos[0];
    expect((await api().get(url)).status).toBe(200);

    const bad = await api().post(`/api/public/qr/${token}/issues`).field('description', 'x').attach('photos', Buffer.from('nope'), { filename: 'a.png', contentType: 'image/png' });
    expect(bad.status).toBe(400);
    expect(await Photo.countDocuments()).toBe(1);
    expect(await Issue.countDocuments()).toBe(1);
  });
});

describe('health', () => {
  test('reports the database connection state', async () => {
    const res = await api().get('/api/health');
    expect(res.body.data).toMatchObject({ status: 'ok', db: 'connected' });
  });
});

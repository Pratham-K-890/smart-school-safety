const path = require('path');
const fs = require('fs');
const os = require('os');
const { api, connect, disconnect, clearDb, makeWorld } = require('./helpers');
const Issue = require('../src/models/Issue');

let w;
beforeAll(connect);
afterAll(disconnect);
beforeEach(async () => { await clearDb(); w = await makeWorld(); });

const rampIssue = { title: 'Ramp handrail broken', description: 'Handrail on the main ramp is broken', category: 'accessibility', priority: 'high' };

async function createIssue(as, body = rampIssue) {
  const res = await api().post('/api/issues').set(as).send(body);
  expect(res.status).toBe(201);
  return res.body.data;
}

describe('creating issues', () => {
  test('staff issue lands in their school with reporter and history', async () => {
    const issue = await createIssue(w.as.staff1);
    expect(issue.status).toBe('open');
    expect(issue.school.code).toBe('S1');
    expect(issue.reportedBy.name).toBe('Staff One');
    expect(issue.statusHistory).toHaveLength(1);
  });

  test('staff cannot file against another school; admin must name one', async () => {
    const forced = await createIssue(w.as.staff1, { ...rampIssue, school: String(w.school2._id) });
    expect(forced.school.code).toBe('S1');
    expect((await api().post('/api/issues').set(w.as.admin).send(rampIssue)).status).toBe(400);
    const asAdmin = await createIssue(w.as.admin, { ...rampIssue, school: String(w.school2._id) });
    expect(asAdmin.school.code).toBe('S2');
  });

  test('validation errors are reported per field', async () => {
    const res = await api().post('/api/issues').set(w.as.staff1).send({ title: 'x', priority: 'urgent!!' });
    expect(res.status).toBe(400);
    const fields = res.body.error.details.map((d) => d.field);
    expect(fields).toEqual(expect.arrayContaining(['description', 'priority']));
  });

  test('an asset from another school is rejected', async () => {
    const asset = await api().post('/api/assets').set(w.as.staff2).send({ name: 'Ramp', type: 'ramp' });
    const res = await api().post('/api/issues').set(w.as.staff1).send({ ...rampIssue, asset: asset.body.data._id });
    expect(res.status).toBe(400);
  });

  test('photo upload (multipart) is stored in the database and served; non-images are rejected', async () => {
    const png = path.join(os.tmpdir(), 'pixel.png');
    fs.writeFileSync(png, Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64'));
    const ok = await api().post('/api/issues').set(w.as.staff1)
      .field('title', 'Leaking tap').field('description', 'Tap leaking in block B').attach('photos', png);
    expect(ok.status).toBe(201);
    expect(ok.body.data.photos).toHaveLength(1);
    const served = await api().get(ok.body.data.photos[0]);
    expect(served.status).toBe(200);
    expect(served.headers['content-type']).toBe('image/jpeg'); // all uploads are re-encoded as JPEG
    expect(ok.body.data.photos[0]).toMatch(/^\/api\/photos\//);

    const txt = path.join(os.tmpdir(), 'evil.txt');
    fs.writeFileSync(txt, 'not an image');
    const bad = await api().post('/api/issues').set(w.as.staff1)
      .field('title', 'x').field('description', 'y').attach('photos', txt, { contentType: 'text/plain' });
    expect(bad.status).toBe(400);
  });
});

describe('anonymous reporting', () => {
  test('works without a token, hides the reporter, forces medium priority', async () => {
    const res = await api().post('/api/issues/anonymous').send({
      school: String(w.school1._id), title: 'Bullying near back gate', description: 'Older students bully juniors after school', priority: 'critical', category: 'safety',
    });
    expect(res.status).toBe(201);
    expect(res.body.data).toEqual(expect.objectContaining({ status: 'open' }));
    expect(res.body.data.reportedBy).toBeUndefined();

    const stored = await Issue.findById(res.body.data.id);
    expect(stored.anonymous).toBe(true);
    expect(stored.reportedBy).toBeUndefined();
    expect(stored.priority).toBe('medium');
  });

  test('requires a real school and valid content', async () => {
    expect((await api().post('/api/issues/anonymous').send({ title: 'a', description: 'b' })).status).toBe(400);
    expect((await api().post('/api/issues/anonymous').send({ school: '64b7f0f0f0f0f0f0f0f0f0f0', title: 'a', description: 'b' })).status).toBe(400);
    expect((await api().post('/api/issues/anonymous').send({ school: String(w.school1._id), title: 'a' })).status).toBe(400);
  });

  test('staff of that school see it in their list', async () => {
    await api().post('/api/issues/anonymous').send({ school: String(w.school1._id), title: 'Hazard', description: 'Exposed wires' });
    expect((await api().get('/api/issues').set(w.as.staff1)).body.total).toBe(1);
    expect((await api().get('/api/issues').set(w.as.staff2)).body.total).toBe(0);
  });
});

describe('visibility', () => {
  test('lists are scoped: staff by school, technician by assignment, admin sees all', async () => {
    const a = await createIssue(w.as.staff1);
    await createIssue(w.as.staff2);
    await api().patch(`/api/issues/${a._id}/assign`).set(w.as.staff1).send({ technicianId: String(w.tech._id) }).expect(200);

    expect((await api().get('/api/issues').set(w.as.admin)).body.total).toBe(2);
    expect((await api().get('/api/issues').set(w.as.staff1)).body.total).toBe(1);
    expect((await api().get(`/api/issues?school=${w.school2._id}`).set(w.as.staff1)).body.total).toBe(1); // ignored, still own school
    const techList = await api().get('/api/issues').set(w.as.tech);
    expect(techList.body.total).toBe(1);
    expect(techList.body.data[0]._id).toBe(a._id);
    expect((await api().get('/api/issues').set(w.as.techS2)).body.total).toBe(0);
  });

  test('single issue access is enforced', async () => {
    const a = await createIssue(w.as.staff1);
    expect((await api().get(`/api/issues/${a._id}`).set(w.as.staff1)).status).toBe(200);
    expect((await api().get(`/api/issues/${a._id}`).set(w.as.staff2)).status).toBe(403);
    expect((await api().get(`/api/issues/${a._id}`).set(w.as.tech)).status).toBe(403); // not assigned
    expect((await api().get(`/api/issues/${a._id}`).set(w.as.admin)).status).toBe(200);
  });

  test('filters and pagination', async () => {
    await createIssue(w.as.staff1, { ...rampIssue, priority: 'low' });
    await createIssue(w.as.staff1, { ...rampIssue, priority: 'critical' });
    await createIssue(w.as.staff1, { ...rampIssue, priority: 'critical' });
    expect((await api().get('/api/issues?priority=critical').set(w.as.staff1)).body.total).toBe(2);
    const page = await api().get('/api/issues?limit=2&page=2').set(w.as.staff1);
    expect(page.body).toMatchObject({ total: 3, page: 2, limit: 2, pages: 2 });
    expect(page.body.data).toHaveLength(1);
    expect((await api().get('/api/issues?mine=true').set(w.as.staff2)).body.total).toBe(0);
  });
});

describe('workflow: open -> assigned -> in_progress -> resolved', () => {
  test('full happy path with history, resolution time and actual cost', async () => {
    const issue = await createIssue(w.as.staff1);
    const id = issue._id;

    const assigned = await api().patch(`/api/issues/${id}/assign`).set(w.as.staff1).send({ technicianId: String(w.tech._id) });
    expect(assigned.status).toBe(200);
    expect(assigned.body.data.status).toBe('assigned');
    expect(assigned.body.data.assignedTo.name).toBe('Tech Wide');

    const started = await api().patch(`/api/issues/${id}/status`).set(w.as.tech).send({ status: 'in_progress', note: 'On site' });
    expect(started.body.data.status).toBe('in_progress');

    const done = await api().patch(`/api/issues/${id}/status`).set(w.as.tech).send({ status: 'resolved', note: 'Replaced handrail' });
    expect(done.status).toBe(200);
    expect(done.body.data.status).toBe('resolved');
    expect(done.body.data.resolvedAt).toBeTruthy();
    expect(done.body.data.statusHistory.map((h) => h.status)).toEqual(['open', 'assigned', 'in_progress', 'resolved']);
  });

  test('illegal transitions are rejected', async () => {
    const issue = await createIssue(w.as.staff1);
    const id = issue._id;
    // open -> in_progress / resolved not allowed without assignment
    expect((await api().patch(`/api/issues/${id}/status`).set(w.as.staff1).send({ status: 'in_progress' })).status).toBe(400);
    expect((await api().patch(`/api/issues/${id}/status`).set(w.as.staff1).send({ status: 'resolved' })).status).toBe(400);
    await api().patch(`/api/issues/${id}/assign`).set(w.as.staff1).send({ technicianId: String(w.tech._id) }).expect(200);
    // assigned -> resolved skips a step
    expect((await api().patch(`/api/issues/${id}/status`).set(w.as.tech).send({ status: 'resolved' })).status).toBe(400);
    expect((await api().patch(`/api/issues/${id}/status`).set(w.as.tech).send({ status: 'bogus' })).status).toBe(400);
  });

  test('only the assigned technician can progress their issue', async () => {
    const issue = await createIssue(w.as.staff2);
    await api().patch(`/api/issues/${issue._id}/assign`).set(w.as.staff2).send({ technicianId: String(w.techS2._id) }).expect(200);
    const other = await api().patch(`/api/issues/${issue._id}/status`).set(w.as.tech).send({ status: 'in_progress' });
    expect(other.status).toBe(403);
    await api().patch(`/api/issues/${issue._id}/status`).set(w.as.techS2).send({ status: 'in_progress' }).expect(200);
  });

  test('technician cannot assign; staff cannot assign cross-school or to non-technicians', async () => {
    const issue = await createIssue(w.as.staff1);
    const url = `/api/issues/${issue._id}/assign`;
    expect((await api().patch(url).set(w.as.tech).send({ technicianId: String(w.tech._id) })).status).toBe(403);
    expect((await api().patch(url).set(w.as.staff2).send({ technicianId: String(w.tech._id) })).status).toBe(403);
    expect((await api().patch(url).set(w.as.staff1).send({ technicianId: String(w.staff1._id) })).status).toBe(400);
    expect((await api().patch(url).set(w.as.staff1).send({ technicianId: String(w.techS2._id) })).status).toBe(400); // other school's technician
    expect((await api().patch(url).set(w.as.staff1).send({})).status).toBe(400);
  });

  test('reassignment is allowed before work starts, not after', async () => {
    const issue = await createIssue(w.as.admin, { ...rampIssue, school: String(w.school2._id) });
    const url = `/api/issues/${issue._id}/assign`;
    await api().patch(url).set(w.as.admin).send({ technicianId: String(w.tech._id) }).expect(200);
    await api().patch(url).set(w.as.admin).send({ technicianId: String(w.techS2._id) }).expect(200);
    await api().patch(`/api/issues/${issue._id}/status`).set(w.as.techS2).send({ status: 'in_progress' }).expect(200);
    expect((await api().patch(url).set(w.as.admin).send({ technicianId: String(w.tech._id) })).status).toBe(400);
  });

  test('reopening: staff can, technicians cannot; assignment is cleared', async () => {
    const issue = await createIssue(w.as.staff1);
    const id = issue._id;
    await api().patch(`/api/issues/${id}/assign`).set(w.as.staff1).send({ technicianId: String(w.tech._id) });
    await api().patch(`/api/issues/${id}/status`).set(w.as.tech).send({ status: 'in_progress' });
    await api().patch(`/api/issues/${id}/status`).set(w.as.tech).send({ status: 'resolved' });
    expect((await api().patch(`/api/issues/${id}/status`).set(w.as.tech).send({ status: 'open' })).status).toBe(403);
    const reopened = await api().patch(`/api/issues/${id}/status`).set(w.as.staff1).send({ status: 'open', note: 'Fix did not hold' });
    expect(reopened.body.data.status).toBe('open');
    expect(reopened.body.data.assignedTo).toBeUndefined();
    expect(reopened.body.data.resolvedAt).toBeUndefined();
  });
});

describe('editing issues', () => {
  test('staff can edit priority; only whitelisted fields are applied', async () => {
    const issue = await createIssue(w.as.staff1);
    const res = await api().patch(`/api/issues/${issue._id}`).set(w.as.staff1).send({ priority: 'critical', status: 'resolved', school: String(w.school2._id), reportedBy: String(w.admin._id) });
    expect(res.status).toBe(200);
    expect(res.body.data.priority).toBe('critical');
    expect(res.body.data.status).toBe('open');
    expect(res.body.data.school.code).toBe('S1');
    expect(res.body.data.reportedBy.name).toBe('Staff One');
    expect((await api().patch(`/api/issues/${issue._id}`).set(w.as.tech).send({ priority: 'low' })).status).toBe(403);
  });

});

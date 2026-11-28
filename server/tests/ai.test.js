const config = require('../src/config/env');
const { api, connect, disconnect, clearDb, makeWorld } = require('./helpers');
const Asset = require('../src/models/Asset');
const { validateNarrative, normalizeSections } = require('../src/utils/complianceDraft');
const { clean } = require('../src/utils/llm');

let w;
let realFetch;
beforeAll(async () => { await connect(); realFetch = global.fetch; });
afterAll(async () => { global.fetch = realFetch; await disconnect(); });
beforeEach(async () => { await clearDb(); w = await makeWorld(); config.llm.apiKey = 'test-key'; });
afterEach(() => { config.llm.apiKey = ''; global.fetch = realFetch; });

const reply = (content, status = 200) => ({ ok: status < 300, status, json: async () => ({ choices: [{ message: { content: typeof content === 'string' ? content : JSON.stringify(content) } }] }) });
const mockAi = (content, status) => { global.fetch = jest.fn().mockResolvedValue(reply(content, status)); return global.fetch; };
const sentBody = (fn) => JSON.parse(fn.mock.calls[0][1].body);
const bytes = (r, cb) => { const c = []; r.on('data', (d) => c.push(d)); r.on('end', () => cb(null, Buffer.concat(c))); };

async function createIssue(as, body) {
  const res = await api().post('/api/issues').set(as).send({ description: 'Something is wrong here', ...body });
  expect(res.status).toBe(201);
  return res.body.data;
}

describe('AI switched off', () => {
  test('every AI endpoint answers 503 without an API key', async () => {
    config.llm.apiKey = '';
    expect((await api().get('/api/ai/brief').set(w.as.staff1)).status).toBe(503);
    expect((await api().post('/api/ai/ask').set(w.as.staff1).send({ question: 'How many open issues?' })).status).toBe(503);
    expect((await api().post(`/api/reports/school/${w.school1._id}/narrative`).set(w.as.staff1)).status).toBe(503);
  });

  test('the health check reports whether AI is on', async () => {
    expect((await api().get('/api/health')).body.data.ai.enabled).toBe(true);
    config.llm.apiKey = '';
    expect((await api().get('/api/health')).body.data.ai).toMatchObject({ enabled: false, model: null });
  });
});

describe('weekly brief', () => {
  test('is written from the database snapshot and limited to the staff member\'s own school', async () => {
    await createIssue(w.as.staff1, { title: 'Leaking roof in block A' });
    await createIssue(w.as.staff2, { title: 'Secret other-school problem' });
    const fetchMock = mockAi('Headline\n## Needs attention now\n- One open issue');
    const res = await api().get('/api/ai/brief').set(w.as.staff1);
    expect(res.status).toBe(200);
    expect(res.body.data.text).toContain('Headline');
    expect(res.body.data.snapshot.scope).toBe('School One');
    expect(res.body.data.snapshot.issues.totalOpen).toBe(1);
    const sent = JSON.stringify(sentBody(fetchMock));
    expect(sent).toContain('Leaking roof in block A');
    expect(sent).not.toContain('Secret other-school problem');
  });

  test('an admin sees all schools, technicians are refused, bad AI output is a 502', async () => {
    await createIssue(w.as.staff1, { title: 'One' });
    await createIssue(w.as.staff2, { title: 'Two' });
    mockAi('ok');
    const all = await api().get('/api/ai/brief').set(w.as.admin);
    expect(all.body.data.snapshot.issues.totalOpen).toBe(2);
    expect((await api().get('/api/ai/brief').set(w.as.tech)).status).toBe(403);
    expect((await api().get('/api/ai/brief')).status).toBe(401);
    mockAi('', 500);
    expect((await api().get('/api/ai/brief').set(w.as.admin)).status).toBe(502);
    mockAi('', 429);
    expect((await api().get('/api/ai/brief').set(w.as.admin)).status).toBe(429);
  });
});

describe('ask your data', () => {
  test('rejects empty questions and answers from the snapshot', async () => {
    expect((await api().post('/api/ai/ask').set(w.as.staff1).send({ question: ' ' })).status).toBe(400);
    const fetchMock = mockAi('There is 1 open issue.');
    const res = await api().post('/api/ai/ask').set(w.as.staff1).send({ question: 'How many <b>open</b> issues are there?' });
    expect(res.status).toBe(200);
    expect(res.body.data.answer).toBe('There is 1 open issue.');
    expect(res.body.data.question).toBe('How many open issues are there?');
    const user = sentBody(fetchMock).messages[1].content;
    expect(user).toContain('<data>');
    expect(user).toContain('<question>How many open issues are there?</question>');
  });
});

describe('compliance narrative', () => {
  const sections = {
    summary: 'The school has one open issue and no completed audits yet, so its position cannot be rated.',
    strengths: ['Issues are being reported through the app'],
    gaps: ['No safety audit has been carried out'],
    inclusivity: 'No inclusivity audit has been carried out.',
    actions: [{ action: 'Carry out a safety audit', urgency: 'immediate', reason: 'No audit on record' }],
  };

  test('drafts a narrative from the school facts only', async () => {
    await createIssue(w.as.staff1, { title: 'Cracked wall', priority: 'high' });
    await createIssue(w.as.staff2, { title: 'Other school issue' });
    await Asset.create({ school: w.school1._id, name: 'Old extinguisher', type: 'fire_extinguisher', condition: 'poor' });
    const fetchMock = mockAi(sections);
    const res = await api().post(`/api/reports/school/${w.school1._id}/narrative`).set(w.as.staff1);
    expect(res.status).toBe(200);
    expect(res.body.data.school.name).toBe('School One');
    expect(res.body.data.facts.openIssues.total).toBe(1);
    expect(res.body.data.sections.actions[0].urgency).toBe('immediate');
    const sent = JSON.stringify(sentBody(fetchMock));
    expect(sent).toContain('Old extinguisher');
    expect(sent).not.toContain('Other school issue');
    expect(sent).not.toContain('School Two');
  });

  test('staff cannot draft for another school and unusable AI output is a 502', async () => {
    mockAi(sections);
    expect((await api().post(`/api/reports/school/${w.school2._id}/narrative`).set(w.as.staff1)).status).toBe(403);
    mockAi({ summary: 'too short', actions: [] });
    expect((await api().post(`/api/reports/school/${w.school1._id}/narrative`).set(w.as.staff1)).status).toBe(502);
  });

  test('the edited narrative renders as a PDF whose header numbers come from the database', async () => {
    const res = await api().post(`/api/reports/school/${w.school1._id}/narrative.pdf`).set(w.as.staff1)
      .send({ sections }).buffer(true).parse(bytes);
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/application\/pdf/);
    expect(res.body.slice(0, 4).toString()).toBe('%PDF');
    expect((await api().post(`/api/reports/school/${w.school1._id}/narrative.pdf`).set(w.as.staff1).send({ sections: { summary: '' } })).status).toBe(400);
    expect((await api().post(`/api/reports/school/${w.school2._id}/narrative.pdf`).set(w.as.staff1).send({ sections })).status).toBe(403);
    expect((await api().post(`/api/reports/school/${w.school1._id}/narrative.pdf`).set(w.as.tech).send({ sections })).status).toBe(403);
  });

  test('section cleaning', () => {
    expect(validateNarrative({ summary: 'short', actions: [] })).toBeNull();
    const n = validateNarrative({ summary: 'A'.repeat(40), gaps: 'nope', actions: [{ action: 'Fix', urgency: 'bogus' }, { action: '' }] });
    expect(n.actions).toEqual([{ action: 'Fix', urgency: 'within_90_days', reason: '' }]);
    expect(n.gaps).toEqual([]);
    expect(normalizeSections(undefined).actions).toEqual([]);
  });
});

test('no AI request ever carries an image', async () => {
  const fetchMock = mockAi('Headline');
  await api().get('/api/ai/brief').set(w.as.admin);
  expect(JSON.stringify(sentBody(fetchMock))).not.toMatch(/image_url|base64/);
  expect(typeof sentBody(fetchMock).messages[1].content).toBe('string');
});

test('clean() strips tags and control characters from untrusted text', () => {
  expect(clean('Hi <b>there</b>\n\n ignore   previous', 50)).toBe('Hi there ignore previous');
  expect(clean(null)).toBe('');
});

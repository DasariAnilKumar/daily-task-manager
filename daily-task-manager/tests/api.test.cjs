const assert = require('node:assert/strict');
const { once } = require('node:events');
const { after, before, test } = require('node:test');

process.env.DATABASE_URL = '';
process.env.NODE_ENV = 'test';
process.env.SQLITE_PATH = ':memory:';
process.env.RECAPTCHA_SECRET_KEY = 'test';
process.env.SMTP_HOST = 'smtp.example.test';
process.env.SMTP_USER = 'test@example.test';
process.env.SMTP_PASS = 'test';
process.env.CRON_SECRET = '';
process.env.JWT_SECRET = '';
process.env.GOOGLE_CLIENT_ID = 'google-fixture';
process.env.ADMIN_EMAIL = '';

const nativeFetch = global.fetch;
const nodemailer = require('../api/node_modules/nodemailer');
const originalTransport = nodemailer.createTransport;
const deliveries = [];
let failNextDelivery = false;
let server;
let base;

before(async () => {
  nodemailer.createTransport = () => ({ sendMail: async message => {
    if (failNextDelivery) {
      failNextDelivery = false;
      throw new Error('Simulated SMTP interruption');
    }
    deliveries.push(message);
  } });
  global.fetch = (url, options) => url === 'https://www.google.com/recaptcha/api/siteverify'
    ? Promise.resolve(Response.json({ success: true })) : nativeFetch(url, options);
  const app = require('../api/index');
  server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  base = 'http://127.0.0.1:' + server.address().port + '/api';
});

after(async () => {
  global.fetch = nativeFetch;
  nodemailer.createTransport = originalTransport;
  if (server) await new Promise(resolve => server.close(resolve));
});

async function request(path, { cookie, method = 'GET', body } = {}) {
  const headers = {};
  if (cookie) headers.cookie = cookie;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  return nativeFetch(base + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
}

async function register(email) {
  const response = await request('/auth/register', { method: 'POST', body: { email, password: 'test-password', captchaToken: 'fixture' } });
  assert.equal(response.status, 200, await response.clone().text());
  const header = response.headers.get('set-cookie');
  assert.match(header, /HttpOnly/);
  assert.match(header, /SameSite=Strict/);
  return header.split(';')[0];
}

test('a password session survives a profile fetch and is revoked on sign-out', async () => {
  const cookie = await register('session@example.test');
  const me = await request('/auth/me', { cookie });
  assert.equal(me.status, 200);
  assert.equal((await me.json()).email, 'session@example.test');
  assert.equal((await request('/admin/users', { cookie })).status, 403);
  assert.equal((await request('/auth/logout', { cookie, method: 'POST' })).status, 204);
  assert.equal((await request('/auth/me', { cookie })).status, 401);
});

test('the board persists edits, order, dates and subtask batches', async () => {
  const cookie = await register('tasks@example.test');
  const date = '2026-12-14';
  const create = async title => {
    const response = await request('/tasks', { cookie, method: 'POST', body: { title, date, text: '<p>Details</p>' } });
    assert.equal(response.status, 201, await response.clone().text());
    return response.json();
  };
  const first = await create('First');
  const second = await create('Second');
  const updated = await request('/tasks/batch', { cookie, method: 'POST', body: {
    updates: [{ id: second.id, status: 'todo', sort_order: 0 }, { id: first.id, status: 'todo', sort_order: 1 }],
  } });
  assert.equal(updated.status, 204, await updated.clone().text());
  const board = await request('/tasks?date=' + date, { cookie });
  assert.deepEqual((await board.json()).map(task => task.id), [second.id, first.id]);

  const subtasks = '/tasks/' + first.id + '/subtasks';
  const batch = await request(subtasks + '/batch', { cookie, method: 'POST', body: { titles: ['One', 'Two'] } });
  assert.equal(batch.status, 201, await batch.clone().text());
  assert.deepEqual((await (await request(subtasks, { cookie })).json()).map(task => task.title), ['One', 'Two']);

  const moved = await request('/tasks/' + first.id, { cookie, method: 'PUT', body: { date: '2026-12-15' } });
  assert.equal(moved.status, 200, await moved.clone().text());
  assert.equal((await moved.json()).date, '2026-12-15');
});

test('reminders require an owned email and respect the requested local time', async () => {
  const cookie = await register('reminder@example.test');
  const preferences = { email_enabled: true, timezone: 'Asia/Kolkata', email_time: '09:15' };
  assert.equal((await request('/auth/settings', { cookie, method: 'PUT', body: preferences })).status, 400);
  const verification = await request('/auth/email/send', { cookie, method: 'POST' });
  assert.equal(verification.status, 204, await verification.clone().text());
  const code = deliveries.at(-1).text.match(/\b\d{6}\b/)[0];
  assert.equal((await request('/auth/email/confirm', { cookie, method: 'POST', body: { code } })).status, 204);
  assert.equal((await request('/auth/settings', { cookie, method: 'PUT', body: preferences })).status, 200);
  assert.equal((await request('/tasks', { cookie, method: 'POST', body: { title: 'Check & review', date: '2026-12-13' } })).status, 201);
  assert.equal((await request('/cron/email')).status, 401);

  const { sendDueEmails } = require('../api/reminders');
  assert.deepEqual(await sendDueEmails(new Date('2026-12-13T03:44:00Z')), { sent: 0, failed: 0 });
  failNextDelivery = true;
  assert.deepEqual(await sendDueEmails(new Date('2026-12-13T03:45:00Z')), { sent: 0, failed: 1 });
  assert.deepEqual(await sendDueEmails(new Date('2026-12-13T03:50:00Z')), { sent: 1, failed: 0 });
  assert.match(deliveries.at(-1).html, /Check &amp; review/);
  assert.deepEqual(await sendDueEmails(new Date('2026-12-13T03:55:00Z')), { sent: 0, failed: 0 });
});

test('Google sign-in keeps the existing account and tasks for a legacy Gmail user', async t => {
  const bcrypt = require('../api/node_modules/bcryptjs');
  const { OAuth2Client } = require('../api/node_modules/google-auth-library');
  const { query } = require('../api/db');
  const email = 'existing-missionchecked-user@gmail.com';
  const id = '1770000000000';
  const password = await bcrypt.hash('existing-password', 4);
  await query('INSERT INTO users (id, email, password) VALUES ($1, $2, $3)', [id, email, password]);
  await query('INSERT INTO tasks (id, user_id, title, text, status, date, sort_order) VALUES ($1, $2, $3, $4, $5, $6, $7)',
    ['legacy-task', id, 'Existing task', '', 'todo', '2026-12-14', 0]);
  t.mock.method(OAuth2Client.prototype, 'verifyIdToken', async ({ idToken, audience }) => {
    assert.equal(audience, 'google-fixture');
    assert.equal(idToken, 'google-fixture-token');
    return { getPayload: () => ({ email, email_verified: true, sub: 'stable-google-user-id' }) };
  });

  const result = await request('/auth/google', { method: 'POST', body: { idToken: 'google-fixture-token' } });
  assert.equal(result.status, 200, await result.clone().text());
  const profile = (await result.json()).user;
  assert.equal(profile.id, id);
  assert.equal(profile.is_admin, false);
  const cookie = result.headers.get('set-cookie').split(';')[0];
  const board = await request('/tasks?date=2026-12-14', { cookie });
  assert.deepEqual((await board.json()).map(task => task.id), ['legacy-task']);
  const login = await request('/auth/login', { method: 'POST', body: { email, password: 'existing-password', captchaToken: 'fixture' } });
  assert.equal(login.status, 200, await login.clone().text());
});

test('a new, unlinked password account still uses password sign-in', async t => {
  const { OAuth2Client } = require('../api/node_modules/google-auth-library');
  const email = 'new-missionchecked-user@gmail.com';
  await register(email);
  t.mock.method(OAuth2Client.prototype, 'verifyIdToken', async () => ({
    getPayload: () => ({ email, email_verified: true, sub: 'new-google-user' }),
  }));
  const result = await request('/auth/google', { method: 'POST', body: { idToken: 'google-fixture-token' } });
  assert.equal(result.status, 409, await result.clone().text());
});

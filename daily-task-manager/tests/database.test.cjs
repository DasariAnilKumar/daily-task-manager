const assert = require('node:assert/strict');
const { test } = require('node:test');

process.env.DATABASE_URL = 'postgres://fixture:fixture@127.0.0.1:1/fixture';

test('PostgreSQL startup retries a failed connection without rerunning DDL on an existing schema', async t => {
  const { Pool } = require('../api/node_modules/pg');
  const fixture = {
    users: 'id email password email_enabled email_time timezone',
    tasks: 'id user_id title text status date sort_order ideas effort_size effort_time effort_reasoning priority',
    visit_logs: 'id user_id path user_agent timestamp',
    subtasks: 'id task_id title completed',
    tracker_items: 'id user_id title type status priority description links created_at updated_at',
    sessions: 'token_hash user_id expires_at is_admin',
    rate_limits: 'bucket count expires_at',
    email_deliveries: 'user_id local_date lease_until complete',
    verified_emails: 'user_id',
    email_challenges: 'user_id code_hash expires_at',
    google_identities: 'user_id subject',
  };
  let schemaChecks = 0;
  t.mock.method(Pool.prototype, 'query', async sql => {
    if (sql === 'SELECT 1') return { rows: [{ ok: 1 }] };
    assert.match(sql, /pg_catalog\.pg_attribute/);
    if (++schemaChecks === 1) throw new Error('Simulated connection interruption');
    return { rows: Object.entries(fixture).flatMap(([relation, columns]) => columns.split(' ').map(attname => ({ relation, attname }))) };
  });
  const migration = t.mock.method(Pool.prototype, 'connect', () => assert.fail('The current schema should not require migrations'));
  const app = require('../api/index');
  const { query } = require('../api/db');
  assert.equal(schemaChecks, 0, 'Loading the login API should not connect to PostgreSQL');

  const config = app.router.stack.find(layer => layer.route?.path === '/api/auth/config');
  let response;
  config.route.stack[0].handle({}, { json: value => { response = value; } });
  assert.ok(Object.hasOwn(response, 'googleClientId'));
  assert.equal(schemaChecks, 0, 'Public auth config needs no connection');

  await assert.rejects(query('SELECT 1'), { code: 'DATABASE_NOT_READY' });
  const results = await Promise.all([query('SELECT 1'), query('SELECT 1')]);
  assert.ok(results.every(result => result.rows[0].ok === 1));
  assert.equal(schemaChecks, 2, 'Concurrent requests should share the failed startup retry');
  const readiness = app.router.stack.find(layer => layer.route?.path === '/api/health/ready');
  await readiness.route.stack[0].handle({}, { json: value => { response = value; } });
  assert.deepEqual(response, { ready: true });
  assert.equal(migration.mock.callCount(), 0);
});

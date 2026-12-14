require('dotenv').config({ path: require('path').resolve(__dirname, '../.env') });
const path = require('path');

let queryFn;
let initializeSchema;
let schemaPromise;

if (process.env.DATABASE_URL) {
  console.log('DATABASE_URL is set. Using PostgreSQL...');
  const { Pool } = require('pg');
  const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    connectionTimeoutMillis: 5000,
  });

  pool.on('error', (err) => {
    console.error('Unexpected error on idle pg client', err);
  });

  queryFn = (text, params) => pool.query(text, params);

  async function migrate(client) {
    await client.query(`
      CREATE TABLE IF NOT EXISTS users (
        id VARCHAR(255) PRIMARY KEY,
        email VARCHAR(255) UNIQUE NOT NULL,
        password VARCHAR(255) NOT NULL,
        email_enabled BOOLEAN NOT NULL DEFAULT FALSE,
        email_time VARCHAR(255) NOT NULL DEFAULT '09:00',
        timezone VARCHAR(255) NOT NULL DEFAULT 'Asia/Kolkata'
      );
    `);
    await client.query(`
      CREATE TABLE IF NOT EXISTS tasks (
        id VARCHAR(255) PRIMARY KEY,
        user_id VARCHAR(255) NOT NULL DEFAULT 'default_user',
        title TEXT NOT NULL,
        text TEXT NOT NULL,
        status VARCHAR(50) NOT NULL,
        date VARCHAR(50) NOT NULL,
        sort_order INTEGER NOT NULL
      );
    `);
    await client.query(`
      CREATE TABLE IF NOT EXISTS visit_logs (
        id VARCHAR(255) PRIMARY KEY,
        user_id VARCHAR(255),
        path VARCHAR(255) NOT NULL,
        user_agent TEXT,
        timestamp VARCHAR(255) NOT NULL
      );
    `);
    await client.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS email_time VARCHAR(255) NOT NULL DEFAULT '09:00';`);
    await client.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS timezone VARCHAR(255) NOT NULL DEFAULT 'Asia/Kolkata';`);
    await client.query(`ALTER TABLE tasks ADD COLUMN IF NOT EXISTS ideas TEXT;`);
    await client.query(`ALTER TABLE tasks ADD COLUMN IF NOT EXISTS effort_size VARCHAR(50);`);
    await client.query(`ALTER TABLE tasks ADD COLUMN IF NOT EXISTS effort_time VARCHAR(100);`);
    await client.query(`ALTER TABLE tasks ADD COLUMN IF NOT EXISTS effort_reasoning TEXT;`);
    await client.query(`ALTER TABLE tasks ADD COLUMN IF NOT EXISTS priority VARCHAR(50);`);
    await client.query(`
      CREATE TABLE IF NOT EXISTS subtasks (
        id VARCHAR(255) PRIMARY KEY,
        task_id VARCHAR(255) NOT NULL,
        title TEXT NOT NULL,
        completed BOOLEAN NOT NULL DEFAULT FALSE,
        FOREIGN KEY (task_id) REFERENCES tasks (id) ON DELETE CASCADE
      );
    `);
    await client.query(`
      CREATE TABLE IF NOT EXISTS tracker_items (
        id VARCHAR(255) PRIMARY KEY,
        user_id VARCHAR(255) NOT NULL,
        title TEXT NOT NULL,
        type VARCHAR(50) NOT NULL DEFAULT 'Task',
        status VARCHAR(50) NOT NULL DEFAULT 'To Do',
        priority VARCHAR(50) NOT NULL DEFAULT 'Medium',
        description TEXT,
        links TEXT,
        created_at VARCHAR(255) NOT NULL,
        updated_at VARCHAR(255) NOT NULL
      );
    `);
    await client.query(`ALTER TABLE tracker_items ADD COLUMN IF NOT EXISTS description TEXT;`);
    await client.query(`ALTER TABLE tracker_items ADD COLUMN IF NOT EXISTS links TEXT;`);
    await initializeOperationalSchema((sql, params) => client.query(sql, params));
  }

  initializeSchema = async () => {
    if (await postgresSchemaReady(queryFn)) return;
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query("SET LOCAL lock_timeout = '5s'");
      await client.query('SELECT pg_advisory_xact_lock(39420851, 104110)');
      if (!await postgresSchemaReady((sql, params) => client.query(sql, params))) await migrate(client);
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK').catch(() => {});
      throw error;
    } finally {
      client.release();
    }
  };

} else {
  if (process.env.NODE_ENV === 'production') throw new Error('DATABASE_URL is required in production.');
  console.warn('DATABASE_URL is not set. Falling back to local SQLite database (database.sqlite)...');
  const Database = require('better-sqlite3');
  const dbPath = process.env.SQLITE_PATH || path.resolve(__dirname, 'database.sqlite');
  const db = new Database(dbPath);
  db.pragma("foreign_keys = ON");

  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT UNIQUE NOT NULL,
      password TEXT NOT NULL,
      email_enabled BOOLEAN NOT NULL DEFAULT FALSE,
      email_time TEXT NOT NULL DEFAULT '09:00',
      timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata'
    );
    CREATE TABLE IF NOT EXISTS tasks (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL DEFAULT 'default_user',
      title TEXT NOT NULL,
      text TEXT NOT NULL,
      status TEXT NOT NULL,
      date TEXT NOT NULL,
      sort_order INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS visit_logs (
      id TEXT PRIMARY KEY,
      user_id TEXT,
      path TEXT NOT NULL,
      user_agent TEXT,
      timestamp TEXT NOT NULL
    );
  `);
  try {
    db.exec(`ALTER TABLE users ADD COLUMN email_time TEXT NOT NULL DEFAULT '09:00';`);
  } catch (alterErr) {
    // Column already exists
  }
  try {
    db.exec(`ALTER TABLE users ADD COLUMN timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata';`);
  } catch (alterErr) {
    // Column already exists
  }
  try {
    db.exec(`ALTER TABLE tasks ADD COLUMN ideas TEXT;`);
  } catch (alterErr) {
    // Column already exists
  }
  try {
    db.exec(`ALTER TABLE tasks ADD COLUMN effort_size TEXT;`);
  } catch (alterErr) {
    // Column already exists
  }
  try {
    db.exec(`ALTER TABLE tasks ADD COLUMN effort_time TEXT;`);
  } catch (alterErr) {
    // Column already exists
  }
  try {
    db.exec(`ALTER TABLE tasks ADD COLUMN effort_reasoning TEXT;`);
  } catch (alterErr) {
    // Column already exists
  }
  try {
    db.exec(`ALTER TABLE tasks ADD COLUMN priority TEXT;`);
  } catch (alterErr) {
    // Column already exists
  }

  db.exec(`
    CREATE TABLE IF NOT EXISTS subtasks (
      id TEXT PRIMARY KEY,
      task_id TEXT NOT NULL,
      title TEXT NOT NULL,
      completed BOOLEAN NOT NULL DEFAULT FALSE,
      FOREIGN KEY (task_id) REFERENCES tasks (id) ON DELETE CASCADE
    );
  `);
  db.exec(`
    CREATE TABLE IF NOT EXISTS tracker_items (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      title TEXT NOT NULL,
      type TEXT NOT NULL DEFAULT 'Task',
      status TEXT NOT NULL DEFAULT 'To Do',
      priority TEXT NOT NULL DEFAULT 'Medium',
      description TEXT,
      links TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
  `);
  try {
    db.exec(`ALTER TABLE tracker_items ADD COLUMN description TEXT;`);
  } catch (alterErr) {}
  try {
    db.exec(`ALTER TABLE tracker_items ADD COLUMN links TEXT;`);
  } catch (alterErr) {}
  console.log('SQLite database initialized successfully!');

  // Helper to convert $1, $2 to ?
  const convertSql = (sql) => sql.replace(/\$\d+/g, '?');

  queryFn = async (text, params = []) => {
    return sqliteQuery(text, params);
  };

  initializeSchema = () => initializeOperationalSchema(queryFn);

  function sqliteQuery(text, params) {
    const converted = convertSql(text);
    const stmt = db.prepare(converted);
    const values = params.map(value => value === undefined ? null : typeof value === 'boolean' ? Number(value) : value);
    if (stmt.reader) {
      const rows = stmt.all(values);
      return { rows };
    } else {
      const info = stmt.run(values);
      return { rows: [], info };
    }
  }
}

async function initializeOperationalSchema(query) {
  await query('CREATE TABLE IF NOT EXISTS sessions (token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL, expires_at BIGINT NOT NULL, is_admin INTEGER NOT NULL DEFAULT 0)');
  await query('CREATE TABLE IF NOT EXISTS rate_limits (bucket TEXT PRIMARY KEY, count INTEGER NOT NULL, expires_at BIGINT NOT NULL)');
  await query('CREATE TABLE IF NOT EXISTS email_deliveries (user_id TEXT NOT NULL, local_date TEXT NOT NULL, lease_until BIGINT NOT NULL, complete INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (user_id, local_date))');
  await query('CREATE TABLE IF NOT EXISTS verified_emails (user_id TEXT PRIMARY KEY)');
  await query('CREATE TABLE IF NOT EXISTS email_challenges (user_id TEXT PRIMARY KEY, code_hash TEXT NOT NULL, expires_at BIGINT NOT NULL)');
  await query('CREATE TABLE IF NOT EXISTS google_identities (user_id TEXT PRIMARY KEY, subject TEXT UNIQUE NOT NULL)');
  await query('CREATE INDEX IF NOT EXISTS sessions_expires_idx ON sessions (expires_at)');
  await query('CREATE INDEX IF NOT EXISTS rate_limits_expires_idx ON rate_limits (expires_at)');
  await query('CREATE INDEX IF NOT EXISTS tasks_owner_date_idx ON tasks (user_id, date, sort_order)');
  await query('CREATE INDEX IF NOT EXISTS tracker_owner_updated_idx ON tracker_items (user_id, updated_at)');
  await query('CREATE INDEX IF NOT EXISTS subtasks_task_idx ON subtasks (task_id)');
  await query('CREATE INDEX IF NOT EXISTS visit_logs_timestamp_idx ON visit_logs (timestamp)');
}

const requiredColumns = {
  users: ['id', 'email', 'password', 'email_enabled', 'email_time', 'timezone'],
  tasks: ['id', 'user_id', 'title', 'text', 'status', 'date', 'sort_order', 'ideas', 'effort_size', 'effort_time', 'effort_reasoning', 'priority'],
  visit_logs: ['id', 'user_id', 'path', 'user_agent', 'timestamp'],
  subtasks: ['id', 'task_id', 'title', 'completed'],
  tracker_items: ['id', 'user_id', 'title', 'type', 'status', 'priority', 'description', 'links', 'created_at', 'updated_at'],
  sessions: ['token_hash', 'user_id', 'expires_at', 'is_admin'],
  rate_limits: ['bucket', 'count', 'expires_at'],
  email_deliveries: ['user_id', 'local_date', 'lease_until', 'complete'],
  verified_emails: ['user_id'],
  email_challenges: ['user_id', 'code_hash', 'expires_at'],
  google_identities: ['user_id', 'subject'],
};

async function postgresSchemaReady(query) {
  const { rows } = await query(
    'SELECT requested.relation, column_info.attname FROM unnest($1::text[]) AS requested(relation) '
    + 'JOIN pg_catalog.pg_attribute column_info ON column_info.attrelid = to_regclass(requested.relation) '
    + 'WHERE column_info.attnum > 0 AND NOT column_info.attisdropped',
    [Object.keys(requiredColumns)]
  );
  const found = new Set(rows.map(row => row.relation + '.' + row.attname));
  return Object.entries(requiredColumns).every(([table, columns]) => columns.every(column => found.has(table + '.' + column)));
}

function ready() {
  if (!schemaPromise) {
    schemaPromise = Promise.resolve().then(initializeSchema).catch(cause => {
      schemaPromise = undefined;
      const error = new Error('Database startup failed', { cause });
      error.code = 'DATABASE_NOT_READY';
      throw error;
    });
  }
  return schemaPromise;
}
module.exports = {
  async query(text, params) {
    await ready();
    return queryFn(text, params);
  },
};

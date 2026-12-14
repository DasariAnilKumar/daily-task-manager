require('dotenv').config({ path: require('path').resolve(__dirname, '../.env') });
const path = require('path');

let queryFn;
let ready = Promise.resolve();

if (process.env.DATABASE_URL) {
  console.log('DATABASE_URL is set. Using PostgreSQL...');
  const { Pool } = require('pg');
  const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
  });

  pool.on('error', (err) => {
    console.error('Unexpected error on idle pg client', err);
  });

  queryFn = (text, params) => pool.query(text, params);

  // Initialize tables (pg)
  const initDB = async () => {
    try {
      await pool.query(`
        CREATE TABLE IF NOT EXISTS users (
          id VARCHAR(255) PRIMARY KEY,
          email VARCHAR(255) UNIQUE NOT NULL,
          password VARCHAR(255) NOT NULL,
          email_enabled BOOLEAN NOT NULL DEFAULT FALSE,
          email_time VARCHAR(255) NOT NULL DEFAULT '09:00',
          timezone VARCHAR(255) NOT NULL DEFAULT 'Asia/Kolkata'
        );
      `);
      await pool.query(`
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
      await pool.query(`
        CREATE TABLE IF NOT EXISTS visit_logs (
          id VARCHAR(255) PRIMARY KEY,
          user_id VARCHAR(255),
          path VARCHAR(255) NOT NULL,
          user_agent TEXT,
          timestamp VARCHAR(255) NOT NULL
        );
      `);
      try {
        await pool.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS email_time VARCHAR(255) NOT NULL DEFAULT '09:00';`);
        await pool.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS timezone VARCHAR(255) NOT NULL DEFAULT 'Asia/Kolkata';`);
      } catch (alterErr) {
        console.log('Postgres migration note: email_time column might already exist.');
      }
      try {
        await pool.query(`ALTER TABLE tasks ADD COLUMN IF NOT EXISTS ideas TEXT;`);
      } catch (alterErr) {
        console.log('Postgres migration note: ideas column might already exist.');
      }
      try {
        await pool.query(`ALTER TABLE tasks ADD COLUMN IF NOT EXISTS effort_size VARCHAR(50);`);
      } catch (alterErr) {
        console.log('Postgres migration note: effort_size column might already exist.');
      }
      try {
        await pool.query(`ALTER TABLE tasks ADD COLUMN IF NOT EXISTS effort_time VARCHAR(100);`);
      } catch (alterErr) {
        console.log('Postgres migration note: effort_time column might already exist.');
      }
      try {
        await pool.query(`ALTER TABLE tasks ADD COLUMN IF NOT EXISTS effort_reasoning TEXT;`);
      } catch (alterErr) {
        console.log('Postgres migration note: effort_reasoning column might already exist.');
      }
      try {
        await pool.query(`ALTER TABLE tasks ADD COLUMN IF NOT EXISTS priority VARCHAR(50);`);
      } catch (alterErr) {
        console.log('Postgres migration note: priority column might already exist.');
      }
      await pool.query(`
        CREATE TABLE IF NOT EXISTS subtasks (
          id VARCHAR(255) PRIMARY KEY,
          task_id VARCHAR(255) NOT NULL,
          title TEXT NOT NULL,
          completed BOOLEAN NOT NULL DEFAULT FALSE,
          FOREIGN KEY (task_id) REFERENCES tasks (id) ON DELETE CASCADE
        );
      `);
      await pool.query(`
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
      try {
        await pool.query(`ALTER TABLE tracker_items ADD COLUMN IF NOT EXISTS description TEXT;`);
      } catch (alterErr) {
        console.log('Postgres migration note: description column might already exist.');
      }
      try {
        await pool.query(`ALTER TABLE tracker_items ADD COLUMN IF NOT EXISTS links TEXT;`);
      } catch (alterErr) {
        console.log('Postgres migration note: links column might already exist.');
      }
      console.log('PostgreSQL database connected and initialized successfully!');
    } catch (err) {
      throw new Error('Could not initialize PostgreSQL schema', { cause: err });
    }
  };
  ready = initDB();
  ready.catch(err => console.error(err));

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

const operationalSchema = ready.then(async () => {
  await queryFn('CREATE TABLE IF NOT EXISTS sessions (token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL, expires_at BIGINT NOT NULL, is_admin INTEGER NOT NULL DEFAULT 0)');
  await queryFn('CREATE TABLE IF NOT EXISTS rate_limits (bucket TEXT PRIMARY KEY, count INTEGER NOT NULL, expires_at BIGINT NOT NULL)');
  await queryFn('CREATE TABLE IF NOT EXISTS email_deliveries (user_id TEXT NOT NULL, local_date TEXT NOT NULL, lease_until BIGINT NOT NULL, complete INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (user_id, local_date))');
  await queryFn('CREATE TABLE IF NOT EXISTS verified_emails (user_id TEXT PRIMARY KEY)');
  await queryFn('CREATE TABLE IF NOT EXISTS email_challenges (user_id TEXT PRIMARY KEY, code_hash TEXT NOT NULL, expires_at BIGINT NOT NULL)');
  await queryFn('CREATE TABLE IF NOT EXISTS google_identities (user_id TEXT PRIMARY KEY, subject TEXT UNIQUE NOT NULL)');
  await queryFn('CREATE INDEX IF NOT EXISTS sessions_expires_idx ON sessions (expires_at)');
  await queryFn('CREATE INDEX IF NOT EXISTS rate_limits_expires_idx ON rate_limits (expires_at)');
  await queryFn('CREATE INDEX IF NOT EXISTS tasks_owner_date_idx ON tasks (user_id, date, sort_order)');
  await queryFn('CREATE INDEX IF NOT EXISTS tracker_owner_updated_idx ON tracker_items (user_id, updated_at)');
  await queryFn('CREATE INDEX IF NOT EXISTS subtasks_task_idx ON subtasks (task_id)');
  await queryFn('CREATE INDEX IF NOT EXISTS visit_logs_timestamp_idx ON visit_logs (timestamp)');
});
operationalSchema.catch(err => console.error('Database initialization failed:', err));

module.exports = {
  ready: () => operationalSchema,
  query: queryFn,
};

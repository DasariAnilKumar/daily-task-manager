const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { createHash, randomBytes, randomInt, randomUUID, timingSafeEqual } = require('node:crypto');
const { OAuth2Client } = require('google-auth-library');
const { query } = require('./db');
const { configuredMailer } = require('./mailer');

const app = express();
app.disable('x-powered-by');
if (process.env.TRUST_PROXY_HOPS) app.set('trust proxy', Number(process.env.TRUST_PROXY_HOPS));
app.use(express.json({ limit: '4mb' }));
app.use('/api', (req, res, next) => {
  res.set('Cache-Control', 'no-store');
  if (req.get('sec-fetch-site') === 'cross-site' && !['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
    return res.status(403).json({ error: 'Cross-site request denied' });
  }
  next();
});

const cookieName = 'taskflow_session';
const sessionDuration = 7 * 24 * 60 * 60 * 1000;
const cookieOptions = { httpOnly: true, sameSite: 'strict', secure: process.env.NODE_ENV === 'production', path: '/' };
const adminEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase();
const googleAuth = new OAuth2Client();
const hash = value => createHash('sha256').update(value).digest('hex');

function getSessionToken(req) {
  return req.headers.cookie?.match(/(?:^|;\s*)taskflow_session=([a-f0-9]{64})(?=;|$)/)?.[1];
}

async function getLegacySession(req) {
  const token = req.get('authorization')?.match(/^Bearer (\S+)$/i)?.[1];
  const secret = process.env.JWT_SECRET;
  if (!token || !secret) return null;
  let payload;
  try {
    payload = jwt.verify(token, secret, { algorithms: ['HS256'] });
  } catch {
    return null;
  }
  if (typeof payload.id !== 'string' || typeof payload.email !== 'string') return null;
  const { rows } = await query('SELECT id, email FROM users WHERE id = $1 AND email = $2', [payload.id, payload.email]);
  return rows[0] ? { ...rows[0], is_admin: false, legacy: true } : null;
}

async function getSession(req) {
  const token = getSessionToken(req);
  if (!token) return getLegacySession(req);
  const { rows } = await query('SELECT u.id, u.email, s.is_admin FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = $1 AND s.expires_at > $2', [hash(token), Date.now()]);
  const user = rows[0];
  if (!user) return getLegacySession(req);
  return { ...user, is_admin: Boolean(user.is_admin) && user.email.toLowerCase() === adminEmail };
}

async function createSession(req, res, user, isAdmin = false) {
  const previousToken = getSessionToken(req);
  if (previousToken) await query('DELETE FROM sessions WHERE token_hash = $1', [hash(previousToken)]);
  const token = randomBytes(32).toString('hex');
  await query('INSERT INTO sessions (token_hash, user_id, expires_at, is_admin) VALUES ($1, $2, $3, $4)', [hash(token), user.id, Date.now() + sessionDuration, Number(isAdmin)]);
  res.cookie(cookieName, token, { ...cookieOptions, maxAge: sessionDuration });
}

async function signIn(req, res, user, isAdmin = false) {
  await createSession(req, res, user, isAdmin);
  const { rows } = await query('SELECT user_id FROM verified_emails WHERE user_id = $1', [user.id]);
  res.json({ success: true, user: { id: user.id, email: user.email, email_enabled: Boolean(user.email_enabled), email_verified: Boolean(rows.length),
    email_time: user.email_time || '09:00', timezone: user.timezone || 'Asia/Kolkata', is_admin: isAdmin } });
}

function limitRequests(scope, ceiling, windowMs, identify = req => req.ip) {
  return async (req, res, next) => {
    const now = Date.now();
    const expiresAt = (Math.floor(now / windowMs) + 1) * windowMs;
    const key = hash(scope + ':' + identify(req) + ':' + expiresAt);
    const { rows } = await query('INSERT INTO rate_limits (bucket, count, expires_at) VALUES ($1, 1, $2) ON CONFLICT (bucket) DO UPDATE SET count = rate_limits.count + 1 RETURNING count', [key, expiresAt]);
    if (rows[0].count > ceiling) {
      res.set('Retry-After', String(Math.ceil((expiresAt - now) / 1000)));
      return res.status(429).json({ error: 'Too many requests. Please try again shortly.' });
    }
    next();
  };
}
const authRateLimit = limitRequests('auth', 30, 60_000);
// Helper to verify reCAPTCHA token using Google's API
const verifyRecaptcha = async (token) => {
  if (!token) return false;
  const secretKey = process.env.RECAPTCHA_SECRET_KEY;
  if (!secretKey) {
    console.warn('RECAPTCHA_SECRET_KEY is not defined in .env');
    return false;
  }
  try {
    const response = await fetch('https://www.google.com/recaptcha/api/siteverify', {
      method: 'POST', body: new URLSearchParams({ secret: secretKey, response: token }), signal: AbortSignal.timeout(8000)
    });
    const data = await response.json();
    return !!data.success;
  } catch (err) {
    console.error('reCAPTCHA verification failed:', err);
    return false;
  }
};

// --- Auth Middleware ---
const authenticateToken = async (req, res, next) => {
  req.user = await getSession(req);
  if (!req.user) return res.status(401).json({ error: 'Please log in to continue.' });
  next();
};

const requireAdmin = (req, res, next) => {
  if (!req.user?.is_admin) return res.status(403).json({ error: 'Access denied: Admin only' });
  next();
};
// --- Admin Endpoints ---

// Get all users with task count
app.get('/api/admin/users', authenticateToken, requireAdmin, async (req, res) => {
  try {
    const { rows } = await query(`
      SELECT u.id, u.email, u.email_enabled, COUNT(t.id) AS task_count
      FROM users u
      LEFT JOIN tasks t ON u.id = t.user_id
      GROUP BY u.id, u.email, u.email_enabled
      ORDER BY u.email ASC
    `);
    res.json(rows);
  } catch (err) {
    nextError(res, err);
  }
});

// Post visitor access log (Public endpoint, optional authorization token)
app.post('/api/analytics/log', limitRequests('analytics', 120, 60_000), async (req, res) => {
  const path = req.body?.path;
  if (typeof path !== 'string' || path.length > 200 || !path.startsWith('/')) return res.status(400).json({ error: 'Invalid page path' });
  const routes = ['/', '/alternate', '/landing2', '/login', '/register', '/settings', '/tracker', '/dashboard'];
  const page = path.startsWith('/task/') ? '/task/:id' : routes.includes(path) ? path : '/other';
  const user = await getSession(req);
  await query('INSERT INTO visit_logs (id, user_id, path, user_agent, timestamp) VALUES ($1, $2, $3, $4, $5)', [randomUUID(), user?.id || null, page, null, new Date().toISOString()]);
  res.status(204).end();
});
// Get admin analytics metrics (restricted)
app.get('/api/admin/analytics', authenticateToken, requireAdmin, async (req, res) => {
  try {
    // 1. Total page views
    const totalViewsRes = await query('SELECT COUNT(*) AS count FROM visit_logs');
    const totalViews = parseInt(totalViewsRes.rows[0]?.count || 0);

    // 2. Anonymous page views
    const anonViewsRes = await query('SELECT COUNT(*) AS count FROM visit_logs WHERE user_id IS NULL');
    const anonymousViews = parseInt(anonViewsRes.rows[0]?.count || 0);

    // 3. Logged-in page views
    const loggedInViews = totalViews - anonymousViews;

    // 4. Unique active logged-in users count
    const uniqueLoggedRes = await query('SELECT COUNT(DISTINCT user_id) AS count FROM visit_logs WHERE user_id IS NOT NULL');
    const uniqueLoggedUsers = parseInt(uniqueLoggedRes.rows[0]?.count || 0);

    // 5. Page views group by path (top 10 popular paths)
    const pageStatsRes = await query(`
      SELECT path, COUNT(*) AS count 
      FROM visit_logs 
      GROUP BY path 
      ORDER BY count DESC 
      LIMIT 10
    `);
    const pageStats = pageStatsRes.rows;

    // 6. Recent logs (last 20 access entries, with email)
    const recentLogsRes = await query(`
      SELECT v.id, v.path, v.timestamp, u.email
      FROM visit_logs v
      LEFT JOIN users u ON v.user_id = u.id
      ORDER BY v.timestamp DESC
      LIMIT 20
    `);
    const recentLogs = recentLogsRes.rows;

    res.json({
      totalViews,
      anonymousViews,
      loggedInViews,
      uniqueLoggedUsers,
      pageStats,
      recentLogs
    });
  } catch (err) {
    nextError(res, err);
  }
});


// --- Auth Endpoints ---

function credentials(body) {
  const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
  const password = body?.password;
  if (email.length > 254 || !/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(email)
      || typeof password !== 'string' || Buffer.byteLength(password) > 1024) return null;
  return { email, password };
}

app.post('/api/auth/register', authRateLimit, async (req, res) => {
  const input = credentials(req.body);
  if (!input || input.password.length < 8 || Buffer.byteLength(input.password) > 72) return res.status(400).json({ error: 'Enter a valid email and a password of 8 or more characters (up to 72 bytes).' });
  if (input.email === adminEmail) return res.status(400).json({ error: 'Use Google to sign in with this email.' });
  if (!await verifyRecaptcha(req.body.captchaToken)) return res.status(400).json({ error: 'reCAPTCHA verification failed. Please try again.' });
  const password = await bcrypt.hash(input.password, 10);
  const { rows } = await query('INSERT INTO users (id, email, password) VALUES ($1, $2, $3) ON CONFLICT (email) DO NOTHING RETURNING id, email', [randomUUID(), input.email, password]);
  if (!rows.length) return res.status(409).json({ error: 'User with this email already exists' });
  await signIn(req, res, rows[0]);
});

app.post('/api/auth/login', authRateLimit, async (req, res) => {
  const input = credentials(req.body);
  if (!input) return res.status(400).json({ error: 'Enter a valid email and password.' });
  if (!await verifyRecaptcha(req.body.captchaToken)) return res.status(400).json({ error: 'reCAPTCHA verification failed. Please try again.' });
  const { rows } = await query('SELECT * FROM users WHERE email = $1', [input.email]);
  const user = rows[0];
  if (!user || user.password === 'google_oauth_placeholder' || !await bcrypt.compare(input.password, user.password)) {
    return res.status(401).json({ error: 'Invalid email or password. Google accounts must use Google sign-in.' });
  }
  await signIn(req, res, user);
});

app.post('/api/auth/logout', async (req, res) => {
  const token = getSessionToken(req);
  if (token) await query('DELETE FROM sessions WHERE token_hash = $1', [hash(token)]);
  res.clearCookie(cookieName, cookieOptions).status(204).end();
});

app.get('/api/health/ready', async (req, res) => {
  await query('SELECT 1');
  res.json({ ready: true });
});

app.get('/api/auth/config', (req, res) => {
  res.json({ googleClientId: process.env.GOOGLE_CLIENT_ID || null, recaptchaSiteKey: process.env.RECAPTCHA_SITE_KEY || '6LeRSiQtAAAAAK2yXmXU28Xr8qSEH8_qmMUBz5ig' });
});

app.post('/api/auth/google', authRateLimit, async (req, res) => {
  const { idToken } = req.body || {};
  const audience = process.env.GOOGLE_CLIENT_ID;
  if (!audience) return res.status(503).json({ error: 'Google sign-in is unavailable.' });
  if (typeof idToken !== 'string' || !idToken || idToken.length > 8000) return res.status(400).json({ error: 'Google ID token is required.' });
  let payload;
  try {
    const ticket = await googleAuth.verifyIdToken({ idToken, audience });
    payload = ticket.getPayload();
  } catch {
    return res.status(401).json({ error: 'Google could not verify this sign-in.' });
  }
  if (!payload?.email_verified || !payload.email || !payload.sub) return res.status(401).json({ error: 'Google email is not verified.' });
  const email = payload.email.toLowerCase();
  const isGmail = email.endsWith('@gmail.com');
  const isGoogleManagedEmail = isGmail || Boolean(payload.hd);
  const isAdmin = email === adminEmail && isGoogleManagedEmail;
  if (email === adminEmail && !isAdmin) return res.status(403).json({ error: 'Admin sign-in requires a Google-managed email address.' });
  await query('INSERT INTO users (id, email, password) VALUES ($1, $2, $3) ON CONFLICT (email) DO NOTHING', [randomUUID(), email, 'google_oauth_placeholder']);
  const { rows } = await query('SELECT u.*, g.subject AS google_subject FROM users u LEFT JOIN google_identities g ON u.id = g.user_id WHERE u.email = $1', [email]);
  const user = rows[0];
  if (user.google_subject && user.google_subject !== payload.sub) {
    return res.status(409).json({ error: 'This account is linked to a different Google identity.' });
  }
  // Accounts created before the sign-in upgrade used timestamp IDs and could already sign in with Google.
  const legacyGmailAccount = isGmail && /^\d{13}$/.test(user.id);
  if (user.password !== 'google_oauth_placeholder' && !user.google_subject && !isAdmin && !legacyGmailAccount) {
    return res.status(409).json({ error: 'This address already has a password account. Sign in with your password.' });
  }
  await query('INSERT INTO google_identities (user_id, subject) VALUES ($1, $2) ON CONFLICT DO NOTHING', [user.id, payload.sub]);
  const { rows: identities } = await query('SELECT subject FROM google_identities WHERE user_id = $1', [user.id]);
  if (identities[0]?.subject !== payload.sub) return res.status(409).json({ error: 'This account is linked to a different Google identity.' });
  if (isGoogleManagedEmail) await query('INSERT INTO verified_emails (user_id) VALUES ($1) ON CONFLICT DO NOTHING', [user.id]);
  await signIn(req, res, user, isAdmin);
});

app.post('/api/auth/demo', limitRequests('demo', 10, 60_000), async (req, res) => {
  const id = randomUUID();
  const email = 'demo-' + id + '@example.invalid';
  await query('INSERT INTO users (id, email, password) VALUES ($1, $2, $3)', [id, email, 'demo_account']);
  await signIn(req, res, { id, email });
});

app.get('/api/auth/me', authenticateToken, async (req, res) => {
  if (req.user.legacy) await createSession(req, res, req.user);
  const { rows } = await query('SELECT u.id, u.email, u.email_enabled, u.email_time, u.timezone, (v.user_id IS NOT NULL) AS email_verified FROM users u LEFT JOIN verified_emails v ON v.user_id = u.id WHERE u.id = $1', [req.user.id]);
  const user = rows[0];
  if (!user) return res.status(404).json({ error: 'User not found' });
  res.json({ ...user, email_enabled: Boolean(user.email_enabled), email_verified: Boolean(user.email_verified), is_admin: req.user.is_admin });
});
app.post('/api/auth/email/send', authenticateToken, limitRequests('send-email', 3, 600_000, req => req.user.id), async (req, res) => {
  if (req.user.email.endsWith('@example.invalid')) return res.status(400).json({ error: 'Email delivery is unavailable in demo accounts.' });
  const { rows } = await query('SELECT user_id FROM verified_emails WHERE user_id = $1', [req.user.id]);
  if (rows.length) return res.status(409).json({ error: 'This email is already verified.' });
  const sendMail = configuredMailer();
  const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
  await query('INSERT INTO email_challenges (user_id, code_hash, expires_at) VALUES ($1, $2, $3) ON CONFLICT (user_id) DO UPDATE SET code_hash = excluded.code_hash, expires_at = excluded.expires_at',
    [req.user.id, hash(req.user.id + ':' + code), Date.now() + 600_000]);
  await sendMail({ to: req.user.email, subject: 'Verify your MissionChecked email', text: 'Your verification code is ' + code + '. It expires in 10 minutes.' });
  res.status(204).end();
});

app.post('/api/auth/email/confirm', authenticateToken, limitRequests('confirm-email', 10, 600_000, req => req.user.id), async (req, res) => {
  const code = req.body?.code;
  if (typeof code !== 'string' || !/^\d{6}$/.test(code)) return res.status(400).json({ error: 'Enter the six-digit code from your email.' });
  const { rows } = await query('SELECT user_id FROM email_challenges WHERE user_id = $1 AND code_hash = $2 AND expires_at > $3',
    [req.user.id, hash(req.user.id + ':' + code), Date.now()]);
  if (!rows.length) return res.status(400).json({ error: 'This code is incorrect or has expired.' });
  await query('INSERT INTO verified_emails (user_id) VALUES ($1) ON CONFLICT DO NOTHING', [req.user.id]);
  await query('DELETE FROM email_challenges WHERE user_id = $1', [req.user.id]);
  res.status(204).end();
});

app.put('/api/auth/settings', authenticateToken, async (req, res) => {
  const { email_enabled, email_time, timezone } = req.body || {};
  if (email_enabled !== undefined && typeof email_enabled !== 'boolean') return res.status(400).json({ error: 'Invalid email preference.' });
  if (email_time !== undefined && (typeof email_time !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(email_time))) {
    return res.status(400).json({ error: 'Invalid time. Use HH:MM.' });
  }
  if (timezone !== undefined) {
    try {
      if (typeof timezone !== 'string' || !timezone) throw new Error('Missing timezone');
      new Intl.DateTimeFormat('en', { timeZone: timezone });
    } catch {
      return res.status(400).json({ error: 'Invalid timezone.' });
    }
  }
  if (email_enabled) {
    const { rows: verified } = await query('SELECT u.id FROM users u LEFT JOIN verified_emails v ON v.user_id = u.id WHERE u.id = $1 AND (u.email_enabled = $2 OR v.user_id IS NOT NULL)', [req.user.id, true]);
    if (!verified.length) return res.status(400).json({ error: 'Verify your email address before enabling reminders.' });
  }
  const { rows } = await query('UPDATE users SET email_enabled = COALESCE($1, email_enabled), email_time = COALESCE($2, email_time), timezone = COALESCE($3, timezone) WHERE id = $4 RETURNING email_enabled, email_time, timezone',
    [email_enabled, email_time, timezone, req.user.id]);
  if (!rows.length) return res.status(404).json({ error: 'User not found.' });
  res.json({ ...rows[0], success: true, email_enabled: Boolean(rows[0].email_enabled) });
});
// --- Tasks API ---
const taskStatuses = ['todo', 'in-progress', 'done'];
const priorities = ['High', 'Medium', 'Low'];
const taskLimits = { title: 250, text: 3_900_000, ideas: 100_000, effort_size: 50, effort_time: 100, effort_reasoning: 10_000 };
const isOrder = value => Number.isInteger(value) && value >= 0 && value <= 2_147_483_647;
const isDate = value => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
};
function validTaskFields(fields) {
  return Object.entries(taskLimits).every(([key, max]) => fields[key] === undefined
    || (typeof fields[key] === 'string' && Buffer.byteLength(fields[key]) <= max && (key !== 'title' || fields[key].trim())))
    && (fields.status === undefined || taskStatuses.includes(fields.status))
    && (fields.date === undefined || isDate(fields.date))
    && (fields.sort_order === undefined || isOrder(fields.sort_order))
    && (fields.priority === undefined || priorities.includes(fields.priority));
}

app.get('/api/tasks', authenticateToken, async (req, res) => {
  const { date } = req.query;
  if (!isDate(date)) return res.status(400).json({ error: 'Choose a valid task date.' });
  const columns = req.query.view === 'board' ? 'id, title, status, date, sort_order, priority' : '*';
  const { rows } = await query('SELECT ' + columns + ' FROM tasks WHERE date = $1 AND user_id = $2 ORDER BY sort_order, id', [date, req.user.id]);
  res.json(rows);
});

app.get('/api/tasks/:id', authenticateToken, async (req, res) => {
  const { rows } = await query('SELECT * FROM tasks WHERE id = $1 AND user_id = $2', [req.params.id, req.user.id]);
  if (!rows.length) return res.status(404).json({ error: 'Task not found.' });
  res.json(rows[0]);
});

app.post('/api/tasks', authenticateToken, async (req, res) => {
  const fields = req.body || {};
  if (!validTaskFields(fields) || !fields.title || !fields.date) return res.status(400).json({ error: 'Enter a valid title, date, and task details.' });
  const { title, text = '', status = 'todo', date } = fields;
  const id = typeof fields.id === 'string' && /^\d{13}$/.test(fields.id) ? fields.id : randomUUID();
  const { rows } = await query('INSERT INTO tasks (id, user_id, title, text, status, date, sort_order) VALUES ($1, $2, $3, $4, $5, $6, COALESCE((SELECT MAX(sort_order) FROM tasks WHERE user_id = $7 AND date = $8 AND status = $9), -1) + 1) RETURNING *',
    [id, req.user.id, title.trim(), text, status, date, req.user.id, date, status]);
  res.status(201).json(rows[0]);
});

app.put('/api/tasks/:id', authenticateToken, async (req, res) => {
  const fields = req.body || {};
  if (!validTaskFields(fields)) return res.status(400).json({ error: 'Invalid task details.' });
  const { status, sort_order, text, title, priority, ideas, effort_size, effort_time, effort_reasoning, date } = fields;
  const { rows } = await query(
    'UPDATE tasks SET status = COALESCE($1, status), sort_order = COALESCE($2, sort_order), text = COALESCE($3, text), title = COALESCE($4, title), priority = COALESCE($5, priority), ideas = COALESCE($6, ideas), effort_size = COALESCE($7, effort_size), effort_time = COALESCE($8, effort_time), effort_reasoning = COALESCE($9, effort_reasoning), date = COALESCE($10, date) WHERE id = $11 AND user_id = $12 RETURNING *',
    [status, sort_order, text, title?.trim(), priority, ideas, effort_size, effort_time, effort_reasoning, date, req.params.id, req.user.id]
  );
  if (!rows.length) return res.status(404).json({ error: 'Task not found.' });
  res.json(rows[0]);
});

app.delete('/api/tasks/:id', authenticateToken, async (req, res) => {
  const { rows } = await query('DELETE FROM tasks WHERE id = $1 AND user_id = $2 RETURNING id', [req.params.id, req.user.id]);
  if (!rows.length) return res.status(404).json({ error: 'Task not found.' });
  res.status(204).end();
});

app.post('/api/tasks/batch', authenticateToken, async (req, res) => {
  const { updates } = req.body || {};
  if (!Array.isArray(updates) || updates.length < 1 || updates.length > 200
      || !updates.every(update => typeof update?.id === 'string' && update.id.length <= 255 && taskStatuses.includes(update.status) && isOrder(update.sort_order))
      || new Set(updates.map(update => update.id)).size !== updates.length) {
    return res.status(400).json({ error: 'Invalid task order.' });
  }
  const values = updates.map((_, index) => {
    const start = index * 3;
    return '(CAST($' + (start + 1) + ' AS TEXT), CAST($' + (start + 2) + ' AS TEXT), CAST($' + (start + 3) + ' AS INTEGER))';
  }).join(', ');
  const params = updates.flatMap(update => [update.id, update.status, update.sort_order]);
  const sql = 'WITH changes(id, status, sort_order) AS (VALUES ' + values + '), '
    + 'owned AS (SELECT t.id FROM tasks t JOIN changes c ON c.id = t.id WHERE t.user_id = $' + (params.length + 1) + ') '
    + 'UPDATE tasks SET status = changes.status, sort_order = changes.sort_order FROM changes '
    + 'WHERE tasks.id = changes.id AND tasks.id IN (SELECT id FROM owned) AND (SELECT COUNT(*) FROM owned) = ' + updates.length + ' RETURNING tasks.id';
  const { rows } = await query(sql, [...params, req.user.id]);
  if (rows.length !== updates.length) return res.status(404).json({ error: 'One or more tasks could not be found.' });
  res.status(204).end();
});
// --- Subtasks API ---
const validTitle = title => typeof title === 'string' && Boolean(title.trim()) && title.length <= 250;

app.get('/api/tasks/:taskId/subtasks', authenticateToken, async (req, res) => {
  const { taskId } = req.params;
  const { rows: tasks } = await query('SELECT id FROM tasks WHERE id = $1 AND user_id = $2', [taskId, req.user.id]);
  if (!tasks.length) return res.status(404).json({ error: 'Task not found.' });
  const { rows } = await query('SELECT s.* FROM subtasks s JOIN tasks t ON t.id = s.task_id WHERE t.id = $1 AND t.user_id = $2 ORDER BY s.id', [taskId, req.user.id]);
  res.json(rows.map(row => ({ ...row, completed: Boolean(row.completed) })));
});

async function insertSubtasks(req, res, titles) {
  if (!Array.isArray(titles) || !titles.length || titles.length > 30 || !titles.every(validTitle)) {
    return res.status(400).json({ error: 'Enter 1 to 30 valid subtask titles.' });
  }
  const now = Date.now();
  const values = titles.map((_, index) => '(CAST($' + (index * 2 + 1) + ' AS TEXT), CAST($' + (index * 2 + 2) + ' AS TEXT))').join(', ');
  const params = titles.flatMap((title, index) => [now + '-' + String(index).padStart(2, '0') + '-' + randomUUID(), title.trim()]);
  const sql = 'WITH input(id, title) AS (VALUES ' + values + ') INSERT INTO subtasks (id, task_id, title) '
    + 'SELECT input.id, t.id, input.title FROM input CROSS JOIN tasks t WHERE t.id = $' + (params.length + 1)
    + ' AND t.user_id = $' + (params.length + 2) + ' RETURNING id, task_id, title, completed';
  const { rows } = await query(sql, [...params, req.params.taskId, req.user.id]);
  if (!rows.length) return res.status(404).json({ error: 'Task not found.' });
  res.status(201).json({ subtasks: rows.map(row => ({ ...row, completed: Boolean(row.completed) })) });
}

app.post('/api/tasks/:taskId/subtasks', authenticateToken, (req, res) => insertSubtasks(req, res, [req.body?.title]));
app.post('/api/tasks/:taskId/subtasks/batch', authenticateToken, (req, res) => insertSubtasks(req, res, req.body?.titles));

app.put('/api/subtasks/:subtaskId', authenticateToken, async (req, res) => {
  const { title, completed } = req.body || {};
  if ((title !== undefined && !validTitle(title)) || (completed !== undefined && typeof completed !== 'boolean')) {
    return res.status(400).json({ error: 'Invalid subtask details.' });
  }
  const { rows } = await query('UPDATE subtasks SET title = COALESCE($1, title), completed = COALESCE($2, completed) WHERE id = $3 AND task_id IN (SELECT id FROM tasks WHERE user_id = $4) RETURNING id',
    [title?.trim(), completed, req.params.subtaskId, req.user.id]);
  if (!rows.length) return res.status(404).json({ error: 'Subtask not found.' });
  res.status(204).end();
});

app.delete('/api/subtasks/:subtaskId', authenticateToken, async (req, res) => {
  const { rows } = await query('DELETE FROM subtasks WHERE id = $1 AND task_id IN (SELECT id FROM tasks WHERE user_id = $2) RETURNING id', [req.params.subtaskId, req.user.id]);
  if (!rows.length) return res.status(404).json({ error: 'Subtask not found.' });
  res.status(204).end();
});

const trackerTypes = ['Feature', 'Bug', 'Task', 'Improvement'];
const trackerStatuses = ['To Do', 'In Progress', 'Done', 'Blocked'];
const trackerPriorities = ['High', 'Medium', 'Low'];

function isTrackerLink(link) {
  if (typeof link?.id !== 'string' || link.id.length > 100 || typeof link.label !== 'string' || link.label.length > 250
      || typeof link.url !== 'string' || link.url.length > 2_000) return false;
  try {
    return ['http:', 'https:'].includes(new URL(link.url).protocol);
  } catch {
    return false;
  }
}

function trackerInput(body) {
  const { title, type, status, priority, description, links } = body || {};
  if (title !== undefined && !validTitle(title)) return null;
  if (type !== undefined && !trackerTypes.includes(type)) return null;
  if (status !== undefined && !trackerStatuses.includes(status)) return null;
  if (priority !== undefined && !trackerPriorities.includes(priority)) return null;
  if (description != null && (typeof description !== 'string' || description.length > 20_000)) return null;
  if (links !== undefined && (!Array.isArray(links) || links.length > 25 || !links.every(isTrackerLink))) return null;
  return { title: title?.trim(), type, status, priority, description: description === null ? '' : description?.trim(), links: links === undefined ? undefined : JSON.stringify(links) };
}

app.get('/api/tracker', authenticateToken, async (req, res) => {
  const { rows } = await query('SELECT * FROM tracker_items WHERE user_id = $1 ORDER BY updated_at DESC, id', [req.user.id]);
  res.json({ items: rows });
});

app.post('/api/tracker', authenticateToken, async (req, res) => {
  const item = trackerInput(req.body);
  if (!item?.title) return res.status(400).json({ error: 'Enter a valid tracker title and details. Links must use HTTP or HTTPS.' });
  const { title, type = 'Task', status = 'To Do', priority = 'Medium', description = '', links = '[]' } = item;
  const now = new Date().toISOString();
  const { rows } = await query('INSERT INTO tracker_items (id, user_id, title, type, status, priority, description, links, created_at, updated_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING *',
    [randomUUID(), req.user.id, title, type, status, priority, description, links, now, now]);
  res.status(201).json({ success: true, item: rows[0] });
});

app.put('/api/tracker/:id', authenticateToken, async (req, res) => {
  const item = trackerInput(req.body);
  if (!item) return res.status(400).json({ error: 'Invalid tracker details. Links must use HTTP or HTTPS.' });
  const { title, type, status, priority, description, links } = item;
  const ifUnmodified = req.get('If-Match');
  const condition = ifUnmodified ? ' AND updated_at = $10' : '';
  const args = [title, type, status, priority, description, links, new Date().toISOString(), req.params.id, req.user.id];
  if (ifUnmodified) args.push(ifUnmodified);
  const { rows } = await query('UPDATE tracker_items SET title = COALESCE($1, title), type = COALESCE($2, type), status = COALESCE($3, status), priority = COALESCE($4, priority), description = COALESCE($5, description), links = COALESCE($6, links), updated_at = $7 WHERE id = $8 AND user_id = $9' + condition + ' RETURNING *', args);
  if (!rows.length) return res.status(ifUnmodified ? 409 : 404).json({ error: ifUnmodified ? 'This item changed. Reload it and try again.' : 'Tracker item not found.' });
  res.json({ success: true, item: rows[0] });
});

app.delete('/api/tracker/:id', authenticateToken, async (req, res) => {
  const { rows } = await query('DELETE FROM tracker_items WHERE id = $1 AND user_id = $2 RETURNING id', [req.params.id, req.user.id]);
  if (!rows.length) return res.status(404).json({ error: 'Tracker item not found.' });
  res.status(204).end();
});
const aiRateLimiter = limitRequests('ai', 5, 60_000, req => req.user.id);

// POST /api/ai
app.post('/api/ai', authenticateToken, aiRateLimiter, async (req, res) => {
  const { action, text, taskTitle, taskDescription } = req.body || {};
  if ([text, taskTitle, taskDescription].some(value => value != null && (typeof value !== 'string' || value.length > 30_000))) {
    return res.status(400).json({ error: 'Shorten the task before sending it to the AI assistant.' });
  }

  if (!action) {
    return res.status(400).json({ error: 'Action is required' });
  }

  const supportedActions = ['summary', 'rewrite', 'subtasks', 'ideas', 'estimate', 'priority'];
  if (!supportedActions.includes(action)) {
    return res.status(400).json({ error: `Unsupported action: ${action}` });
  }

  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey) {
    console.error('GROQ_API_KEY is not defined in environment variables.');
    return res.status(500).json({ error: 'AI features are not configured. Please contact the administrator to set up GROQ_API_KEY.' });
  }

  // System prompt templates
  let systemPrompt = '';
  switch (action) {
    case 'summary':
      systemPrompt = `You are a concise, productivity-focused AI assistant. Summarize the task or text in 2 to 5 brief, actionable bullet points.
You must return a JSON object with a single key "summary" which contains an array of strings (the bullet points).
Keep the summary concise and productivity-focused. Do not include any introductory or concluding text, explanations, or markdown formatting outside the JSON object itself.
Never fabricate details not present in the input.

Example response format:
{
  "summary": [
    "Review draft proposal for team feedback.",
    "Correct budget errors in section 3.",
    "Submit final copy by Friday afternoon."
  ]
}`;
      break;

    case 'rewrite':
      systemPrompt = `You are a concise, productivity-focused AI assistant. Rewrite the task description to be clear, concise, and actionable, while preserving the original meaning.
You must return a JSON object with a single key "rewrittenText" which contains the rewritten text. You may use clean HTML tags (like <p>, <ul>, <li>, <strong>) if appropriate, but keep it minimal and clean.
Do not include any introductory or concluding text, explanations, or markdown formatting outside the JSON object itself.
Never fabricate details not present in the input.

Example response format:
{
  "rewrittenText": "Review the design guidelines and update the buttons component to match the new token definitions."
}`;
      break;

    case 'subtasks':
      systemPrompt = `You are a concise, productivity-focused AI assistant. Convert the task title and description or paragraph into a checklist of actionable subtasks.
You must return a JSON object with a single key "subtasks" which contains an array of strings (each representing a single actionable subtask).
Do not include any introductory or concluding text, explanations, or markdown formatting outside the JSON object itself.
Never fabricate details not present in the input.

Example response format:
{
  "subtasks": [
    "Create a new database migration file.",
    "Define columns for the notifications table.",
    "Run migrations and verify constraints."
  ]
}`;
      break;

    case 'ideas':
      systemPrompt = `You are a concise, productivity-focused AI assistant. Based on the task title and description, suggest practical next steps, ideas, or improvements.
You must return a JSON object with a single key "ideas" which contains an array of strings (the suggested next steps or ideas).
Do not include any introductory or concluding text, explanations, or markdown formatting outside the JSON object itself.
Never fabricate details not present in the input.

Example response format:
{
  "ideas": [
    "Consider setting up an index on the user_id column for faster queries.",
    "Draft a quick questionnaire to gather feedback from initial testers.",
    "Add client-side validation to prevent duplicate submissions."
  ]
}`;
      break;

    case 'estimate':
      systemPrompt = `You are a concise, productivity-focused AI assistant. Classify the effort for the task as "Small", "Medium", or "Large". Provide an estimated completion time and a brief explanation of your reasoning (1-2 sentences).
You must return a JSON object with the keys "size", "timeEstimate", and "reasoning".
Do not include any introductory or concluding text, explanations, or markdown formatting outside the JSON object itself.
Never fabricate details not present in the input.

Example response format:
{
  "size": "Medium",
  "timeEstimate": "4 hours",
  "reasoning": "Setting up OAuth requires configuring API credentials and implementing token validation callbacks on the server, which takes moderate effort."
}`;
      break;

    case 'priority':
      systemPrompt = `You are a concise, productivity-focused AI assistant. Recommend a priority (High, Medium, Low) for the task and briefly explain why (1-2 sentences).
You must return a JSON object with the keys "priority" and "reasoning".
Do not include any introductory or concluding text, explanations, or markdown formatting outside the JSON object itself.
Never fabricate details not present in the input.

Example response format:
{
  "priority": "High",
  "reasoning": "This task addresses a security vulnerability where database passwords could be exposed in debug logs, making it highly urgent."
}`;
      break;
  }

  // Construct the user content
  let userContent = '';
  if (text) {
    userContent = `Input Text:\n"""\n${text}\n"""`;
  } else {
    userContent = `Task Title: ${taskTitle || 'Untitled'}\nTask Description: ${taskDescription || '(No description provided)'}`;
  }

  const payload = {
    model: process.env.GROQ_MODEL || 'openai/gpt-oss-120b',
    messages: [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userContent }
    ],
    temperature: 0.4,
    response_format: { type: 'json_object' }
  };

  const callGroq = async () => {
    const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      signal: AbortSignal.timeout(12_000),
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${apiKey}`
      },
      body: JSON.stringify(payload)
    });

    if (!response.ok) {
      const errorText = await response.text();
      let errorJson;
      try {
        errorJson = JSON.parse(errorText);
      } catch (e) {}
      const message = errorJson?.error?.message || `Groq API responded with status ${response.status}`;
      const code = errorJson?.error?.code || null;
      
      const errorObj = new Error(message);
      errorObj.status = response.status;
      errorObj.code = code;
      throw errorObj;
    }

    const data = await response.json();
    const content = data?.choices?.[0]?.message?.content;
    if (!content) {
      throw new Error('Groq returned an empty response.');
    }

    try {
      return JSON.parse(content);
    } catch (err) {
      console.error('Failed to parse Groq response as JSON');
      throw new Error('AI response was not in valid JSON format. Please try again.');
    }
  };

  // Retry logic (try up to 2 times for transient failures)
  let attempts = 0;
  const maxAttempts = 2;
  let lastError;

  while (attempts < maxAttempts) {
    attempts++;
    try {
      const result = await callGroq();
      return res.json(result);
    } catch (err) {
      lastError = err;
      console.warn(`Groq API call attempt ${attempts} failed: ${err.message}`);
      
      // Don't retry if it's an authorization/bad request error or client setup issue
      if (err.status && err.status >= 400 && err.status < 500 && err.status !== 429) {
        break;
      }
      
      // Wait a short duration before retrying if rate limited (429) or server error (5xx)
      if (attempts < maxAttempts) {
        await new Promise(resolve => setTimeout(resolve, 1000));
      }
    }
  }

  // Gracefully handle rate limit errors or general failures
  if (lastError.status === 429 || lastError.code === 'rate_limit_exceeded') {
    return res.status(429).json({ error: 'AI Assistant rate limit reached. Please wait a moment before trying again.' });
  }

  res.status(502).json({ error: 'The AI service could not complete this request. Please try again.' });
});

app.get('/api/cron/email', async (req, res) => {
  const secret = process.env.CRON_SECRET;
  const expected = Buffer.from('Bearer ' + (secret || ''));
  const supplied = Buffer.from(req.get('authorization') || '');
  if (!secret || supplied.length !== expected.length || !timingSafeEqual(expected, supplied)) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  const { sendDueEmails } = require('./reminders');
  const now = new Date();
  await query('DELETE FROM email_challenges WHERE expires_at <= $1', [now.getTime()]);
  await query('DELETE FROM sessions WHERE expires_at <= $1', [now.getTime()]);
  await query('DELETE FROM rate_limits WHERE expires_at <= $1', [now.getTime()]);
  await query('DELETE FROM email_deliveries WHERE local_date < $1', [new Date(now.getTime() - 7 * 86_400_000).toISOString().slice(0, 10)]);
  const results = await sendDueEmails(now);
  res.status(results.failed ? 502 : 200).json(results);
});
function nextError(res, err) {
  console.error('API request failed:', err);
  if (err.code === 'DATABASE_NOT_READY') {
    return res.status(503).set('Retry-After', '5').json({ error: 'The database is temporarily unavailable. Please try again shortly.' });
  }
  res.status(500).json({ error: 'The server could not complete the request.' });
}

app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  if (err.type === 'entity.too.large') return res.status(413).json({ error: 'The request is too large.' });
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON request.' });
  if (err.status === 503) return res.status(503).json({ error: err.message });
  nextError(res, err);
});

// Export app for Vercel
if (require.main === module) {
  const PORT = Number(process.env.PORT || 3001);
  app.listen(PORT, () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}
module.exports = app;

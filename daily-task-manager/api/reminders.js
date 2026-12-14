const { configuredMailer } = require('./mailer');
const { query } = require('./db');

const entities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const escapeHtml = value => String(value).replace(/[&<>"']/g, character => entities[character]);

function localSchedule(now, timeZone) {
  const format = new Intl.DateTimeFormat('en-GB', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit', weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  const parts = Object.fromEntries(format.formatToParts(now).map(({ type, value }) => [type, value]));
  return { date: [parts.year, parts.month, parts.day].join('-'), time: [parts.hour, parts.minute].join(':'), monday: parts.weekday === 'Mon' };
}

async function sendDueEmails(now) {
  const sendMail = configuredMailer();
  const { rows: users } = await query('SELECT id, email, email_time, timezone FROM users WHERE email_enabled = $1', [true]);
  let sent = 0;
  let failed = 0;

  for (const user of users) {
    let claimedDate;
    let lease;
    try {
      const local = localSchedule(now, user.timezone || 'Asia/Kolkata');
      if (local.time < (user.email_time || '09:00')) continue;
      const acquiredAt = Date.now();
      lease = acquiredAt + 60_000;
      const { rows: claim } = await query('INSERT INTO email_deliveries (user_id, local_date, lease_until) VALUES ($1, $2, $3) ON CONFLICT (user_id, local_date) DO UPDATE SET lease_until = excluded.lease_until WHERE email_deliveries.complete = 0 AND email_deliveries.lease_until < $4 RETURNING local_date',
        [user.id, local.date, lease, acquiredAt]);
      if (!claim.length) continue;
      claimedDate = local.date;

      const comparison = local.monday ? '<=' : '=';
      const sql = 'SELECT title, text, date, status FROM tasks WHERE user_id = $1 AND date ' + comparison + " $2 AND status IN ('todo', 'in-progress') ORDER BY date, sort_order";
      const { rows: tasks } = await query(sql, [user.id, local.date]);
      if (!tasks.length) {
        await query('UPDATE email_deliveries SET complete = 1 WHERE user_id = $1 AND local_date = $2 AND lease_until = $3', [user.id, local.date, lease]);
        continue;
      }
      const subject = local.monday ? 'MissionChecked: Weekly pending tasks' : 'MissionChecked: Pending tasks for ' + local.date;
      const lines = tasks.map(task => {
        const title = task.title + ' (' + (task.status === 'todo' ? 'To Do' : 'In Progress') + ', ' + task.date + ')';
        const notes = (task.text || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
        return notes ? title + ': ' + notes.slice(0, 1500) : title;
      });
      await sendMail({ to: user.email, subject, text: lines.join('\n'),
        html: '<h2>' + escapeHtml(subject) + '</h2><ul>' + lines.map(line => '<li>' + escapeHtml(line) + '</li>').join('') + '</ul>' });
      await query('UPDATE email_deliveries SET complete = 1 WHERE user_id = $1 AND local_date = $2 AND lease_until = $3', [user.id, local.date, lease]);
      sent++;
    } catch (error) {
      failed++;
      console.error('Reminder delivery failed for user', user.id, error.code || error.name);
      if (claimedDate) await query('DELETE FROM email_deliveries WHERE user_id = $1 AND local_date = $2 AND lease_until = $3', [user.id, claimedDate, lease]);
    }
  }
  return { sent, failed };
}

module.exports = { sendDueEmails };

# MissionChecked

MissionChecked is a daily task board and issue tracker. It supports checklists, rich-text task descriptions, optional AI assistance, and email reminders.

## Local development

Use Node.js 22.12 or newer from the Node 22 series. From the repository root, copy `daily-task-manager/.env.example` to `daily-task-manager/.env` and set the reCAPTCHA keys for password sign-in or the Google client ID for Google sign-in.

```sh
npm --prefix daily-task-manager/api ci
npm --prefix daily-task-manager/client ci
npm --prefix daily-task-manager/api start
```

In another terminal, run `npm --prefix daily-task-manager/client run dev`. Vite proxies API requests to port 3001. Local development uses SQLite when `DATABASE_URL` is empty. To keep a local database outside the checkout, set `SQLITE_PATH` to its full path.

## Checks

```sh
npm --prefix daily-task-manager/api test
npm --prefix daily-task-manager/client run lint
npm --prefix daily-task-manager/client run build
```

The API tests use an in-memory database and stub reCAPTCHA and SMTP. They exercise sign-in, session revocation, task and subtask writes, and reminders.

## Deployment

- Set the Vercel project root to `daily-task-manager` and use Node.js 22. Install both packages and build the client with Vite. Set the build output directory to `client/dist`.
- Set `DATABASE_URL` to PostgreSQL. For password sign-in, keep the existing reCAPTCHA secret or configure a matching site key and secret. For Google sign-in, configure `GOOGLE_CLIENT_ID` and authorize the production origin in Google.
- Configure `ADMIN_EMAIL` for the admin dashboard. That user signs in with a verified Google-managed address. Keep the live deployment's existing JWT_SECRET during rollout so eligible sessions can move to cookies. Sessions issued with the old built-in fallback require sign-in. Password sign-in continues to work for the admin email without granting admin access.
- Keep the existing SMTP settings and set `CRON_SECRET` before merging. The reminder endpoint requires it. The existing Vercel daily cron works as a fallback. For reminders near users' selected times across time zones, configure a scheduler to request `GET /api/cron/email` with the cron secret as a Bearer token every five minutes.
- Users verify their email address in Settings before reminders can send. Users signing in with a verified Google-managed address are verified automatically. Existing opted-in users keep their reminders. The scheduler catches up later the same local day and retries failed deliveries. An SMTP acceptance immediately followed by a process failure can still cause a duplicate on retry.
- Set `GROQ_API_KEY` to enable AI. The AI assistant sends the text the user selects to Groq. Page analytics store route categories and optional account IDs, and keep existing analytics history.

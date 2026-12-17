# Deployment

The app needs two things: a Node.js server and a PostgreSQL 17 database. This guide covers a single server running Docker Compose, and a managed setup on Vercel with hosted Postgres.

## Environment variables

| Variable                   | Required | Description                                                                                                                                                                                                                                                        |
| -------------------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `DATABASE_URL`             | Yes      | `postgres://` or `postgresql://` connection string                                                                                                                                                                                                                 |
| `DATABASE_POOLED`          | No       | `true` when `DATABASE_URL` goes through a transaction-mode pooler (PgBouncer, or a hosted provider's pooled endpoint). Default `false`.                                                                                                                            |
| `NODE_ENV`                 | No       | `production` for deployments. The Docker image sets it.                                                                                                                                                                                                            |
| `API_KEY_RATE_LIMIT`       | No       | Requests a minute each API key may make, across every API endpoint, before a `429` with `Retry-After`. Default `1200`; `0` turns the limit off.                                                                                                                    |
| `PORT`                     | No       | Port the server listens on. Default `3000`.                                                                                                                                                                                                                        |
| `CRON_SECRET`              | No       | Turns on the [scheduled jobs](#scheduled-jobs-on-vercel) on Vercel; Vercel sends it to them. A long random value, kept secret.                                                                                                                                     |
| `GOOGLE_SITE_VERIFICATION` | No       | The code from [Google Search Console](https://search.google.com/search-console)'s HTML tag method (or the whole tag), to verify you own the site, for example to request a Safe Browsing review. Pages carry it from the next build, so redeploy after setting it. |

`npm run budget-alerts`, run on a schedule, reads its destinations from `BUDGET_ALERT_WEBHOOK_URL`, `BUDGET_ALERT_WEBHOOK_SECRET`, `BUDGET_ALERT_SLACK_WEBHOOK_URL`, and for email `BUDGET_ALERT_SMTP_URL`, `BUDGET_ALERT_EMAIL_FROM` and `BUDGET_ALERT_EMAIL_TO`; see [Budget notifications](REFERENCE.md#budget-notifications). Those destinations get the default organization's alerts only; each organization's admins choose accounts to email its alerts to on `/team`, sent from `SMTP_URL` and `EMAIL_FROM` (or the `BUDGET_ALERT_` ones), and the job runs when either kind of destination is set. With Docker Compose, a host crontab entry such as `*/15 * * * * cd /srv/ai-cost-management-and-billing && docker compose run --rm -e BUDGET_ALERT_SLACK_WEBHOOK_URL migrate npm run --silent budget-alerts` runs it every 15 minutes. Treat a Slack webhook URL as a secret, since anyone holding it can post to the channel, and the SMTP URL too, since it contains the mail account's password.

Signing up without an invitation (`/signup`) is on whenever email is set up, as below, and emails a code to confirm the address. Each sign-up gets an organization of its own. Set `SIGN_UP=off` to turn it off and keep accounts to invitations.

Password reset and sign-up emails are optional: `SMTP_URL` (such as `smtps://user:password@mail.example.com:465`) and `EMAIL_FROM`, or else the budget alerts' `BUDGET_ALERT_SMTP_URL` and `BUDGET_ALERT_EMAIL_FROM`. Without them, **Forgot your password?** says to ask an admin, who can make a reset link on `/team`. The SMTP URL contains the mail account's password, so treat it as a secret.

Single sign-on is optional: `OIDC_ISSUER`, `OIDC_CLIENT_ID`, `OIDC_CLIENT_SECRET`, `OIDC_REDIRECT_URI` and `OIDC_NAME` (see [Single sign-on](REFERENCE.md#single-sign-on)). Both URLs must use https; treat the client secret as a secret.

With `NODE_ENV=production`, the session cookie is marked `Secure`, so **signing in only works over HTTPS**, or on `http://localhost`.

## Option A: Docker Compose on one server

`docker-compose.yml` runs three services:

- **db**: Postgres 17, with data in the `pgdata` volume. It's published on `127.0.0.1:5432` only.
- **migrate**: applies pending migrations, then exits. The same image runs the `user` and `api-key` commands.
- **app**: the production server on port 3000, reachable from this machine only. It's a Next.js standalone build running as the unprivileged `node` user, and it starts only after migrations succeed.

### 1. Configure

Create a `.env` file next to `docker-compose.yml`. Compose reads it automatically, and it is never copied into the image.

```bash
POSTGRES_PASSWORD=<a long random password>
```

`openssl rand -base64 32` makes a good one. Set it before the first start: Postgres only applies the password when it creates the database.

### 2. Start

```bash
docker compose up -d --build
docker compose ps        # migrate: exited (0), app: healthy
```

### 3. Create the first account and an API key

```bash
# The password is read from standard input (12-256 characters)
docker compose run --rm -T migrate npm run --silent user -- create --email you@example.com < password.txt

# Projects are created on the dashboard; this example uses an existing slug
docker compose run --rm migrate npm run api-key -- create --project my-app --name production
```

The same commands manage accounts later: `user -- list`, `user -- reset-password --email ...` (password on standard input, as above) and `user -- revoke-sessions --email ...` to sign someone out everywhere.

The API key is printed once. Store it in your application's secrets.

### 4. Put HTTPS in front

Run a reverse proxy that terminates TLS and forwards to `localhost:3000`. With [Caddy](https://caddyserver.com), the whole configuration is:

```
costs.example.com {
	reverse_proxy localhost:3000
}
```

Compose publishes port 3000 on `127.0.0.1` only, so it isn't reachable from the network without the proxy. Rate limits for sign-in and API keys are kept per client IP, read from the last `X-Forwarded-For` entry. Caddy and nginx (with `$proxy_add_x_forwarded_for`) set it correctly. A client reaching the app directly could send its own header and dodge the per-IP limits.

The app sets its own security headers (`next.config.ts`), so the proxy doesn't need to: `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, a `Referrer-Policy` that sends no `Referer` at all from invitation, password-reset and portal links, a `Permissions-Policy`, and a `Content-Security-Policy-Report-Only` that logs in the browser console what an enforced policy would block. HTTPS-only (`Strict-Transport-Security`) is left to the proxy or host, which knows whether every subdomain serves HTTPS.

### Upgrades and backups

```bash
git pull
docker compose up -d --build   # rebuilds, applies new migrations, restarts the app

# Back up the database
docker compose exec -T db pg_dump -U cost_tracker cost_tracker > backup-$(date +%F).sql
```

## Option B: Vercel and hosted Postgres

1. **Create a database** with a hosted Postgres provider such as Neon or Supabase. Note both its **pooled** connection string and its **direct** (unpooled) one.
2. **Apply migrations** from your machine or CI, using the direct connection string:
   ```bash
   DATABASE_URL=<direct connection string> npm run db:migrate
   ```
3. **Deploy the app** to Vercel and set these environment variables:
   - `DATABASE_URL`: the **pooled** connection string. Serverless functions open many short-lived connections, and a pooler keeps them within the database's limits.
   - `DATABASE_POOLED`: `true`. Transaction-mode poolers can't keep prepared statements between transactions, so this turns them off.
4. **Create the first account and API key** from your machine, against the direct connection string:
   ```bash
   DATABASE_URL=<direct connection string> npm run --silent user -- create --email you@example.com < password.txt
   DATABASE_URL=<direct connection string> npm run api-key -- create --project my-app --name production
   ```

Run migrations before deploying a version that needs them, and keep the direct connection string out of the app's environment.

The migration that adds the monthly spend rollups (`usage_spend_rollups`) totals all existing usage once. While it does, new usage waits rather than being lost, and reads carry on; on a large usage table, run it at a quiet time. Afterwards `npm run rollup:check` should report no differences.

### Scheduled jobs on Vercel

`vercel.json` has Vercel Cron call two endpoints every day, on the production deployment:

| Job                         | When (UTC) | What it does                                                                                                                         |
| --------------------------- | ---------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `/api/cron/budget-alerts`   | 08:00      | Budget, forecast and spike notifications, and customers nearing their plan's usage limit, each once, as `npm run budget-alerts` does |
| `/api/cron/monthly-charges` | 03:00      | Charges last month to every customer on a plan, once, then applies credit, as `npm run billing -- charge` does                       |

They're off until you set `CRON_SECRET` in the project's environment variables (type **Secret**, Production) to a long random value, and redeploy. Vercel then sends it as `Authorization: Bearer …`, and requests without it are refused. Budget alerts also need a `BUDGET_ALERT_*` destination in the same place. Changes the jobs make are audited as "scheduled job"; invoicing through Stripe stays a step you take.

Monthly charges run daily, not just on the 1st, so a customer held back by unpriced usage is charged once that usage is priced; every other day changes nothing. Vercel's Hobby plan runs each job at most once a day, somewhere within its hour. On a paid plan, budget alerts can run more often: change their `schedule` in `vercel.json`, e.g. `*/15 * * * *`. Circuit breaker alerts don't wait for the job: each is sent as soon as its breaker opens, and the job only retries ones that failed.

## A public demo

To show the app with realistic data, load the demo set after seeding prices. On a production deployment it needs an explicit flag:

```bash
npm run db:seed
npm run db:demo -- --allow-production          # or: docker compose run --rm migrate npm run db:demo -- --allow-production
```

Re-run it to refresh the data (budgets follow the current month), and remove it with `npm run db:demo -- --remove`. Use a separate database for a public demo, not one holding real usage.

## Production checklist

- [ ] HTTPS in front of the app, so session cookies are sent
- [ ] A strong, unique database password; Postgres not reachable from the internet
- [ ] Migrations applied for the version being deployed
- [ ] Database backups scheduled and a restore tested
- [ ] `npm run db:seed` **not** run against production (it refuses when `NODE_ENV=production`)
- [ ] API keys stored as secrets, and revoked with `npm run api-key -- revoke <prefix>` when no longer needed
- [ ] The app reached only through the proxy, so rate limits see real client IPs

# OpsWatch

Incident management for DevOps teams: declare and work incidents together in real time,
take alerts from monitoring tools, keep on-call rotations, and escalate automatically when
nobody acknowledges a page.

Built with the MERN stack in TypeScript: MongoDB, Express, React and Node.js.

## Features

- **Incidents**: declare, acknowledge, investigate and resolve, with a severity (SEV1–SEV4),
  assignees, affected services, a timeline of every change and note, and a postmortem.
- **Live updates**: every signed-in browser sees new incidents, status changes and timeline
  entries as they happen (socket.io), with no polling.
- **Alert ingestion**: webhooks for Prometheus Alertmanager and a signed generic JSON format.
  Repeats of the same alert attach to the open incident instead of opening another.
- **On-call schedules**: rotations with shift length and overrides, one per team, and an
  "on call now" view.
- **Escalation**: a new incident pages whoever is on call; if nobody acknowledges it, the
  team's escalation policy pages the next person after each step's delay (Agenda jobs).
  Responders can also escalate by hand.
- **Teams and services**: teams own services and incidents. Members are viewers, responders
  or owners.
- **Accounts**: email and password sign-in, admin user management, and an audit log of
  security-relevant changes.

## Architecture

```
ops-watch/
├── packages/shared   zod schemas, DTO types and constants used by both API and web
├── apps/api          Express 5 API, socket.io gateway, Agenda jobs (MongoDB via Mongoose 9)
└── apps/web          React 19 + Vite 7 single-page app (Tailwind 4, TanStack Query, React Router 7)
```

An npm workspaces monorepo. Request and response shapes live once, in `packages/shared`:
the API validates input with those schemas, and the web app validates forms with the same
ones before sending.

**API** (`apps/api/src`)

- `modules/<area>/`: routes → controller → service → Mongoose model, one folder per area:
  auth, users, teams, services, incidents, postmortems, oncall, alerts and audit.
- `realtime/`: the socket.io gateway. Each browser joins `org` (incident list updates),
  `user:<id>` (personal pages) and, while viewing one, `incident:<id>` (timeline entries).
- `jobs/`: Agenda escalation jobs, stored in the `jobs` collection.
- `middleware/`: authentication, role checks, validation and rate limits.
- Errors are always `{ "error": { "code", "message", "details", "requestId" } }`.

**Authentication**

- Access tokens are JWTs (HS256, 15 minutes), kept in memory by the browser.
- Refresh tokens are random values in an httpOnly, SameSite=Strict cookie scoped to
  `/api/v1/auth`. Only a hash is stored. They rotate on every use, and reuse of a rotated
  token revokes the whole session family.
- Every request re-reads the user, so deactivating someone takes effect at once and also
  closes their live connections.

## Getting started

### Requirements

- Node.js 22.12 or newer (`.nvmrc` says 22)
- MongoDB 7 or newer: a local install, or Docker for the bundled `docker-compose.yml`

### Setup

```bash
npm install
cp .env.example .env           # then fill it in, see below
docker compose up -d           # MongoDB on 127.0.0.1:27017 (skip if you run MongoDB yourself)
npm run seed:admin -w @opswatch/api
npm run dev                    # API on http://localhost:4000, web on http://localhost:5173
```

Sign in with the `SEED_ADMIN_EMAIL` and `SEED_ADMIN_PASSWORD` you set.

If an account with that email already exists and is not an admin, the seed script stops.
`npm run seed:admin -w @opswatch/api -- --promote-existing` makes it an admin, sets its
password to `SEED_ADMIN_PASSWORD` and signs it out everywhere.

To try it out:

1. Create a team.
2. Add a service to the team.
3. Create an on-call schedule with an escalation step.
4. Send an alert (see [Alert webhooks](#alert-webhooks)).

### Environment variables

All of these go in `.env` at the repository root. `.env.example` lists every one; never
commit `.env`.

| Variable                                                     | Default                              | Purpose                                                                       |
| ------------------------------------------------------------ | ------------------------------------ | ----------------------------------------------------------------------------- |
| `NODE_ENV`                                                   | `development`                        | `production` refuses the example secrets.                                     |
| `PORT`                                                       | `4000`                               | API port.                                                                     |
| `LOG_LEVEL`                                                  | `info`                               | pino log level.                                                               |
| `MONGODB_URI`                                                | `mongodb://localhost:27017/opswatch` | Database connection.                                                          |
| `JWT_ACCESS_SECRET`                                          | (required)                           | At least 32 random characters; signs access tokens.                           |
| `ACCESS_TOKEN_TTL`                                           | `15m`                                | Access token lifetime (`s`, `m`, `h` or `d`).                                 |
| `REFRESH_TOKEN_TTL_DAYS`                                     | `7`                                  | Session lifetime.                                                             |
| `CORS_ORIGINS`                                               | `http://localhost:5173`              | Comma-separated browser origins allowed to call the API.                      |
| `TRUST_PROXY`                                                | `0`                                  | Number of reverse proxies in front of the API (see Security).                 |
| `REGISTRATION_MODE`                                          | `open`                               | `open`, `domain` or `closed` (see Security).                                  |
| `REGISTRATION_DOMAINS`                                       | (empty)                              | Comma-separated email domains, for `domain` mode.                             |
| `WEBHOOK_SECRET_GENERIC`                                     | (unset)                              | At least 32 characters; unset means the generic webhook accepts nothing.      |
| `WEBHOOK_SECRET_ALERTMANAGER`                                | (unset)                              | At least 32 characters; unset means the Alertmanager webhook accepts nothing. |
| `SEED_ADMIN_NAME`, `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD` | (none)                               | Used only by the seed script.                                                 |
| `VITE_API_URL`                                               | `http://localhost:4000`              | Where the web app finds the API.                                              |

Generate secrets with:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

### Scripts

| Command                                                 | What it does                             |
| ------------------------------------------------------- | ---------------------------------------- |
| `npm run dev`                                           | API (tsx watch) and web (Vite) together. |
| `npm run build`                                         | Builds the API (tsup) and the web app.   |
| `npm start -w @opswatch/api`                            | Runs the built API.                      |
| `npm test`                                              | All tests: shared, API and web.          |
| `npm run typecheck` / `npm run lint` / `npm run format` | Static checks.                           |

## Using the API

Base URL `/api/v1`. Every route except auth and webhooks needs
`Authorization: Bearer <access token>`. List endpoints take `page` and `limit`.
`GET /health` reports liveness; `GET /ready` returns 503 until MongoDB is connected.

| Area        | Endpoints                                                                                                                                                                                                                                                                     |
| ----------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Auth        | `POST /auth/register`, `POST /auth/login`, `POST /auth/refresh`, `POST /auth/logout`, `GET /auth/me`                                                                                                                                                                          |
| Users       | `GET /users`, `GET /users/:id`; admins: `POST /users`, `PATCH /users/:id` (role, deactivate)                                                                                                                                                                                  |
| Teams       | `GET/POST /teams`, `GET/PATCH/DELETE /teams/:id`, `POST /teams/:id/members`, `PATCH/DELETE /teams/:id/members/:userId`                                                                                                                                                        |
| Services    | `GET/POST /services`, `GET/PATCH/DELETE /services/:id`                                                                                                                                                                                                                        |
| Incidents   | `GET/POST /incidents`, `GET /incidents/summary`, `GET/PATCH /incidents/:id`, `PATCH /incidents/:id/status`, `POST /incidents/:id/acknowledge`, `POST /incidents/:id/resolve`, `POST /incidents/:id/escalate`, `GET/POST /incidents/:id/timeline`, `GET /incidents/:id/alerts` |
| Postmortems | `GET/PUT/PATCH /incidents/:id/postmortem`                                                                                                                                                                                                                                     |
| On-call     | `GET /oncall/current?team=<id>`, `GET/POST /oncall/schedules`, `GET/PATCH/DELETE /oncall/schedules/:id`                                                                                                                                                                       |
| Audit log   | `GET /audit-logs` (admins)                                                                                                                                                                                                                                                    |
| Webhooks    | `POST /integrations/generic/webhook`, `POST /integrations/alertmanager/webhook`                                                                                                                                                                                               |

**Who can do what**

| Action                                              | Who                                       |
| --------------------------------------------------- | ----------------------------------------- |
| Declare an incident                                 | Any signed-in user, for any team.         |
| Change an incident (status, details, notes)         | Responders and owners of its team.        |
| Manage team members, services and on-call schedules | Team owners.                              |
| Manage users and read the audit log                 | Admins, who can also do everything above. |

**Incident lifecycle**

- Statuses: `triggered` → `acknowledged` → `investigating` / `identified` / `monitoring` → `resolved`.
- Any open status can move to any other, but nothing returns to `triggered`, and `resolved`
  is final.
- Leaving `triggered` stops escalation.

**Live events (socket.io)**

- Connect with `io(API_URL, { auth: { token: <access token> } })`.
- The server sends `incident:created`, `incident:updated`, `timeline:added`,
  `alert:received` and `escalation:notice` (only to the person being paged).
- The client sends `incident:join` and `incident:leave` to follow one incident's timeline.

## Alert webhooks

Every alert names an OpsWatch service, matched by name without regard to case. That
service's team gets the incident. If any alert in a delivery names an unknown service,
the whole delivery is refused with 422 and nothing in it is processed.

A firing alert opens an incident, or attaches to the one already open for the same alert.
A resolved alert is noted on the timeline; people decide when the incident is resolved.

### Generic JSON (signed)

```json
{
  "dedupKey": "checkout-5xx",
  "title": "Checkout 5xx above 5%",
  "severity": "SEV1",
  "service": "checkout-api",
  "status": "firing",
  "description": "optional"
}
```

| Field                             | Default  |
| --------------------------------- | -------- |
| `severity`                        | `SEV3`   |
| `status` (`firing` or `resolved`) | `firing` |

The sender signs `<unix seconds>.<exact body>` with HMAC-SHA256 using
`WEBHOOK_SECRET_GENERIC`:

```bash
SECRET='your WEBHOOK_SECRET_GENERIC'
BODY='{"dedupKey":"checkout-5xx","title":"Checkout 5xx above 5%","severity":"SEV1","service":"checkout-api"}'
TS=$(date +%s)
SIG=$(printf '%s.%s' "$TS" "$BODY" | openssl dgst -sha256 -hmac "$SECRET" | sed 's/^.* //')
curl -X POST http://localhost:4000/api/v1/integrations/generic/webhook \
  -H 'Content-Type: application/json' \
  -H "X-OpsWatch-Timestamp: $TS" \
  -H "X-OpsWatch-Signature: sha256=$SIG" \
  --data "$BODY"
```

A request is refused with 401 when its timestamp is more than 5 minutes off, or when the
same signature has been used before. Sign each delivery afresh. A delivery that failed (for
example with 422) can be retried with the same signature.

### Prometheus Alertmanager

Alertmanager sends a bearer token; it cannot sign requests. Give each alert a `service`
label naming an OpsWatch service. The `severity` label maps as follows:

| `severity` label                              | OpsWatch severity |
| --------------------------------------------- | ----------------- |
| `critical`, `page`, `sev1`                    | SEV1              |
| `high`, `major`, `error`, `sev2`              | SEV2              |
| `warning`, `medium`, `sev3`, or anything else | SEV3              |
| `info`, `low`, `sev4`                         | SEV4              |

```yaml
receivers:
  - name: opswatch
    webhook_configs:
      - url: https://opswatch.example.com/api/v1/integrations/alertmanager/webhook
        max_alerts: 100 # OpsWatch refuses larger deliveries
        send_resolved: true
        http_config:
          authorization:
            type: Bearer
            credentials: <WEBHOOK_SECRET_ALERTMANAGER>
```

Use HTTPS outside a local machine, so the token cannot be read in transit.

## Security notes

- **Registration**
  - `REGISTRATION_MODE=open` (the default, for local demos) lets anyone who can reach the
    API create an account and declare incidents. That is risky anywhere the API is exposed.
  - Use `domain` with `REGISTRATION_DOMAINS`, or `closed`, where admins create accounts.
  - New accounts are always plain members.
  - Sign-up can still reveal that an email is taken (409 instead of 201), though the
    message does not say so. Closing that fully needs email verification, which is not
    built yet.
- **Passwords**
  - 10–72 bytes with a letter and a number, hashed with bcrypt. 72 bytes is bcrypt's limit.
  - Failed logins are limited per IP (20 per 15 minutes, together with registration) and
    per email (10 failures per 15 minutes). Someone can therefore block an account's
    logins for 15 minutes on purpose; its existing sessions keep working.
- **`TRUST_PROXY`**
  - Rate limits key on the client IP. Behind a reverse proxy, set this to the number of
    proxies, or every client shares the proxy's limit.
  - Never set it higher than the real count: clients could then choose their own IP with
    `X-Forwarded-For`.
- **Live connections** close when the token that opened them expires, on logout and on
  deactivation. The browser refreshes its token and reconnects only while the session is
  still valid.
- **Webhooks**
  - Secrets must be at least 32 characters.
  - Comparisons are constant-time.
  - Signed requests expire after 5 minutes and are accepted once.
  - Deliveries are limited to 120 per minute per IP, and to 100 alerts each for Alertmanager.
- **MongoDB in `docker-compose.yml`** has no authentication and listens on 127.0.0.1 only.
  Use an authenticated database for anything beyond local development.
- **Production** (`NODE_ENV=production`)
  - The API refuses to start with the example secrets.
  - The refresh cookie is sent over HTTPS only.

## Testing

```bash
npm test
```

| Workspace         | What the tests cover                                                                                                                                                                                                                                                                                                                     |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `packages/shared` | Schemas and the incident lifecycle.                                                                                                                                                                                                                                                                                                      |
| `apps/api`        | Vitest and Supertest against a real in-memory MongoDB (mongodb-memory-server, downloaded on the first run). Covers auth, permissions, incidents, timeline, postmortems, on-call rotation maths, webhook signing and replay, alert dedup under concurrent deliveries, escalation (including a real Agenda run) and the socket.io gateway. |
| `apps/web`        | Vitest with jsdom and Testing Library, for pages, forms and the live-update provider.                                                                                                                                                                                                                                                    |

If a first run times out while MongoDB downloads, run it again.

## Known limitations

- No email verification or password reset.
- No notifications outside the app (email, SMS or push). Pages appear only in an open
  browser.
- One on-call schedule per team.
- Every signed-in user can see every incident.

# eGeez Classroom: local development

How to run and test the classroom work on one machine. The plan and the
milestone order live in `CLAUDE_CLASSROOM_BUILD_GUIDE.md` (repo root).

Nothing here deploys anything. The classroom is **off by default**; it needs
both a build with `VITE_API_URL` and the server flag `classroom.enabled`.

## Safety rules for local work

- Stripe **test mode only** (`sk_test_...`, `pk_test_...`). Never a live key.
- Never commit `.env` files, keys, tokens or connection strings.
- Only fake data: `@easygeez.com` demo addresses, "Demo Kid A/B". Never a real
  child's name or a real parent's email in seeds, tests, fixtures or
  screenshots.
- No AWS resources are created or changed from a dev machine.

## 1. Run the API

```bash
cd api
npm install
ALLOW_EPHEMERAL_JWT_SECRET=1 npm start        # :8788, in-memory store
npm test                                      # node:test + supertest, no services
```

The in-memory store resets on every restart. `index.js` refuses to boot
without `JWT_SECRET` unless `ALLOW_EPHEMERAL_JWT_SECRET=1` is set.

Check it:

```bash
curl localhost:8788/healthz
curl localhost:8788/api/classroom/config
```

### Local MongoDB (optional, for the mongoose path)

```bash
docker run -d --name egeez-mongo -p 27017:27017 mongo:7
cd api
MONGO_URI="mongodb://localhost:27017/egeez_dev" ALLOW_EPHEMERAL_JWT_SECRET=1 npm start
TEST_MONGO_URI="mongodb://localhost:27017/egeez_smoke" npm test
```

`TEST_MONGO_URI` must be a throwaway database: the smoke test drops it when it
finishes. Without Docker, develop on the in-memory store and say in the pull
request that the Mongo smoke test was not run.

## 2. Run the app and the website

```bash
npm install
VITE_API_URL=http://localhost:8788 npm run dev          # app

cd website && npm install
VITE_API_URL=http://localhost:8788 npm run dev          # website
```

Without `VITE_API_URL` the app stays fully offline, exactly as it ships today.

## 3. Classroom config

Environment variables (all optional, placeholders in `api/.env.example`):

| Variable | Use |
| --- | --- |
| `CLASSROOM_ENABLED` | `1`/`true` or `0`/`false`. Unset: the stored app config decides, and that defaults to off. Any other word stops `index.js` at boot; on Lambda (`lambda.js`) it fails the invocation instead. |
| `APP_CONFIG_DEFAULTS` | JSON object of app-config keys (below). Malformed JSON stops `index.js` at boot; on Lambda (`lambda.js`) it fails the invocation instead. |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_CONNECT_CLIENT_ID` | Stripe, test mode only. Read into `config.js`; no code uses them before Milestone 7. |
| `SES_FROM` | Sender for classroom emails. Unset: emails log to the console. |
| `REFRESH_COOKIE_DOMAIN` | Cookie domain for the refresh token (Milestone 1). |

App config lives in the `appconfig` collection (`api/appConfigStore.js`), one
`{ key, value }` row per setting:

| Key | Default | Allowed |
| --- | --- | --- |
| `classroom.enabled` | `false` | boolean |
| `meetings.allowedHosts` | `["zoom.us", "meet.google.com"]` | up to 20 bare host names |
| `join.opensMinutesBefore` | `10` | whole number, 0 to 120 |
| `join.closesAtEnd` | `true` | boolean |
| `billing.graceDays` | `7` | whole number, 0 to 60 |

Order of precedence: built-in defaults, then the two environment variables,
then stored rows. Unknown keys and invalid values are dropped on read and
rejected on write.

Turn the classroom on for a local run:

```bash
CLASSROOM_ENABLED=1 ALLOW_EPHEMERAL_JWT_SECRET=1 npm start
```

`GET /api/classroom/config` is public and returns only what the app needs
before sign-in:

```json
{
  "classroomEnabled": false,
  "meetingProviders": [
    { "id": "zoom", "label": "Zoom" },
    { "id": "meet", "label": "Google Meet" },
    { "id": "other", "label": "Online class" }
  ],
  "join": { "opensMinutesBefore": 10 },
  "serverNow": "2027-01-09T16:42:10Z"
}
```

The allowed hosts, billing settings and every secret stay on the server.

## 4. Seed and test data

Classroom seed data arrives with the milestones that need it. The rules:

- Clearly fake records: academy "DEMO Academy (fake data)", teachers such as
  `teacher.demo@easygeez.com`, parents such as `parent1.demo@easygeez.com`,
  kids "Demo Kid A/B".
- Every seeded record carries `demo: true`.
- The seed refuses to run when `NODE_ENV=production` unless
  `ALLOW_DEMO_SEED=1` is set. The existing `npm run seed` already needs
  `SEED_CONFIRM=yes`.

## 5. Stripe test mode (from Milestone 7)

```bash
stripe login
stripe listen --forward-to localhost:8788/api/billing/stripe/webhook
# copy the printed whsec_... into api/.env as STRIPE_WEBHOOK_SECRET (never commit)
stripe trigger checkout.session.completed
```

Test cards: `4242 4242 4242 4242` (success), `4000 0000 0000 0341` (attaches,
fails on charge), `4000 0000 0000 9995` (declined).

API tests never call Stripe over the network: they inject a fake Stripe client
and sign fake webhook payloads with the test webhook secret.

## 6. Lambda entry

`api/lambda.js` wraps the same Express app with `serverless-http` for a later
move to AWS Lambda behind CloudFront at `/api/*`. It is not deployed and no
workflow references it. `api/__tests__/lambda.test.js` invokes the handler
with a Function URL style event.

## 7. Tests to run before a pull request

```bash
cd api && npm test                 # API
npm test -- --run                  # app (Vitest)
npm run lint
npm run e2e                        # Playwright, see e2e/README.md

# Optional: include the Mongo smoke test, which also covers the
# mongoose branch of appConfigStore.js (throwaway database):
cd api && TEST_MONGO_URI="mongodb://localhost:27017/egeez_smoke" npm test
```

CI runs all of these on every pull request: root lint, Vitest and build, the
Playwright smoke test, and the API suite twice (in-memory, then with the Mongo
smoke test against a MongoDB 7 service).

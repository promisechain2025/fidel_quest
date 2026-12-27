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
| `CLASSROOM_ENABLED` | `1`/`true` or `0`/`false`. Unset: the stored app config decides, and that defaults to off. Any other word is refused when `config.js` loads: `index.js` stops at boot, and on Lambda (`api/lambda.js`) the first invocation and every cold start fail. |
| `APP_CONFIG_DEFAULTS` | JSON object of app-config keys (below). Malformed JSON is refused the same way: `index.js` stops at boot, and on Lambda the first invocation and every cold start fail. |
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
then stored rows. One exception, as an emergency off switch: an explicit
`CLASSROOM_ENABLED=0` always wins, even over a stored "on". Unknown keys and
invalid values are dropped on read and rejected on write.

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
cd api && npm test                 # API (add TEST_MONGO_URI for the Mongo smoke test)
npm test -- --run                  # app (Vitest)
npm run lint
npm run e2e                        # Playwright, see e2e/README.md
```

## 5. Slice 1: parent accounts, kid profiles, today's class

Everything below is off unless the build has `VITE_API_URL` **and** the server
has `classroom.enabled`. With either missing, the app and the website look and
behave exactly as before, and the new API routes answer 404.

### One command: a demo API with fake data

```bash
cd api && npm install
npm run dev:classroom        # in-memory, classroom ON, demo data seeded
```

It prints the demo sign-ins and a one-time device code. All of it is fake and
marked `demo: true`:

| Who | Sign in | Has |
| --- | --- | --- |
| Demo parent | `demoparent` or `parent1.demo@easygeez.com` | Demo Kid A (in the demo class), Demo Kid B (no class) |
| Demo parent 2 | `demoparent2` | no children (empty state) |
| Demo teacher | `teacher.demo@easygeez.com` | class "DEMO Saturday Beginners", a Saturday session, a made-up Meet link |

Password for all three: `demo-password-2027` (override with `DEMO_PASSWORD`).
`dev:classroom` refuses to start when `MONGO_URI` is set, and it clears the
rate-limit counters every two seconds so the end-to-end suite can sign in
repeatedly. To seed a dev database instead: `npm run seed:classroom`
(refuses when `NODE_ENV=production` unless `ALLOW_DEMO_SEED=1`).

Then run the app and the website against it (section 2) and open:

- Website: `http://localhost:5173/parent` - sign in, add / edit / remove a
  child, open a child for progress, classes, schedule and the class link.
- App: Backpack > Grown-Ups > Practice report > "Set up by a parent on
  easygeez.com?" - type the one-time code. The home screen then shows the
  "today's class" card for that child profile.
  The box is there whether or not the profile already shares with a class
  from a teacher's class code; typing the parent code moves the profile to
  the parent's seat, with no need to stop sharing first.

### What the API adds

Parent (Bearer token, own children only; another parent's child is a 404):

| Route | Use |
| --- | --- |
| `POST /api/auth/login` `{login, password}` | `login` is a username or an email. `{email, password}` still works. |
| `POST /api/auth/register` | optional `username`; `PUT /api/auth/username` sets one later. |
| `POST/PATCH/DELETE /api/children[/:id]` | kid profile: `name` (up to 40 characters, the same limit as the website form; class rosters show the first 16), `avatar`, `ageBand`. Nothing else is stored about a child. |
| `GET /api/classroom/parents/kids[/:id]` | list; one child with classes, next class, class link, this week, progress. |
| `POST /api/classroom/parents/kids/:id/classes` `{code}` | take a seat in a teacher's class; returns a one-time device code. |
| `POST .../classes/:code/link-code` | new one-time device code (the old one stops working). |
| `DELETE .../classes/:code` | leave the class. |

Child device (no account; the student token from the one-time code):

| Route | Use |
| --- | --- |
| `POST /api/classroom/link` `{code}` | trade the one-time code for a student token. Single use, 7 days. |
| `GET /api/classroom/me/today` | next class. The class link is only in the answer while Join is open. |

`GET /api/classroom/config` also returns `meetingHosts` (host names only). The
app and the website refuse to open a class link on any other host, on top of
the server's own check when a teacher saves the link.

Teacher (Bearer token, own classes only). There is no teacher screen for these
yet; they are set through the API:

| Route | Use |
| --- | --- |
| `GET /api/classroom/classes/:code` | schedule + link |
| `POST/DELETE /api/classroom/classes/:code/sessions[/:id]` | one-off or weekly sessions, with an IANA time zone |
| `PUT/DELETE /api/classroom/classes/:code/meeting` `{provider, joinUrl}` | `https` only, host must be in `meetings.allowedHosts` |

Join opens `join.opensMinutesBefore` minutes before the start and closes at the
end (`join.closesAtEnd`), on the server's clock.

### Privacy

- A child profile is a first name or nickname, an avatar and an optional age
  band. No child email, phone, birthday, audio, location or face data. The only photo is the optional student photo below.
- Parent actions on kid data go to the `auditlog` collection
  (`api/auditStore.js`): who, what, which child, when, and field *names* only,
  never values. The caller's address is stored as a keyed hash.

### Tests

```bash
cd api && npm test                    # API (add TEST_MONGO_URI for the Mongo smoke)
npm test -- --run                     # app + website screens (vitest)
npm run e2e:classroom                 # browser: parent site + kid card, classroom ON
E2E_SHOTS=docs/pr-classroom-m1-screenshots npm run e2e:classroom   # also write screenshots
```

`e2e:classroom` starts the demo API, the app and the website itself
(`e2e/classroom.config.js`); it needs `npm ci` in `api/` and `website/` too.

## 8. Optional student photos

A parent may add one photo of their child so the teacher can tell the
children apart. It is off by default.

**Switches.** The photo routes answer 404 unless the build has
`VITE_API_URL`, `classroom.enabled` is on and `classroom.studentPhotos`
(app config, default `false`) is on. `GET /api/classroom/config` returns
`studentPhotos: true` only when both server flags are on. The local demo
server (`npm run dev:classroom`) turns photos on for itself only.

**Who can do what.**

| Action | Who |
| --- | --- |
| Add, replace, remove | Only the signed-in parent who owns the child profile, from `/parent`. Adding or replacing needs the consent box; the consent time is stored. |
| See | That parent, and the teacher of a class the child is enrolled in (the teacher dashboard roster). |
| Never | Other parents, teachers of other classes, the child's device or the kids' app, signed-out visitors. |

Another family's child answers 404, the same as a missing one.

**Processing.** JPEG, PNG, WebP and HEIC. The browser first shrinks the photo (canvas to JPEG, at most 1024 px on the long side, quality 0.85; a HEIC the browser cannot decode is sent as it is), so normal phone photos stay well under the limit. The server accepts up to 4 MB, which stays under the roughly 4.4 MB that fits in Lambda's 6 MB request once a binary body is base64 encoded. The server checks the
magic bytes, applies the EXIF orientation, crops to a 512 px square and
re-encodes as JPEG, which drops EXIF, GPS and other metadata. Other types
get "Please choose a photo in JPEG, PNG, WebP or HEIC format."

**Serving.** Photos are read only through the API with the caller's
sign-in token (`Cache-Control: private, no-store`). No public or signed URL
is handed out. The website fetches them with `fetch` and shows them from an
object URL.

**Storage** (`api/photoStorage.js`), picked by environment:

| Setting | Storage |
| --- | --- |
| `PHOTO_BUCKET` (+ `PHOTO_PREFIX`, default `student-photos`; `PHOTO_S3_REGION`/`AWS_REGION`; `PHOTO_S3_ENDPOINT` for S3-compatible servers) | Private S3 bucket/prefix, SigV4, SSE-S3, no ACL. |
| `PHOTO_DIR` | Local folder (development). |
| `MONGO_URI` set | GridFS in the API database (`kidphotos.files` / `kidphotos.chunks`). |
| none | Memory (tests, demo server). |

The photo record (child id, parent id, storage key, consent time) is in the
`kidphotos` collection. Removing a photo deletes the stored object; deleting
the child profile deletes the photo too. Photo actions are audited
(`kid.photo.add`, `kid.photo.replace`, `kid.photo.remove`) with ids only.

**Production setup (needs the owner's GO; nothing is created by this code):**
a private bucket (Block Public Access on, default encryption on) or a
prefix in an existing private bucket, and permission for the API's role to
`s3:PutObject`, `s3:GetObject` and `s3:DeleteObject` on
`arn:aws:s3:::<bucket>/<prefix>/*` only. Set `PHOTO_BUCKET` and
`PHOTO_PREFIX` on the API. GridFS needs no AWS change.

**Limits.** Lambda caps a request at 6 MB, and binary bodies arrive base64
encoded (about 4.4 MB of file). Behind Lambda, uploads over that size are
refused by the platform before the API sees them. The browser shrinks
photos before upload and the server limit is 4 MB, so this only matters
for a file the browser could not shrink (for example a very large HEIC).
Anything over the limit gets "That photo is too large. Try a smaller one.

## Parent account recovery, export and deletion

All behind `classroom.enabled` (404 while it is off):

- `POST /api/auth/forgot {email}` always answers the same 200 message. If the
  address has an account, it emails `/parent#reset=<token>`. The token is 32
  random bytes, stored only as SHA-256, single use, valid 30 minutes; a new
  request replaces the older link. Limited to 5 requests per 15 minutes per
  address. Mail uses the existing mailer (`EMAIL_USER`/`EMAIL_PASS`); with no
  SMTP set it is logged to the console (dev only).
- `POST /api/auth/reset {token, password}` sets the new password and marks
  the email verified.
  It also signs out every session opened before the reset (tokens carry a
  session version; older ones answer 401). A deleted account's tokens stop
  working too.
- `GET /api/auth/export` downloads the signed-in parent's data as JSON.
- `DELETE /api/auth/account {password}` deletes a parent account with its
  children, class seats, roster rows, link codes, photos (GridFS, S3 or
  folder), progress, intros, reviews and reset tokens.
  The audit-log rows tied to the parent (their actions, rows about their
  account and rows about their children) are deleted as well.

While the classroom is on, parent write actions (children, snapshots,
username, class seats, link codes, photos) need a confirmed email, like
teacher actions.

## Rate limits and TRUST_PROXY

With `MONGO_URI` set, rate-limit counters are kept in the `ratelimits`
collection (TTL index on `resetAt`), so all Lambda containers share one
budget. Without it (dev, tests) they are in memory. If the database call
fails, the container falls back to its own in-memory counters.

`TRUST_PROXY` decides which address a limit is counted against:

- Unset (default): trust no proxy; `req.ip` is the direct peer. Safe when
  clients reach the API directly.
- Behind exactly one proxy (CloudFront/API Gateway, nginx, Fly): set
  `TRUST_PROXY=1`, so the client address comes from `X-Forwarded-For`.
- If it is unset behind a proxy, every caller shares the proxy's address and
  one busy client can exhaust the limit for everyone. If it is set with no
  proxy in front, a client can send its own `X-Forwarded-For` and get a fresh
  budget on every request.

## Seat approval and class consent

When a parent joins a child to a class, the seat starts as `pending` and the
parent's consent is stored on the seat (`consentVersion`, currently
`2026-12-class-1`, and `consentAt`). While a seat is pending or declined the
family gets no device code (the link-code route answers 409) and the class
link is left out of the parent's class card and the child's today view; the
teacher does not see that child's photo. The teacher approves or declines
from the "Waiting for your approval" card on the class view:

| Route | Does |
| --- | --- |
| `GET /api/classroom/classes/:code/seats` | `{seats:[{studentId, name, seat, consentAt}]}` for the class owner |
| `POST /api/classroom/classes/:code/seats/:studentId/approve` | seat becomes `active`; the family can see the class link and make a device code |
| `POST /api/classroom/classes/:code/seats/:studentId/decline` | seat becomes `declined`; the family can ask again, which puts it back to `pending` |

Seats that existed before this change, and the seeded demo seats, stay
`active`. All of this sits behind `classroom.enabled`.

The photo consent version stored with each new photo is
`2026-12-photo-2`, matching the consent wording added in this review.

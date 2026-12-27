# eGeez — hub API

The backend for the eGeez learning-hub **website** (`../website`): accounts and
the three public forms. It is separate from `../server` (the zero-dependency,
no-PII analytics/OG service) on purpose — this one holds accounts, so it has a
database and secrets.

## What it does

- **Accounts base** — `POST /api/auth/register`, `POST /api/auth/login`,
  `GET /api/auth/me` (Bearer JWT, scrypt password hashing, roles `parent` | `teacher`). The
  foundation the teacher directory and booking will build on.
- **Teacher applications** — `POST /api/teachers/apply`
- **Language waitlist** — `POST /api/waitlist` (defaults to `ti` Tigrinya)
- **Contact** — `POST /api/contact`
- Each submission is stored and (when SMTP is configured) emailed to you.
- **Owner lists** — `GET /api/admin/{teachers|waitlist|contact}` with
  `x-admin-token: $ADMIN_TOKEN`; `GET /admin` is a single-file owner panel
  (approve teachers into the public `GET /api/teachers` directory).
- **Child profiles + progress snapshots** — parent-scoped, JWT-gated:
  `GET/POST /api/children`, `DELETE /api/children/:id`,
  `POST/GET /api/children/:id/snapshots` (one per child per day; stores
  only dated learning counts + the 33-family mask a parent explicitly
  saves from a Progress Card - the app itself never uploads).

## Run

```bash
cd api
npm install
npm start        # :8788; in-memory store until MONGO_URI is set
npm test         # node --test + supertest (no services needed)
```

Copy `.env.example` to `.env` for production: MongoDB Atlas URI, a real
`JWT_SECRET`, gmail app password for notifications, an `ADMIN_TOKEN`, and the
website origin in `CORS_ORIGIN`.

## Classroom (in progress, off by default)

`GET /api/classroom/config` returns public classroom flags from the app
config (`appConfigStore.js`, the `appconfig` collection). `lambda.js` wraps
the app for AWS Lambda and is not deployed. Local setup:
`../docs/classroom-dev.md`.

Slice 1 (parent accounts with username sign-in, parent-managed kid
profiles, class seats, a one-time device code, the class schedule and
meeting link, and an audit log) lives in `routes/classroom.js`,
`classroomStore.js`, `classroomService.js`, `schedule.js`, `kidProfile.js`
and `auditStore.js`. Every `/api/classroom/*` route except `config` answers
404 while `classroom.enabled` is off. `npm run dev:classroom` starts an
in-memory demo server with fake data; the route table is in
`../docs/classroom-dev.md` section 5.

## Payments

None. eGeez is paid upfront ($12.99 in the App Store and Google Play, no
in-app purchases), so this API sells nothing: the old Stripe Checkout routes
(`/api/pay/*`, EGZ/FAM code minting) were removed in 1.3.0. The `Order`
model in `store.js` is kept only so historical order records stay readable.

## Design notes

- `store.js` is the only file that knows about persistence: Mongo (mongoose)
  when `MONGO_URI` is set, in-memory otherwise — dev and CI need zero services.
- Middleware (`middleware.js`) is trimmed from `PROMISECHAIN_BE`: Bearer-JWT
  auth, shared-secret admin gate, fixed-window rate limits (Mongo-backed and shared across Lambda containers when MONGO_URI is set)
  (auth 10 / forms 20 per 15 min per IP).
- Email (`mailer.js`) follows the PROMISECHAIN_BE gmail-service transporter;
  failures never fail the request.
- The **app never talks to this API** — it stays fully offline. Only the
  website does.

## Next phases (designed-for, not built)

Teacher profiles + directory (approve an application → public profile),
booking/scheduling, parent dashboards. All hang off the existing `User` model
and admin gate.

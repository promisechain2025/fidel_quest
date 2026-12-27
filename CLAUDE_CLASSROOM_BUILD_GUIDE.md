# eGeez Classroom: build guide for Claude Code

Repo: `promisechain2025/fidel_quest` (main at `409a5d5`, Release 1.4.7, when this guide was written).
Spec: the Page "eGeez Classroom: launch-ready product and technical plan". This guide turns that plan into ordered, PR-sized milestones. If the guide and the Page disagree, the Page wins; say so in the PR.

## Kickoff prompt (paste this to Claude Code)

```text
Read CLAUDE_CLASSROOM_BUILD_GUIDE.md in full, then read CLAUDE.md, api/README.md,
docs/practice-tracking.md and docs/teacher-dashboard.md.

Start Milestone 0 only. Create the branch feature/classroom-m0-local-api from the
latest origin/main. Do the work, run every test suite listed for the milestone,
and open a DRAFT pull request using the PR template in the guide. Do not start
Milestone 1 until the Milestone 0 PR has been reviewed.

Rules: never push or merge to main, never deploy, never create or change AWS
resources, never use live Stripe keys (test mode only), never commit secrets,
never rebase or force-push (merge main into your branch instead). Keep all
existing app behavior, links and tests working. Fix every review comment.
```

## 1. Context

eGeez is a Ge'ez/Amharic fidel learning app for kids. The classroom adds, for an academy:

- **Kid profiles controlled by parents.** A parent creates or claims a kid profile with the academy invite code, gives verifiable consent (email-plus), edits personal fields (display name, avatar, age band, learn language), and manages the kid's login.
- **Kid sign-in** with a username plus a picture code (younger kids) or a 6-digit PIN (older kids), QR login cards, and optional device biometrics (Face ID / fingerprint) that unlock a saved session. No face data is ever stored.
- **Roles:** kid, parent/guardian (several kids, several guardians), teacher, co-teacher, academy admin (in the pilot), owner admin.
- **Classes:** schedule with recurrence and time zones, meeting links (Zoom / Google Meet / other) configured on the backend, Join window, attendance, assignments tied to eGeez lessons, gradebook, reports, announcements.
- **Tuition:** parents pay the academy through Stripe Connect (Standard), on the web only.
- **Ratings, reviews and testimonials**, plus a public class catalog.
- **Hosting target:** AWS us-east-1, the Express API in `api/` on Lambda behind the existing CloudFront at `easygeez.com/api/*`, MongoDB Atlas on AWS. Creating these resources needs Yosief's GO; this guide only prepares the code.

### App and website content split (decided Dec 26, 2026; updated Dec 27, 2026)

Keep the app and the website from duplicating each other. Every milestone below follows this split; if a milestone's file list puts a parent or teacher screen in the app, the split wins.

- **The eGeez app is a standalone kids' learning app, and it stays that way.** Lessons, games, stories and the child's own progress, sold once on the App Store and Google Play, with no accounts, classes or payments needed. The app's existing device profiles ("Who is playing?"), the Grown-ups progress report and the teacher's class-code sharing stay as they are. Parent and teacher management never lives in the app.
- **eGeez Academy is the website product (`website/` folder, easygeez.com).** What eGeez is, the class catalog, teacher profiles, reviews, enrolling and tuition payment, a **parent dashboard** with each child's profile, progress, classes, schedule and class link, and a **teacher dashboard** for classes and assignments.
- **The link between them is optional and parent opt-in.** In the app it lives only in Grown-ups (behind the grown-up gate), labelled "Connect to eGeez Academy (optional)", with one line saying the app works fully without it, and a clear "Disconnect from eGeez Academy". A grown-up connects a child's profile with the one-time code from the parent dashboard. Once connected:
  - the kid sees **today's class** on the home screen (Join stays behind the grown-up gate);
  - in a later milestone (Milestone 5), the kid also sees the **assigned homework** and submits it from the app, and practice done in the app can count toward the homework automatically.
- **Nothing academy-related shows on an unconnected device**: no card, no academy wording, and no request to any `/api/classroom/*` endpoint, even when the build has `VITE_API_URL` and the server has `classroom.enabled` on. Joining with the teacher's class code alone does not count as connected. Tests must keep proving this.
- **`/app`** (the web build of the app) stays for Chromebooks, but it is linked only from the website.
- **Remove overlap.** The website progress-report page (`/progress`) must not duplicate the app's Grown-ups report; the parent dashboard is where a parent follows each child's progress.
- Parent sign-in on the website uses username/email plus password now; leave room for passkey / face sign-in later (Milestone 10).
- Child profiles are controlled by the parent. Kids never register themselves. Collect minimal child data only (first name or nickname, avatar, age band); no child email or phone (COPPA-minded).

### What already exists (reuse it)

| Area | Files |
| --- | --- |
| Hub API (Express, Node >= 22, ESM) | `api/app.js` (mounts routers, helmet, CORS, 32 KB JSON limit), `api/index.js` (boot; refuses to start without `JWT_SECRET` unless `ALLOW_EPHEMERAL_JWT_SECRET=1`), `api/config.js` |
| Accounts | `api/routes/auth.js` (register/login/verify/me; roles `parent` and `teacher`; 7-day JWT), `api/password.js` (scrypt, legacy bcrypt verify) |
| Middleware | `api/middleware.js` (`requireAuth`, `requireVerified`, `requireAdminToken`, in-memory `rateLimit`, `isEmail`, `str`) |
| Storage | `api/store.js` (mongoose when `MONGO_URI` is set, in-memory otherwise; includes parent `children`, snapshots and teacher `reviews`), `api/practiceStore.js` |
| Class view (built, switched off) | `api/routes/practice.js`, `api/practiceStore.js`: classes with 6-char join codes, child join with per-student token stored as SHA-256, daily practice rows, homework, roster |
| Parent children and teacher reviews | `api/routes/children.js` (parent-scoped children; `POST /api/children/:id/teacher`; `POST /api/teachers/:id/reviews`: stars 1-5, one review per parent per teacher, comments held for moderation) |
| Email | `api/mailer.js` (nodemailer; logs to console when SMTP is unset) |
| API tests | `api/__tests__/*.test.js` (node:test + supertest, in-memory). `api/__tests__/mongo.smoke.test.js` runs the mongoose path only when `TEST_MONGO_URI` is set |
| Seed | `api/scripts/seed.js` (demo data, idempotent, fake `@easygeez.com` addresses) |
| Env template | `api/.env.example` |
| App | `src/FidelQuestApp.jsx` (screen switching, `hashchange` for `#class=`, `#assign=`, `#receipt=`), `src/platform/classroom.js`, `src/components/TeacherMode.jsx`, `src/components/ClassPractice.jsx`, `src/platform/practiceSync.js` (`apiBase()` reads `VITE_API_URL`; offline queue), `src/platform/practice.js`, `src/platform/notify.js` (local notifications), `src/platform/profiles.js` (device profiles), `src/platform/ethioCalendar.js`, `src/components/ParentalGate.jsx`, `src/platform/gateCore.js` |
| App i18n | `src/platform/i18n.js`, `src/platform/langpacks.js` (en + de, it, sv, nl, no, fr), `src/platform/i18nCoverage.test.js` |
| App tests | Vitest + Testing Library (`npm test`, `npm run test:coverage`), lint `npm run lint` |
| Website | `website/src/App.jsx` (react-router; `/classes` is `website/src/pages/ClassDashboard.jsx`), `website/src/auth.js` (token in `localStorage` key `egz.site.token`), `website/src/config.js` (`API_URL` from `VITE_API_URL`), `website/src/routeMeta.js` |
| Existing AWS Lambda | `repcodes/` (Lambda Function URL + DynamoDB + SES). Pattern reference only; do not merge it into `api/` |
| Workflows | `.github/workflows/ci.yml` (lint, vitest, build on PRs to main), `.github/workflows/deploy-app.yml` (push to main touching `src/**`, `public/**`, `package.json` etc. deploys the web app to S3), `.github/workflows/android-play.yml` (push to main touching app paths builds and uploads to Play internal testing), `.github/workflows/deploy-website.yml` (manual) |
| Docs | `docs/practice-tracking.md`, `docs/teacher-dashboard.md`, `docs/deploy-aws.md` (step 8: API as second CloudFront origin under `/api/*`), `docs/store-review-compliance.md` |

There is no end-to-end test framework in the repo today. Milestone 0 adds one.

## 2. Non-negotiable rules

1. **Branches:** work on `feature/classroom-m<N>-<slug>` branches cut from the latest `origin/main`. One small PR per milestone (split a milestone into two PRs if it grows past review size).
2. **Stay current:** merge `origin/main` into your branch. No rebase, no force-push.
3. **Draft PRs only.** Never push or merge to main. Every merge needs Yosief's explicit GO, given by Yosief.
4. **No deploys, no infrastructure.** Never deploy, never create or change AWS resources (Lambda, CloudFront, S3, SES, Secrets Manager, IAM), never set `VITE_API_URL` in any workflow. Write deploy steps as documentation for later.
5. **Stripe test mode only.** Use `sk_test_`/`pk_test_` keys from your local environment. Never use or request live keys. Turning on live keys needs Yosief's GO.
6. **Never commit secrets.** No `.env` files, keys, tokens, connection strings or real personal data in commits, PR text, logs or screenshots.
7. **Main is live.** A push to main touching `src/**`, `ios/**`, `package*.json` or `capacitor.config.*` can trigger deploys and store builds (web deploy, Play internal testing, TestFlight). Feature branches do not deploy, but never push to main.
8. **Keep existing behavior.** Lessons, device profiles, Teacher Mode class/assignment/receipt links (`#class=`, `#assign=`, `#receipt=`), practice tracking, the class view and the `/classes` dashboard must keep working. All existing tests stay green.
9. **Feature-flag everything.** New classroom behavior is off unless the build has `VITE_API_URL` and the server flag `classroom.enabled` in app config is on.
10. **UI copy:** app text is English plus the existing diaspora packs (de, it, sv, nl, no, fr) through `t()` in `src/platform/i18n.js`. No Amharic or Tigrinya as app-chrome language. Kid screens show no Latin pronunciation hints next to fidel. Dates show the Ethiopian date first with a small Gregorian label (as Teacher Mode does).
11. **Kids never see** prices, balances, payment screens, reviews, or outside links. Join and any grown-up area sit behind `src/components/ParentalGate.jsx`.
12. **Privacy:** collect the minimum child data (display name, username, avatar, age band, language, learning data). No birthdays, audio, location or face data. Photos are allowed only as the optional, parent-uploaded, consented student photo visible to the parent and the child's class teacher, behind flag classroom.studentPhotos (default off); no other photos. Biometrics stay on the device.
13. **Fix every review nit,** including copy and tone. Reply to each comment with what changed.
14. **Screenshots:** attach screenshots of every new or changed screen, including empty, loading, offline and error states, to the PR.

## 3. Local setup, test data and Stripe test mode

### 3.1 Run the API locally

```bash
cd api
npm install
ALLOW_EPHEMERAL_JWT_SECRET=1 npm start        # :8788, in-memory store
npm test                                      # node:test + supertest, no services
```

Local MongoDB (optional, for the mongoose path):

```bash
docker run -d --name egeez-mongo -p 27017:27017 mongo:7
cd api
MONGO_URI="mongodb://localhost:27017/egeez_dev" ALLOW_EPHEMERAL_JWT_SECRET=1 npm start
TEST_MONGO_URI="mongodb://localhost:27017/egeez_smoke" npm test
```

If Docker is not available, use the in-memory store for development and note in the PR that the Mongo smoke test was not run.

### 3.2 Run the app and website locally

```bash
npm install
VITE_API_URL=http://localhost:8788 npm run dev          # app
cd website && npm install && VITE_API_URL=http://localhost:8788 npm run dev
```

### 3.3 Seed and test data

- Extend `api/scripts/seed.js` (or add `api/scripts/seedClassroom.js`, NEW) with clearly fake data: academy "DEMO Academy (fake data)", teachers `teacher.demo@easygeez.com`, parents `parent1.demo@easygeez.com`, kids "Demo Kid A/B", one class, sessions, a tuition plan with test prices.
- Mark every seeded record with `demo: true` and use only `@easygeez.com` demo addresses.
- The seed must refuse to run when `NODE_ENV=production` unless `ALLOW_DEMO_SEED=1` is set.
- Never use real children's names or real parent emails in seeds, tests, screenshots or fixtures.

### 3.4 Stripe test mode locally

```bash
# Stripe CLI, test mode only
stripe login
stripe listen --forward-to localhost:8788/api/billing/stripe/webhook
# copy the printed whsec_... into api/.env as STRIPE_WEBHOOK_SECRET (never commit)
stripe trigger checkout.session.completed
```

- Test cards: `4242 4242 4242 4242` (success), `4000 0000 0000 0341` (attaches, fails on charge), `4000 0000 0000 9995` (declined).
- API tests must not call Stripe over the network: inject a fake Stripe client and sign fake webhook payloads with the test webhook secret using Stripe's signing scheme.

## 4. Milestones

Each milestone is one draft PR unless noted. "Definition of done" applies to every milestone (section 6).

### Milestone 0: API runnable locally, test harness, env config

**Goal:** make the existing hub API easy to run and test locally, add classroom config, and add an end-to-end harness, without changing behavior.

**Files:**
- `api/.env.example`: add commented placeholders `CLASSROOM_ENABLED=`, `APP_CONFIG_DEFAULTS=`, `STRIPE_SECRET_KEY=`, `STRIPE_WEBHOOK_SECRET=`, `STRIPE_CONNECT_CLIENT_ID=`, `SES_FROM=`, `REFRESH_COOKIE_DOMAIN=`.
- `api/config.js`: read the new variables; all optional in dev.
- `api/app.js`: add `GET /api/classroom/config` returning public flags only.
- NEW `api/appConfigStore.js`: `appconfig` collection with defaults (`classroom.enabled: false`, `meetings.allowedHosts: ["zoom.us", "meet.google.com"]`, `join.opensMinutesBefore: 10`, `join.closesAtEnd: true`, `billing.graceDays: 7`).
- NEW `docs/classroom-dev.md`: local setup from section 3.
- NEW `e2e/` with Playwright (`@playwright/test` as a dev dependency) and a README; add an e2e job to `.github/workflows/ci.yml` that runs only the smoke test.
- NEW `api/lambda.js`: `export const handler = serverless(createApp())` using `serverless-http` (new dependency). Not deployed.

**API contract:**

```http
GET /api/classroom/config
```
```json
{
  "classroomEnabled": false,
  "meetingProviders": [{ "id": "zoom", "label": "Zoom" }, { "id": "meet", "label": "Google Meet" }, { "id": "other", "label": "Online class" }],
  "join": { "opensMinutesBefore": 10 },
  "serverNow": "2027-01-09T16:42:10Z"
}
```

**Tests:** API tests for `/api/classroom/config` (defaults, no secrets leaked); `api/lambda.js` smoke test through supertest-style invocation; one Playwright smoke test that the app home loads.

**Acceptance:**
- [ ] `api` starts locally with in-memory store and with local Mongo.
- [ ] `npm test` in `api/`, `npm test` and `npm run lint` at the root all pass.
- [ ] No behavior change for existing routes.

### Milestone 1: Academy, roles, sessions and refresh tokens

**Goal:** academy organization, academy admin role, short access tokens with rotating refresh tokens, password reset.

**Files:**
- `api/routes/auth.js`, `api/store.js`, `api/middleware.js`
- NEW `api/routes/academy.js`, NEW `api/academyStore.js`, NEW `api/sessions.js` (refresh tokens)
- NEW `api/routes/adminClassroom.js` (owner creates academy and first academy admin, behind `requireAdminToken`)

**Data model:**
- `users` (extend): `username`, `academyId`, `classroomApproved`, `status`.
- `academies` (NEW): `name, adminUserIds, teacherUserIds, timeZone, inviteCodes[{codeHash, classId, expiresAt, revoked}], status, createdAt`.
- `refreshtokens` (NEW): `userId, tokenHash, familyId, deviceId, expiresAt, revokedAt`.
- `passwordresets` (NEW): `userId, tokenHash, expiresAt, usedAt`.

**API contracts:**

```http
POST /api/auth/login
{ "login": "parent1.demo@easygeez.com", "password": "..." }
```
```json
{ "accessToken": "<jwt 15 min>", "user": { "id": "...", "role": "parent", "name": "..." } }
```
Refresh token is set as an `HttpOnly; Secure; SameSite=Lax` cookie.

```http
POST /api/auth/refresh      -> { "accessToken": "..." }   (rotates cookie)
POST /api/auth/logout       -> { "ok": true }             (revokes family)
POST /api/auth/forgot       { "email": "..." }            -> { "ok": true }  (always ok)
POST /api/auth/reset        { "token": "...", "password": "..." } -> { "ok": true }
POST /api/admin/academies   { "name": "DEMO Academy", "adminEmail": "..." } -> { "academy": {...} }
POST /api/academy/teachers  { "email": "..." }            -> { "invited": true }
POST /api/academy/invites   { "classId": null, "expiresAt": "..." } -> { "code": "ACD-7K2P9Q" }  (shown once)
```

Keep the existing 7-day JWT working for existing clients during migration.

**Tests:** rotation, reuse detection (old refresh token revokes the family), reset token single use and expiry, academy admin cannot see another academy, invite code stored hashed.

**Acceptance:**
- [ ] Existing login and register responses still work for the website.
- [ ] Refresh reuse revokes the session family.
- [ ] Password reset email is logged to console in dev.

### Milestone 2: Parent-controlled kid profiles and consent

**Goal:** parents create or claim kid profiles with the academy invite code and give verifiable consent.

**Files:** NEW `api/routes/parents.js`, NEW `api/kidStore.js`, NEW `api/consent.js`; `api/mailer.js` (consent emails); `api/routes/practice.js` (link practicestudents to kid profiles).

**Data model:**
- `kidprofiles`: `ownerGuardianId, academyId, displayName, avatar, ageBand, learnLanguage, username, secretHash, secretKind, deviceUnlockAllowed, deviceProfileId, consentStatus, status (pending_claim, pending_consent, active, paused), claimCodeHash`.
- `guardians`: `userId, displayName, email, notificationPrefs`.
- `guardianchildlinks`: `guardianId, kidProfileId, relation, role (primary, co_guardian), status, invitedBy, linkedAt`.
- `consents`: `kidProfileId, guardianId, method, noticeVersion, firstConfirmedAt, secondConfirmedAt, withdrawnAt`.
- `auditlog`: `actorId, actorRole, action, targetType, targetId, at, ipHash, detail`.

**API contracts:**

```http
POST /api/classroom/parents/kids
{ "inviteCode": "ACD-7K2P9Q", "displayName": "Demo Kid A", "avatar": "anbessa", "ageBand": "6-7", "learnLanguage": "am" }
```
```json
{ "kid": { "id": "k_1", "displayName": "Demo Kid A", "username": "demo42", "status": "pending_consent", "consentStatus": "pending" } }
```

```http
POST /api/classroom/parents/kids/claim          { "claimCode": "..." }
PATCH /api/classroom/parents/kids/:id           { "displayName": "...", "avatar": "...", "ageBand": "...", "learnLanguage": "ti" }
POST /api/classroom/parents/kids/:id/consent    { "noticeVersion": "2027-01", "agree": true }   -> sends first consent email
POST /api/classroom/consent/confirm             { "token": "..." }   -> first confirm schedules second email; second confirm activates
POST /api/classroom/parents/kids/:id/guardians  { "email": "..." }
GET  /api/classroom/parents/kids                -> { "kids": [ ... ] }
```

Rules: only linked guardians can edit personal fields; teachers and academy admins get read-only personal fields. Withdrawing consent pauses the profile.

**Tests:** invite code validation, claim single use, consent state machine (pending -> first -> second -> active), non-guardian cannot edit, audit entries written.

**Acceptance:**
- [ ] A kid profile cannot become active without completed consent.
- [ ] Two guardians can link to one kid; one parent can link several kids.

### Milestone 3: Kid sign-in, login cards, sessions

**Goal:** kid username + picture code or PIN, QR login cards, lockout, parent reset.

**Files:** NEW `api/routes/kidAuth.js`; `api/password.js` (reuse scrypt); NEW `src/platform/studentAuth.js`; NEW `src/components/classroom/KidSignIn.jsx`, NEW `src/components/classroom/KidSwitcher.jsx`; `src/FidelQuestApp.jsx` (entry behind parental gate).

**API contracts:**

```http
PUT /api/classroom/parents/kids/:id/login
{ "secretKind": "picture", "secret": ["anbessa", "kokeb", "zebra"], "deviceUnlockAllowed": false }
```
```http
POST /api/classroom/students/:id/login-card   -> { "token": "...", "expiresAt": "...", "url": "https://easygeez.com/app/#kidlogin=..." }
POST /api/auth/student/login                  { "username": "demo42", "secretKind": "picture", "secret": ["anbessa", "kokeb", "zebra"] }
POST /api/auth/student/qr                     { "token": "..." }
```
```json
{ "accessToken": "...", "kid": { "id": "k_1", "displayName": "Demo Kid A", "avatar": "anbessa" } }
```

Lockout: 5 wrong tries -> 5 minutes, doubling. Login cards: single use, expire after 7 days. Store picture sequences as scrypt hashes of a normalized string.

**UI states:** no saved kids, loading, offline first sign-in, wrong code with tries left, locked with minutes, expired card, waiting for consent, paused.

**Tests:** API tests for login, lockout, card single use and expiry; component tests for each state; test that kid screens show no prices or outside links.

**Acceptance:**
- [ ] Kid signs in by card or picture code with no email.
- [ ] Parent reset invalidates the old code and old cards.

### Milestone 4: Pilot-thin slice (classes, schedule, meeting links, student home)

**Goal:** the smallest end-to-end classroom: academy class, schedule, backend meeting link, kid sees next class and Join.

**Files:** `api/routes/practice.js` (extend classes with `academyId`), NEW `api/routes/classroom.js`, NEW `api/classroomStore.js`; NEW `src/platform/classroomApi.js` (fetch + cache), NEW `src/components/classroom/ClassroomHome.jsx`, NEW `src/components/classroom/Schedule.jsx`; `website/src/pages/ClassDashboard.jsx` (schedule and meeting link editor).

**Data model:**
- `classrooms` (extend practiceclasses): `academyId, coTeacherIds, timeZone, defaultMeetingId`.
- `enrollments`: `classroomId, studentId, status, joinedAt, removedAt, billingStatus`.
- `sessions`: `classroomId, title, startsAt, endsAt, timeZone, recurrence{freq, byWeekday, until, exceptions}, meetingOverrideId, status, notes`.
- `meetings`: `scope, classroomId, sessionId, provider, joinUrl, passcode, label, updatedBy, updatedAt`.

**API contracts:**

```http
POST /api/classroom/classes/:code/sessions
{ "title": "Saturday fidel class", "startsAt": "2027-01-09T17:00:00Z", "endsAt": "2027-01-09T18:00:00Z", "timeZone": "America/Chicago", "recurrence": { "freq": "weekly", "byWeekday": [6], "until": "2027-05-29" } }
```
```http
PUT /api/classroom/classes/:code/meeting
{ "provider": "meet", "joinUrl": "https://meet.google.com/abc-defg-hij" }
```
```http
GET /api/classroom/classes/:code/next
```
```json
{
  "session": { "id": "s_1042", "title": "Saturday fidel class", "startsAt": "2027-01-09T17:00:00Z", "endsAt": "2027-01-09T18:00:00Z", "timeZone": "America/Chicago" },
  "meeting": { "provider": "meet", "label": "Google Meet", "joinUrl": "https://meet.google.com/abc-defg-hij", "joinOpensAt": "2027-01-09T16:50:00Z", "joinClosesAt": "2027-01-09T18:00:00Z", "requiresGrownUp": true },
  "serverNow": "2027-01-09T16:42:10Z"
}
```
```http
GET /api/classroom/me/home   -> { "kid": {...}, "next": {...}, "due": [...], "progress": {...}, "announcements": [] }
```

Meeting resolution order: session override, class default, global default. Validate https and allowed hosts from app config. Join uses `serverNow`, opens 10 minutes before start, and sits behind the parental gate on kid profiles. When billing is added (Milestone 7), `meeting.joinUrl` is omitted for paused seats.

**UI states:** no class, no upcoming session, no link set, before Join window, Join active, offline cached with last-updated note, error with retry.

**Tests:** recurrence expansion across DST, resolution order, link validation, Join window with skewed device clock, component states, e2e: teacher sets link -> kid sees it.

**Acceptance:**
- [ ] Changing provider/link on the server changes the app without a rebuild.
- [ ] Non-https or non-allow-listed links are rejected.
- [ ] Existing `#class=` links still work.

### Milestone 5: Assignments, results and attendance

**Goal:** assignments tied to existing eGeez content, offline-safe results, attendance from Join taps.

**Files:** `api/routes/practice.js` (homework), `api/practiceStore.js`, `src/platform/practiceSync.js` (queue with client ids), `src/platform/classroom.js` (seeded assignments), `src/platform/notify.js` (local reminders); NEW `api/routes/attendance.js`; NEW `src/components/classroom/Assignments.jsx`.

**Homework in the app (connected kids only, keep it simple for kids):** tap the homework, do it, done. On a profile a parent connected to eGeez Academy, the home screen shows the assigned homework next to today's class as one big card per item ("Homework: Letter family review, due Saturday"). Tapping it opens the matching eGeez lesson, game or review already in the app; finishing it submits automatically (queued offline, sent once with its `clientId`), and the card turns into "Done". No upload, no typing, no extra submit step. Practice the child does in the app anyway (the same families/content) can count toward the homework automatically. On an unconnected device none of this exists. Not built before this milestone.

**API contracts:**

```http
POST /api/classroom/classes/:code/assignments
{ "title": "Letter family review", "kind": "review_quiz", "content": { "familyIds": ["ha", "la"], "orders": [1, 2], "count": 10 }, "assignedTo": "all", "opensAt": "...", "dueAt": "...", "points": 10 }
```
```http
POST /api/classroom/assignments/:id/submit
{ "clientId": "c-7f3...", "score": 8, "total": 10, "missed": ["la"], "minutes": 6 }
```
```http
POST /api/classroom/sessions/:id/join   -> { "recorded": true }
GET/PUT /api/classroom/sessions/:id/attendance
{ "marks": [{ "studentId": "...", "status": "present" }] }
```

Rules: duplicate `clientId` is ignored; attempts are append-only; Join within 10 minutes after start = present, later = late; teacher marks win.

**Tests:** duplicate submission, offline queue flush once, attendance defaults, teacher override.

**Acceptance:**
- [ ] Assignment done offline sends once when back online.
- [ ] Join tap appears on the attendance list.

### Milestone 6: Parent dashboard and parent controls

**Goal:** parent dashboard with kid switcher, profile edit, sign-in settings, progress, attendance, assignments, schedule and class links, guardians, notifications, pause/remove, export/deletion.

**Files:** NEW `website/src/pages/parent/*`, `website/src/App.jsx`, `website/src/routeMeta.js`; NEW `src/components/classroom/ParentArea.jsx` (behind parental gate, no payment UI in store apps); `api/routes/parents.js`.

**API contracts:**

```http
GET /api/classroom/parents/kids/:id
```
```json
{
  "kid": { "id": "k_1", "displayName": "Demo Kid A", "avatar": "anbessa" },
  "classes": [{ "code": "AB12CD", "name": "Saturday Beginners", "seat": "active" }],
  "next": { "session": {...}, "meeting": { "provider": "meet", "label": "Google Meet", "joinUrl": "..." } },
  "week": { "minutes": 65, "goalMin": 105 },
  "attendance": { "present": 4, "total": 4 },
  "assignments": { "due": 1, "graded": 2 }
}
```
```http
PUT    /api/classroom/parents/notifications                       { "classReminders": true, "assignmentReminders": true, "reportEmails": true, "announcements": true }
POST   /api/classroom/parents/kids/:id/classes/:code/pause        { "paused": true }
DELETE /api/classroom/parents/kids/:id/classes/:code
GET    /api/classroom/students/:id/export
DELETE /api/classroom/students/:id
```

**Tests:** permission checks, export contents, deletion removes all kid rows, component states.

**Acceptance:**
- [ ] Parent sees each linked kid's dashboard.
- [ ] Pause hides class data on the kid device at next sync; progress kept.

### Milestone 7: Tuition with Stripe Connect (test mode)

**Goal:** academy tuition plans, parent checkout on the web, webhooks, seat gating, invoices and receipts.

**Files:** NEW `api/routes/billing.js`, NEW `api/billingStore.js`, NEW `api/stripeClient.js`, NEW `api/routes/stripeWebhook.js`; `api/app.js` (webhook route needs the raw body for signature verification, mounted before `express.json`); NEW `website/src/pages/parent/Billing*.jsx`, NEW `website/src/pages/academy/Tuition*.jsx`.

**Data model:** `tuitionplans`, `billingcustomers`, `invoices`, `payments`, `refunds`, `discounts`, `stripeaccounts`, `webhookevents` (unique `stripeEventId`), billing fields on `enrollments` (`billingStatus, tuitionPlanId, payerGuardianId, paidThrough, graceEndsAt, seatOverride`).

**API contracts:**

```http
POST /api/billing/academy/plans
{ "name": "Spring term", "kind": "per_term", "amountCents": 12000, "currency": "usd", "trialClassCount": 1, "siblingDiscountPct": 10 }
```
```http
POST /api/billing/parents/checkout
{ "enrollmentId": "e_1", "planId": "p_1", "coupon": null }
```
```json
{ "checkoutUrl": "https://checkout.stripe.com/c/pay/cs_test_..." }
```
```http
POST /api/billing/stripe/webhook     (Stripe-Signature header; raw body)
POST /api/billing/parents/portal     -> { "portalUrl": "https://billing.stripe.com/p/session/..." }
GET  /api/billing/parents/invoices   -> { "invoices": [{ "id": "...", "number": "DEMO-0001", "totalCents": 10800, "status": "paid", "pdfUrl": "..." }] }
POST /api/billing/academy/enrollments/:id/override   { "reason": "scholarship" }
POST /api/billing/academy/refunds                    { "paymentId": "...", "amountCents": 5000, "reason": "withdrawal" }
GET  /api/billing/academy/status?classCode=AB12CD    -> roster payment status, outstanding balances
```

Rules: access changes only from verified webhooks; repeated events are ignored; failed payment -> grace 7 days -> `paused_unpaid` (class links and class assignments hidden; progress kept); paying restores access. No eGeez platform fee in the pilot. Store apps show no prices, checkout or payment links.

**Tests:** signature failure, duplicate and out-of-order events, success/failure/cancel, grace and pause job (EventBridge later; run as a function in tests), sibling discount, refunds, invoice PDF, kid endpoints never return amounts.

**Acceptance:**
- [ ] Test-mode payment activates the seat and creates a receipt.
- [ ] Duplicate webhook does not double-apply.
- [ ] No price or payment UI reachable from kid screens.

### Milestone 8: Teacher management (gradebook, grading, reports, announcements, insights)

**Files:** NEW `api/routes/grading.js`, NEW `api/routes/reports.js`; `website/src/pages/ClassDashboard.jsx`; `src/components/ClassPractice.jsx`; reuse `src/platform/progressModel.js`, `src/platform/practiceReport.js`.

**API contracts:**

```http
GET  /api/classroom/classes/:code/gradebook   -> { "assignments": [...], "rows": [{ "studentId": "...", "cells": {...}, "avg": 88 }] }
POST /api/classroom/submissions/:id/grade     { "grade": 9, "feedbackText": "Great work" }
POST /api/classroom/classes/:code/reports     { "periodStart": "...", "periodEnd": "...", "publish": true }
POST /api/classroom/classes/:code/announcements { "title": "...", "body": "...", "pinned": false }
GET  /api/classroom/classes/:code/insights    -> { "activeThisWeek": 8, "needsAttention": [...] }
```

**Acceptance:**
- [ ] Teacher runs a full week: schedule, attendance, assign, grade, announce, report.
- [ ] Published reports appear on the parent dashboard.

### Milestone 9: Ratings, reviews, testimonials and catalog

**Files:** `api/routes/children.js` and `api/store.js` (existing teacher reviews as starting point); NEW `api/routes/reviews.js`, NEW `api/routes/catalog.js`, NEW `api/reviewStore.js`; NEW `website/src/pages/Catalog.jsx`, NEW `website/src/pages/ClassDetail.jsx`; `website/src/routeMeta.js`.

**Data model:** `reviews`, `reviewvotes`, `reviewreports`, `testimonials`, `cataloglistings`.

**API contracts:**

```http
POST /api/reviews
{ "enrollmentId": "e_1", "targetType": "class", "targetId": "AB12CD", "stars": 5, "title": "Great class", "body": "..." }
```
```http
GET /api/catalog/classes            -> { "classes": [{ "id": "...", "title": "...", "avg": 4.8, "count": 23, "priceSummary": "..." }] }
GET /api/catalog/classes/:id        -> { "listing": {...}, "teacher": {...}, "schedule": [...], "plans": [...], "ratings": { "avg": 4.8, "count": 23, "histogram": { "5": 19, "4": 3, "3": 1, "2": 0, "1": 0 } }, "reviews": [...], "testimonials": [...] }
POST /api/reviews/:id/helpful
POST /api/reviews/:id/report        { "reason": "personal_info" }
POST /api/reviews/:id/reply         { "body": "..." }
GET  /api/academy/reviews/queue
POST /api/academy/reviews/:id/moderate { "action": "hide", "reason": "personal_info" }
POST /api/academy/testimonials      { "quote": "...", "consentRecord": { "guardianName": "...", "signedAt": "...", "scope": "website" } }
```

Rules: only verified enrolled parents (or older students with parent permission); eligible after 3 attended sessions or half the assignments; one review per enrollment per target; hide only for neutral reasons (abuse, personal info, spam, fake), never for negative sentiment; no incentives; testimonials need a consent record; seed reviews only from real opt-in responses, never invented.

**Acceptance:**
- [ ] Ineligible parent cannot review; second review for the same enrollment is rejected.
- [ ] Catalog shows ratings and published reviews only.

### Milestone 10: Device biometrics, passkeys, reminders polish

**Files:** NEW `src/platform/deviceUnlock.js` (Capacitor biometric plugin, NEW dependency, stores refresh token in Keychain/Keystore); NEW `api/routes/passkeys.js` (WebAuthn for adults); `src/platform/notify.js` (class and assignment reminders from synced schedule).

**Acceptance:**
- [ ] Device unlock opens a saved kid session only when the parent allowed it.
- [ ] Fallback to picture code or PIN works.
- [ ] No biometric data is sent to or stored by the server.

### Milestone 11: Hardening and launch prep (code and docs only)

- Move rate limits to MongoDB (Lambda runs many copies).
- Audit log coverage for all actions on kid data and payments.
- Draft consent notice and privacy policy from a COPPA-compliant template, marked for counsel review.
- NEW `docs/classroom-deploy-aws.md`: steps to put `api/lambda.js` on Lambda behind CloudFront `/api/*`, Atlas, SES, Secrets Manager, staging. Documentation only; running it needs Yosief's GO.
- Monitoring notes: CloudWatch alarms, webhook failure alerts.

## 5. PR description template

```markdown
## Milestone
M<N>: <name>

## What changed
- ...

## Files
- NEW: ...
- Changed: ...

## API contracts
- <endpoint>: request / response summary

## Screenshots
- <screen>: default, empty, loading, offline, error

## Tests
- api: npm test (and TEST_MONGO_URI run if available)
- app: npm test, npm run lint
- e2e: ...

## Acceptance checklist
- [ ] ...

## Safety
- [ ] No secrets committed
- [ ] No deploy, no AWS changes, Stripe test mode only
- [ ] Existing behavior and links unchanged
- [ ] Kid screens show no prices, payment or outside links

## Needs Yosief
- Review only. Merge needs Yosief's explicit GO.
```

## 6. Definition of done (every milestone)

- [ ] Code follows existing patterns in `api/` and `src/platform/`.
- [ ] All existing and new tests pass; lint passes.
- [ ] New strings go through `t()` with English fallback; i18n coverage test passes.
- [ ] Every new screen handles empty, loading, offline and error states.
- [ ] Permission checks on the server for every new endpoint.
- [ ] Audit log entries for actions on kid data and payments.
- [ ] Feature flag keeps the classroom off by default.
- [ ] Screenshots attached.
- [ ] Draft PR opened; nothing merged or deployed.

## 7. Self-review checklist

- [ ] Did I touch only files needed for this milestone?
- [ ] Did I reuse existing modules instead of duplicating them?
- [ ] Are all inputs validated and length-limited (`str` in `api/middleware.js`)?
- [ ] Are tokens and secrets stored only as hashes?
- [ ] Are rate limits applied to sign-in, join, consent and checkout endpoints?
- [ ] Do kid-facing responses exclude prices, emails and other families' data?
- [ ] Does offline behavior queue writes with client ids?
- [ ] Are dates shown Ethiopian first with a small Gregorian label?
- [ ] Did I check portrait, landscape, small phone and tablet layouts?
- [ ] Did I run the Mongo smoke test if local Mongo is available?

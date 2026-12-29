# Go-live runbook (marketplace + payments)

The code is tested; this is the gap between "green tests" and "real families
and teachers onboarding." Work top to bottom. The app (offline PWA) can ship
to the stores independently of all of this - it needs none of the backend.

Legend: **[blocker]** = onboarding silently breaks without it.

## 1. Provision infrastructure

- **[blocker] MongoDB.** A real database. Without `MONGO_URI` the API runs in
  memory and loses everything on restart. Use a disposable copy first for the
  smoke test in step 4.
- **[blocker] Transactional email (SMTP).** The mailer *silently skips* when
  unset (logs `[mail:skipped]` and returns ok). That means verification links
  and introduction notifications never arrive and the whole loop dead-ends
  while looking healthy. Configure a real sender and send one test message.
- **Hosting**: API on Render (`render.yaml` now defines the `egeez-hub-api`
  service alongside the analytics `fidel-quest-server` - `JWT_SECRET` and
  `ADMIN_TOKEN` are generated for you, the rest are set in the dashboard) or
  any Node host; website on Netlify (`netlify.toml`). DNS for `easygeez.com`
  pointed at both.

## 2. Environment variables

### API (Express, `api/`)

| Var | Required | Purpose |
|---|---|---|
| `MONGO_URI` | **yes (prod)** | Persistent store. Unset = in-memory (data lost on restart). |
| `JWT_SECRET` | **yes (prod)** | Session signing. The server refuses to boot in production without it. |
| `ADMIN_TOKEN` | **yes** | Owner panel (`/admin`) - approving teachers, moderating reviews. |
| `EMAIL_USER` / `EMAIL_PASS` | **yes** | SMTP sender (Gmail-service transporter). No email = broken verification/intros. |
| `NOTIFY_EMAIL` | recommended | Where owner notifications go (defaults to `EMAIL_USER`). |
| `SITE_URL` | **yes** | Public site origin, e.g. `https://easygeez.com`. Used in emailed links. |
| `CORS_ORIGIN` | recommended | The website origin(s), comma-separated. Defaults to `*`. |
| `JWT_EXPIRES_IN` | optional | Session length (default `7d`). |
| `PORT` | optional | Default `8788`. |
| `NODE_ENV` | **yes** | Set to `production`. |

### Website (Vite, `website/`)

| Var | Required | Purpose |
|---|---|---|
| `VITE_API_URL` | **yes** | Base URL of the deployed API. Empty = forms fall back to mailto and accounts/board are disabled. |
| `VITE_APP_URL` | recommended | "Open the app" links. Default `https://easygeez.com`. |
| `VITE_CONTACT_EMAIL` | recommended | Shown on legal pages and contact. |

## 3. (removed) Stripe webhook

No web payments since 1.3.0 - eGeez is sold only in the App Store and Google Play.

## 4. Run the Mongo smoke test against staging

The whole automated suite runs in-memory; the Mongoose code path is only
exercised by one test, and only when you point it at a disposable database:

```
cd api
TEST_MONGO_URI="mongodb://.../egeez_smoke" npm test
```

It runs the real onboarding chain (verify -> approve -> intro -> link ->
snapshots -> progress) and the exactly-once money path on Mongo, then drops
the database. Do this before every go-live - it is the check that would have
caught the Mongoose `rawResult` bug. **`TEST_MONGO_URI` must be throwaway.**

## 5. Complete the legal pages

`/privacy` and `/terms` are written to match what the code actually does, but
contain bracketed placeholders that MUST be filled before launch:

- Operator: Yosief Weldegebriel (no mailing address is published)
- Governing law: California
- Hosting: Amazon Web Services in the United States
- Refunds: requested through the App Store or Google Play

Because the service touches children's data, have both reviewed by counsel.
Both app stores also **require a public privacy-policy URL** for submission -
`{SITE_URL}/privacy` satisfies that.

## 6. Set the owner operations

- Decide who reviews teacher applications and how (the approval gate is manual
  by design). Approve via the `/admin` panel with `ADMIN_TOKEN`.
- Confirm the "we vet applications, not backgrounds" language on `/teachers`
  matches your actual process. If you add real checks later, upgrade the copy.

## 6b. Optional: seed a demo board

To populate the board with a demo teacher + three linked families (ratings,
progress badge, family count) for screenshots or a quick sanity check:

```
cd api
MONGO_URI="mongodb://.../egeez_staging" npm run seed
```

Idempotent (keyed on the demo teacher's email); demo accounts use
`*.demo@easygeez.com` and a shared demo password printed on completion. This is
a convenience, NOT a substitute for the real rehearsal below - the rehearsal
is what proves email and the live DB actually work.

## 7. One real end-to-end rehearsal (do not skip)

On staging, with real email and the real DB, walk the whole flow once as if you
were a user:

1. Apply as a teacher on `/teachers`.
2. Approve yourself in `/admin`.
3. Register a teacher account with the same email; click the emailed
   confirmation link (`/verify`).
4. In another browser, register a parent, add a child.
5. Request an introduction to the teacher; accept it in `/teach`; confirm both
   sides receive the contact email.
6. As the parent, link the child to the teacher; submit a rating.
7. Open the app, produce a Progress Card, save it on `/progress` to the child.

If every step works with real infrastructure, you are ready to onboard.

## Store submission (the app, independent of the above)

- Privacy-policy URL: `{SITE_URL}/privacy`.
- Enroll in the reduced-commission programs (Apple Small Business, Google Play
  reduced service fee) - 15% instead of 30% under ~$1M/yr.
- eGeez is **free to download**, with the first unit included. Optional
  one-time in-app products: `core_unlock` $12.99, `prayer_book` $9.99,
  `bundle_core_prayer` $19.99, and extra kids profiles `profile_slot_2`
  $4.99, `profile_slot_3`..`profile_slot_6` $2.49 each
  (`docs/store-purchases-iap.md`).
  The website and API sell nothing (the old Stripe / EGZ / FAM code path was
  removed in 1.3.0).

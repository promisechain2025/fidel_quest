# End-to-end tests (Playwright)

Browser tests for the app, added with the eGeez Classroom work. They start the
Vite dev server themselves and drive Chromium against it.

```bash
npm install
npx playwright install chromium    # once per machine
npm run e2e                        # all specs
npm run e2e -- e2e/smoke.spec.js   # one spec
```

- Config: `e2e/playwright.config.js`. The app is served on port 5199
  (`E2E_PORT` to change it).
- If a Chromium is already installed, point at it instead of downloading:
  `E2E_CHROMIUM_PATH=/path/to/chromium npm run e2e`.
- Output goes to `e2e/test-results/` and `e2e/playwright-report/` (both
  git-ignored). Traces are off; rerun a failing spec with `--trace on`.
- CI runs `e2e/smoke.spec.js` (app boot and narrow-phone checks, the `e2e-smoke` job) and the classroom specs
  (the `e2e-classroom` job) from `.github/workflows/ci.yml`.

## Classroom specs (classroom ON, local API)

```bash
(cd api && npm ci) && (cd website && npm ci)   # once
npm run e2e:classroom
```

`e2e/classroom.config.js` starts three local servers: the demo API
(`api/scripts/devClassroom.js`, in-memory, fake data), the app and the
website, the last two built against that API. Specs live in
`e2e/classroom/`: `parent.spec.js` (website: sign in, add / edit / remove a
child, child details) and `kid.spec.js` (app: the "today's class" card and
its gated Join button). Set `E2E_SHOTS=<dir>` to also write phone-size
screenshots. CI runs them in the `e2e-classroom` job.

## Rules for new specs

- Files are `e2e/*.spec.js` (classroom off) or `e2e/classroom/*.spec.js`. Vitest only picks up `src/**`, so the two
  runners never collide.
- No real services and no real people: use the API's in-memory store and the
  fake `demo: true` seed data (`docs/classroom-dev.md`). Never a real child's
  name, a real parent email, or a live Stripe key.
- The app must keep working with no API at all, so the smoke test runs with
  `VITE_API_URL` unset. Classroom specs set it to a local API.

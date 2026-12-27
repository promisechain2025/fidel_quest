/* Local classroom dev server: the hub API on the in-memory store, with the
   classroom switched ON and the fake demo data seeded.

     npm run dev:classroom          # http://localhost:8788

   For development, end-to-end tests and screenshots only. It never talks to
   a database: it refuses to start when MONGO_URI is set, so demo accounts
   with a published password can not land in real data by accident. */
if (process.env.MONGO_URI) {
  console.error('dev:classroom runs on the in-memory store only. Unset MONGO_URI (use `npm run seed:classroom` to seed a dev database).')
  process.exit(1)
}
process.env.ALLOW_EPHEMERAL_JWT_SECRET ||= '1'
process.env.CLASSROOM_ENABLED ||= '1'
// Optional student photos, on for the local demo only (default off everywhere else).
if (!process.env.APP_CONFIG_DEFAULTS) process.env.APP_CONFIG_DEFAULTS = JSON.stringify({ 'classroom.studentPhotos': true })

const { default: config } = await import('../config.js')
const { createApp } = await import('../app.js')
const { seedClassroom, DEMO } = await import('./seedClassroom.js')

const { _resetRateLimits } = await import('../middleware.js')

const out = await seedClassroom()
// The end-to-end suite signs in more than ten times a minute from one
// address, which the real sign-in limit (correctly) refuses. This demo
// server holds only fake data in memory, so it clears the counters as it
// goes. The limits themselves are untouched and are tested in __tests__.
setInterval(_resetRateLimits, 2000).unref()
createApp().listen(config.port, () => {
  console.log(`egeez-api (classroom demo, in-memory) listening on :${config.port}`)
  console.log(`Demo class ${out.classCode}. Sign-ins (password: ${DEMO.password}): ${DEMO.parent.username} / ${DEMO.parent.email}, ${DEMO.emptyParent.username}, ${DEMO.teacher.email}`)
  console.log(`One-time device code for Demo Kid A: ${out.linkCode}`)
})

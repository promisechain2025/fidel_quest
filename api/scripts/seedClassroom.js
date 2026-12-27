/* Classroom demo seed: clearly fake data for local development, end-to-end
   tests and screenshots (docs/classroom-dev.md).

   Creates "DEMO Academy" accounts, one class with a weekly schedule and a
   meeting link, and two kids with a little practice history. Every record
   is marked `demo: true` and uses only @easygeez.com demo addresses and the
   names "Demo Kid A/B". No real child or parent ever goes in here.

   Usage:
     npm run dev:classroom                         in-memory API with this data
     MONGO_URI=... SEED_CONFIRM=yes npm run seed:classroom

   Refuses to run when NODE_ENV=production unless ALLOW_DEMO_SEED=1, and
   refuses to write to a database (MONGO_URI) without SEED_CONFIRM=yes.
   Idempotent: keyed on the demo teacher's email. */
import crypto from 'node:crypto'
import { pathToFileURL } from 'node:url'
import { hash as hashPassword } from '../password.js'
import { store, connect, disconnect } from '../store.js'
import { practiceStore, sha256 } from '../practiceStore.js'
import { classroomStore } from '../classroomStore.js'
import { issueLinkCode, rosterName } from '../classroomService.js'

export const DEMO = Object.freeze({
  password: process.env.DEMO_PASSWORD || 'demo-password-2027',
  teacher: { name: 'Demo Teacher (fake data)', email: 'teacher.demo@easygeez.com', username: 'demoteacher' },
  parent: { name: 'Demo Parent One (fake data)', email: 'parent1.demo@easygeez.com', username: 'demoparent' },
  emptyParent: { name: 'Demo Parent Two (fake data)', email: 'parent2.demo@easygeez.com', username: 'demoparent2' },
  className: 'DEMO Saturday Beginners',
  meetingUrl: 'https://meet.google.com/demo-fake-link',
  kids: [{ name: 'Demo Kid A', avatar: 'anbessa', ageBand: '6-7' }, { name: 'Demo Kid B', avatar: 'zebra', ageBand: '8-10' }],
})

/** Throws when demo data must not be written here. */
export function assertSeedAllowed(env = process.env) {
  if (env.NODE_ENV === 'production' && env.ALLOW_DEMO_SEED !== '1') {
    throw new Error('Refusing to seed demo data: NODE_ENV=production (set ALLOW_DEMO_SEED=1 only for a database you can throw away).')
  }
  if (env.MONGO_URI && env.SEED_CONFIRM !== 'yes') {
    throw new Error('Refusing to seed a database: set SEED_CONFIRM=yes (and point MONGO_URI at a dev or staging database).')
  }
}

async function account({ name, email, username }, role, passwordHash) {
  const token = crypto.randomBytes(24).toString('hex')
  const user = await store.createUser({ name, email, username, passwordHash, role, verifyToken: token, demo: true })
  await store.verifyEmailToken(token)
  return String(user._id)
}

const dayStr = (ms) => new Date(ms).toISOString().slice(0, 10)

/** Seed the demo classroom. Returns what a caller (tests, the dev server)
    needs to drive it; `linkCode` is Demo Kid A's one-time device code. */
export async function seedClassroom({ now = Date.now(), env = process.env } = {}) {
  assertSeedAllowed(env)
  if (await store.findUserByEmail(DEMO.teacher.email)) return { seeded: false }
  const passwordHash = await hashPassword(DEMO.password)
  const teacherId = await account(DEMO.teacher, 'teacher', passwordHash)
  const parentId = await account(DEMO.parent, 'parent', passwordHash)
  await account(DEMO.emptyParent, 'parent', passwordHash)

  const cls = await practiceStore.createClass(teacherId, { name: DEMO.className, goalMin: 15, demo: true })
  // Saturdays 11:00-12:00 Chicago time, from the first Saturday of 2027.
  await classroomStore.addSession(cls.code, {
    title: 'Saturday fidel class', startsAt: '2027-01-02T17:00:00Z', endsAt: '2027-01-02T18:00:00Z', timeZone: 'America/Chicago',
    recurrence: { freq: 'weekly', byWeekday: [6] }, demo: true,
  })
  await classroomStore.setMeeting(cls.code, { provider: 'meet', joinUrl: DEMO.meetingUrl, updatedBy: teacherId, demo: true })

  let linkCode = ''
  for (const [i, k] of DEMO.kids.entries()) {
    const kid = await store.createChild(parentId, { ...k, demo: true })
    if (i > 0) continue // Demo Kid B has a profile but no class yet
    const student = await practiceStore.addStudent(cls.code, rosterName(kid.name), sha256(crypto.randomBytes(32).toString('hex')))
    const enrollment = await classroomStore.createEnrollment({ childId: kid.id, parentId, classCode: cls.code, studentId: student.id, demo: true })
    ;({ linkCode } = await issueLinkCode(enrollment, now))
    const minutes = [12, 18, 0, 22, 15, 9, 16]
    for (const [d, activeMin] of minutes.entries()) {
      if (!activeMin) continue
      await practiceStore.upsertDay(student, {
        day: dayStr(now - (6 - d) * 86400000), activeMin, prayerMin: 0, sessions: 1 + (d % 2), items: activeMin * 3,
        answered: activeMin * 2, correct: Math.round(activeMin * 1.7), lessons: 1, games: d % 2, flags: { rapidTap: 0, randomTap: 0, audioLoop: 0 },
      })
    }
    await store.saveSnapshot(parentId, kid.id, { day: dayStr(now), letters: 56, streak: 4, mask: '1'.repeat(8) + '0'.repeat(25), nodesDone: 9, nodesTotal: 80 })
  }
  return { seeded: true, classCode: cls.code, linkCode }
}

// CLI: node scripts/seedClassroom.js
if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  try {
    assertSeedAllowed()
    const { backend } = await connect()
    const out = await seedClassroom()
    console.log(out.seeded ? `Seeded demo classroom into ${backend}. Class code ${out.classCode}.` : 'Demo classroom already present - nothing to do.')
    if (out.seeded) console.log(`Demo sign-ins (password: ${DEMO.password}): ${DEMO.parent.username}, ${DEMO.emptyParent.username}, ${DEMO.teacher.email}`)
    if (backend === 'memory') console.log('In-memory store: this data is gone when the script exits. Use `npm run dev:classroom` for a running API with it.')
    await disconnect()
  } catch (err) {
    console.error(err.message)
    process.exit(1)
  }
}

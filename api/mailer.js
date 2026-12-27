/* Owner notifications on new submissions. Same gmail-service transporter as
   PROMISECHAIN_BE utils/email.js, but a silent console fallback when SMTP
   creds are unset so dev/tests never depend on email working.              */
import nodemailer from 'nodemailer'
import config from './config.js'

// Under the Node test runner only, skipped mail is kept in memory so a test
// can read a link that the console no longer prints (with a database the
// console shows only the subject). Never filled outside tests.
export const testOutbox = process.env.NODE_TEST_CONTEXT ? [] : null

const enabled = Boolean(config.email.user && config.email.pass)
const transporter = enabled
  ? nodemailer.createTransport({ service: 'gmail', auth: { user: config.email.user, pass: config.email.pass } })
  : null

export async function sendTo(to, subject, lines) {
  const text = lines.filter(Boolean).join('\n')
  if (!enabled || !to) {
    // The body can hold a live verification link and the address is personal
    // data. They are printed only on the in-memory dev store (no MONGO_URI),
    // where the console is how a developer reads the link. With a real
    // database, only the subject is logged.
    if (testOutbox) testOutbox.push({ to, subject, text })
    if (config.mongoURI) console.log(`[mail:skipped] ${subject} (no mail transport configured)`)
    else console.log(`[mail:skipped] to=${to || '-'} ${subject}\n${text}`)
    return { skipped: true }
  }
  try {
    await transporter.sendMail({ from: config.email.user, to, subject, text })
    return { sent: true }
  } catch (err) {
    console.error('[mail:error]', err.message)
    return { error: true } // never fail the request because email failed
  }
}

export const notifyOwner = (subject, lines) => sendTo(config.email.notifyTo, subject, lines)

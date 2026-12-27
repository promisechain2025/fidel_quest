/* AWS Lambda entry for the hub API (not deployed; see the classroom build
   guide, Milestone 11, for the deploy steps that need the owner's GO).

   index.js is the long-running server (listen + fail-fast boot checks);
   this file wraps the same Express app for Lambda behind CloudFront at
   /api/*. The boot checks are repeated here because index.js never runs on
   Lambda: without a fixed JWT_SECRET every cold start would mint its own
   secret and silently invalidate all sessions. */
import serverless from 'serverless-http'
import { connect } from './store.js'
import { createApp } from './app.js'

let ready = null
function boot() {
  if (!process.env.JWT_SECRET && !process.env.ALLOW_EPHEMERAL_JWT_SECRET) {
    throw new Error('FATAL: set JWT_SECRET, or ALLOW_EPHEMERAL_JWT_SECRET=1 for a throwaway dev secret.')
  }
  // One connection per container, reused across warm invocations. A failed
  // connect is not cached, so the next invocation retries.
  // Student photos are served as image/jpeg bytes. Without this, serverless-http
  // returns them as a UTF-8 string and the image is corrupted on the way out.
  if (!ready) ready = connect().then(() => serverless(createApp(), { binary: ['image/*'] })).catch((err) => { ready = null; throw err })
  return ready
}

export const handler = async (event, context) => {
  // Do not hold the invocation open for the pooled Mongo connection.
  if (context) context.callbackWaitsForEmptyEventLoop = false
  const run = await boot()
  return run(event, context)
}

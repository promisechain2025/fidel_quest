/* Express app factory (no listen) so tests run it via supertest. */
import express from 'express'
import helmet from 'helmet'
import cors from 'cors'
import config from './config.js'
import authRoutes from './routes/auth.js'
import formRoutes from './routes/forms.js'
import childrenRoutes from './routes/children.js'
import introRoutes from './routes/intros.js'
import practiceRoutes from './routes/practice.js'
import repcodeRoutes from './routes/repcodes.js'
import classroomRoutes from './routes/classroom.js'
import accountRoutes from './routes/account.js'
import { store } from './store.js'
import { appConfigStore } from './appConfigStore.js'

export function createApp() {
  const app = express()
  // Only when the deploy really sits behind a proxy - see config.trustProxy.
  if (config.trustProxy) {
    const n = Number(config.trustProxy)
    app.set('trust proxy', Number.isFinite(n) && String(n) === config.trustProxy ? n : config.trustProxy)
  }
  // The owner panel is a single inline-scripted page, so it gets helmet with
  // a CSP that permits its own inline script - rather than (as before) being
  // mounted ahead of helmet, which left the one page that handles the admin
  // token with no CSP, no frame protection and a leaked X-Powered-By.
  app.get('/admin', helmet({
    contentSecurityPolicy: {
      useDefaults: true,
      directives: { scriptSrc: ["'unsafe-inline'"], frameAncestors: ["'none'"], upgradeInsecureRequests: null },
    },
  }), async (_req, res) => {
    const { ADMIN_HTML } = await import('./adminPage.js')
    res.type('html').send(ADMIN_HTML)
  })
  // serverless-http (the Lambda entry) puts its own `ip` on each request:
  // the address of whatever called the function, which behind CloudFront is
  // an edge server shared by many families. That own property hides
  // Express's req.ip, so TRUST_PROXY had no effect on Lambda and the rate
  // limits were keyed on the edge. Removing it lets req.ip follow
  // 'trust proxy' again, exactly as on the long-running server.
  app.use((req, _res, next) => { if (Object.hasOwn(req, 'ip')) delete req.ip; next() })
  app.use(helmet())
  app.use(cors({ origin: config.corsOrigin.includes('*') ? true : config.corsOrigin }))
  app.use(express.json({ limit: '32kb' }))

  app.get('/healthz', (_req, res) => res.json({ ok: true, backend: store.backend }))
  // Public classroom flags (no auth): what the app needs to know before
  // anyone signs in. publicConfig() is the allow-list of what may leave.
  app.get('/api/classroom/config', async (_req, res, next) => {
    try {
      res.set('Cache-Control', 'no-store')
      res.json(await appConfigStore.publicConfig())
    } catch (err) { next(err) }
  })
  app.use('/api/classroom', classroomRoutes) // 404 while classroom.enabled is off
  app.use('/api/auth', authRoutes)
  app.use('/api/auth', accountRoutes) // forgot/reset/export/account; 404 while classroom.enabled is off
  app.use('/api', repcodeRoutes)
  app.use('/api', childrenRoutes)
  app.use('/api', introRoutes)
  app.use('/api/practice', practiceRoutes)
  app.use('/api', formRoutes)

  app.use((_req, res) => res.status(404).json({ error: 'Not found' }))
  // The 4-argument signature is what marks this as Express error middleware.
  app.use((err, _req, res, _next) => {
    // express.json rejects malformed/oversized bodies with err.status set.
    // Reporting those as 500 both misleads the client and buries real
    // server faults in the error log.
    const status = err.status || err.statusCode || 500
    if (status >= 500) console.error('[api:error]', err.message)
    const msg = status === 413 ? 'Request body too large'
      : status === 400 ? 'Malformed request body'
      : 'Something went wrong'
    res.status(status).json({ error: msg })
  })
  return app
}

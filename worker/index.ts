// Cloudflare Worker that sits in front of the static site. It handles the
// early-access form (POST /api/access) and hands everything else to the
// static assets in dist/.
//
// Requests are stored in the D1 database bound as DB. Where the EMAIL binding
// exists (production), each new request is also emailed to the founders, with
// reply-to set to the person who sent it.

// The few pieces of the Workers runtime this file uses, declared here so the
// project needs no extra type package.
interface D1Statement {
  bind(...values: unknown[]): D1Statement
  run(): Promise<unknown>
}
interface D1 {
  prepare(query: string): D1Statement
}
interface Env {
  ASSETS: { fetch(request: Request): Promise<Response> }
  DB: D1
  ACCESS_LIMITER?: { limit(options: { key: string }): Promise<{ success: boolean }> }
  EMAIL?: { send(message: EmailMessage): Promise<{ messageId: string }> }
}
interface EmailMessage {
  to: string
  from: { email: string; name: string }
  replyTo: { email: string; name: string }
  subject: string
  text: string
}
interface Context {
  waitUntil(promise: Promise<unknown>): void
}

// Where notifications go, and the address they come from. The sender must be on
// a domain set up for Cloudflare Email Sending.
const NOTIFY_TO = 'founders@phaserobotics.cc'
const NOTIFY_FROM = { email: 'requests@notify.phaserobotics.cc', name: 'Phase Robotics website' }

const MAX_BODY_BYTES = 10_000
const LIMITS = { name: 120, email: 200, company: 160, message: 2000 }
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

const CREATE_TABLE = `CREATE TABLE IF NOT EXISTS access_requests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  created_at TEXT NOT NULL,
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  company TEXT NOT NULL,
  message TEXT NOT NULL,
  country TEXT
)`

// The table is created on first use, once per Worker instance.
let tableReady: Promise<unknown> | undefined

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  })
}

function field(data: Record<string, unknown>, key: keyof typeof LIMITS) {
  const value = data[key]
  return typeof value === 'string' ? value.trim() : ''
}

async function handleAccess(request: Request, env: Env, ctx: Context) {
  if (request.method !== 'POST') return json({ error: 'Method not allowed.' }, 405)

  // Only the site's own pages may post here.
  const origin = request.headers.get('origin')
  if (origin && new URL(origin).host !== new URL(request.url).host) {
    return json({ error: 'Forbidden.' }, 403)
  }

  const ip = request.headers.get('cf-connecting-ip') ?? 'unknown'
  if (env.ACCESS_LIMITER) {
    const { success } = await env.ACCESS_LIMITER.limit({ key: ip })
    if (!success) return json({ error: 'Too many requests. Please try again in a minute.' }, 429)
  }

  const raw = await request.text()
  if (raw.length > MAX_BODY_BYTES) return json({ error: 'That message is too long.' }, 413)

  let data: Record<string, unknown>
  try {
    const parsed: unknown = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('not an object')
    data = parsed as Record<string, unknown>
  } catch {
    return json({ error: 'Invalid request.' }, 400)
  }

  // Hidden field that people never see or fill in. Bots do, so their
  // submissions are accepted and dropped.
  if (typeof data.website === 'string' && data.website !== '') return json({ ok: true })

  const name = field(data, 'name')
  const email = field(data, 'email')
  const company = field(data, 'company')
  const message = field(data, 'message')

  if (!name || !email || !company || !message) return json({ error: 'Please fill in every field.' }, 400)
  if (!EMAIL_PATTERN.test(email)) return json({ error: 'That email address does not look right.' }, 400)
  if (
    name.length > LIMITS.name ||
    email.length > LIMITS.email ||
    company.length > LIMITS.company ||
    message.length > LIMITS.message
  ) {
    return json({ error: 'One of the fields is too long.' }, 400)
  }

  const country = (request as Request & { cf?: { country?: string } }).cf?.country ?? null

  try {
    tableReady ??= env.DB.prepare(CREATE_TABLE).run()
    await tableReady
    await env.DB.prepare(
      'INSERT INTO access_requests (created_at, name, email, company, message, country) VALUES (?, ?, ?, ?, ?, ?)',
    )
      .bind(new Date().toISOString(), name, email, company, message, country)
      .run()
  } catch (error) {
    tableReady = undefined
    console.error('Could not store access request', error)
    return json({ error: 'We could not save your request. Please email us instead.' }, 500)
  }

  // The request is already saved, so a failed email only gets logged.
  if (env.EMAIL) {
    const text = [
      `Name: ${name}`,
      `Email: ${email}`,
      `Company: ${company}`,
      `Country: ${country ?? 'unknown'}`,
      '',
      message,
      '',
      'Reply to this email to answer them directly.',
    ].join('\n')
    ctx.waitUntil(
      env.EMAIL.send({
        to: NOTIFY_TO,
        from: NOTIFY_FROM,
        replyTo: { email, name },
        // Line breaks are not allowed in a subject.
        subject: `Early access request: ${name}, ${company}`.replace(/[\r\n]+/g, ' '),
        text,
      }).catch((error) => console.error('Could not send notification email', error)),
    )
  }

  return json({ ok: true })
}

export default {
  async fetch(request: Request, env: Env, ctx: Context): Promise<Response> {
    const { pathname } = new URL(request.url)
    if (pathname === '/api/access') return handleAccess(request, env, ctx)
    if (pathname.startsWith('/api/')) return json({ error: 'Not found.' }, 404)
    return env.ASSETS.fetch(request)
  },
}

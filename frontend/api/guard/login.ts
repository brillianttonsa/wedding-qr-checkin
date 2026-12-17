import type { VercelRequest, VercelResponse } from '../../server/vercel-types'
import { createHash } from 'node:crypto'
import { compare } from 'bcryptjs'
import { createGuardSession, setGuardCookie } from '../../server/guard-auth'
import { ApiError, respondWithError, setPrivateResponseHeaders } from '../../server/http'
import { getNeonSql } from '../../server/neon'

interface LoginBody {
  username?: unknown
  password?: unknown
}

function clientIp(request: VercelRequest): string {
  const forwarded = request.headers['x-forwarded-for']
  const value = Array.isArray(forwarded) ? forwarded[0] : forwarded
  return value?.split(',')[0]?.trim() || 'unknown'
}

export default async function handler(request: VercelRequest, response: VercelResponse) {
  setPrivateResponseHeaders(response)
  if (request.method !== 'POST') {
    response.setHeader('Allow', 'POST')
    response.status(405).json({ error: 'Method not allowed.' })
    return
  }

  try {
    const body = request.body as LoginBody
    const username = typeof body?.username === 'string' ? body.username.trim().toLowerCase() : ''
    const password = typeof body?.password === 'string' ? body.password : ''
    if (!username || username.length > 80 || !password || new TextEncoder().encode(password).length > 72) {
      throw new ApiError(400, 'Enter a valid username and password.')
    }

    const sql = getNeonSql()
    const ipHash = createHash('sha256').update(clientIp(request)).digest('hex')
    const attempts = await sql`
      INSERT INTO guard_login_attempts (ip_hash, attempts, window_started_at)
      VALUES (${ipHash}, 1, now())
      ON CONFLICT (ip_hash) DO UPDATE
      SET attempts = CASE
            WHEN guard_login_attempts.window_started_at < now() - interval '15 minutes' THEN 1
            ELSE guard_login_attempts.attempts + 1
          END,
          window_started_at = CASE
            WHEN guard_login_attempts.window_started_at < now() - interval '15 minutes' THEN now()
            ELSE guard_login_attempts.window_started_at
          END
      RETURNING attempts
    `
    if (Number(attempts[0]?.attempts) > 10) {
      throw new ApiError(429, 'Too many sign-in attempts. Try again in 15 minutes.')
    }

    const matches = await sql`
      SELECT id, username, password_hash, role
      FROM remote_guards
      WHERE username = ${username} AND is_active = TRUE
      LIMIT 1
    `
    const guard = matches[0] as {
      id: number
      username: string
      password_hash: string
      role: 'ADMIN' | 'GUARD'
    } | undefined
    if (!guard || !(await compare(password, guard.password_hash))) {
      throw new ApiError(401, 'The username or password is incorrect.')
    }

    await sql`DELETE FROM guard_login_attempts WHERE ip_hash = ${ipHash}`
    setGuardCookie(response, await createGuardSession(guard.id, guard.username))
    response.status(200).json({
      guard: { id: guard.id, username: guard.username, role: guard.role },
    })
  } catch (error) {
    respondWithError(response, error)
  }
}

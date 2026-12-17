import type { VercelRequest, VercelResponse } from './vercel-types'
import { jwtVerify, SignJWT } from 'jose'
import { ApiError } from './http'
import { getNeonSql } from './neon'

const COOKIE_NAME = 'gather_guard_session'
const SESSION_SECONDS = 8 * 60 * 60

function sessionSecret(): Uint8Array {
  const secret = process.env.GUARD_SESSION_SECRET
  if (!secret || new TextEncoder().encode(secret).length < 32) {
    throw new Error('GUARD_SESSION_SECRET must be at least 32 bytes')
  }
  return new TextEncoder().encode(secret)
}

function readCookie(request: VercelRequest, name: string): string | undefined {
  const cookieHeader = request.headers.cookie
  if (!cookieHeader) return undefined
  const prefix = `${name}=`
  const cookie = cookieHeader.split(';').map((part) => part.trim()).find((part) => part.startsWith(prefix))
  return cookie ? decodeURIComponent(cookie.slice(prefix.length)) : undefined
}

function cookieOptions(maxAge: number): string {
  const secure =
    process.env.VERCEL === '1' || process.env.NODE_ENV === 'production'
      ? '; Secure'
      : ''
  return `HttpOnly; SameSite=Strict; Path=/; Max-Age=${maxAge}${secure}`
}

export async function createGuardSession(id: number, username: string): Promise<string> {
  return new SignJWT({ username })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(String(id))
    .setIssuedAt()
    .setExpirationTime(`${SESSION_SECONDS}s`)
    .sign(sessionSecret())
}

export function setGuardCookie(response: VercelResponse, token: string): void {
  response.setHeader(
    'Set-Cookie',
    `${COOKIE_NAME}=${encodeURIComponent(token)}; ${cookieOptions(SESSION_SECONDS)}`,
  )
}

export function clearGuardCookie(response: VercelResponse): void {
  response.setHeader(
    'Set-Cookie',
    `${COOKIE_NAME}=; ${cookieOptions(0)}`,
  )
}

export interface GuardSession {
  id: number
  username: string
  role: 'ADMIN' | 'GUARD'
}

export async function requireGuard(request: VercelRequest): Promise<GuardSession> {
  const token = readCookie(request, COOKIE_NAME)
  if (!token) throw new ApiError(401, 'Please sign in as a guard.')

  let id: number
  try {
    const { payload } = await jwtVerify(token, sessionSecret())
    id = Number(payload.sub)
    if (!Number.isSafeInteger(id) || id < 1) throw new Error('Invalid session subject')
  } catch {
    throw new ApiError(401, 'Your guard session has expired. Please sign in again.')
  }

  const sql = getNeonSql()
  const guards = await sql`
    SELECT id, username, role
    FROM remote_guards
    WHERE id = ${id} AND is_active = TRUE
    LIMIT 1
  `
  const guard = guards[0] as GuardSession | undefined
  if (!guard) throw new ApiError(401, 'Your guard account is not active.')
  return guard
}

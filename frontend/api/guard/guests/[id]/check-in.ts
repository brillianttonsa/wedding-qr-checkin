import type { VercelRequest, VercelResponse } from '../../../../server/vercel-types'
import { requireGuard } from '../../../../server/guard-auth'
import {
  ApiError,
  respondWithError,
  setPrivateResponseHeaders,
} from '../../../../server/http'
import { getNeonSql } from '../../../../server/neon'

export default async function handler(request: VercelRequest, response: VercelResponse) {
  setPrivateResponseHeaders(response)
  if (request.method !== 'POST') {
    response.setHeader('Allow', 'POST')
    response.status(405).json({ error: 'Method not allowed.' })
    return
  }
  try {
    await requireGuard(request)
    const rawId = request.query.id
    const id = typeof rawId === 'string' ? Number(rawId) : Number.NaN
    if (!Number.isSafeInteger(id) || id < 1) throw new ApiError(400, 'Invalid guest id.')

    const sql = getNeonSql()
    const updated = await sql`
      UPDATE remote_guests
      SET checked_in = TRUE, checked_in_at = now()
      WHERE id = ${id} AND checked_in = FALSE
      RETURNING id, full_name AS "fullName", gender, who,
        checked_in AS "checkedIn", checked_in_at AS "checkedInAt"
    `
    if (updated.length) {
      response.status(200).json({ status: 'CHECKED_IN', guest: updated[0] })
      return
    }

    const existing = await sql`
      SELECT id, full_name AS "fullName", gender, who,
        checked_in AS "checkedIn", checked_in_at AS "checkedInAt"
      FROM remote_guests
      WHERE id = ${id}
      LIMIT 1
    `
    if (!existing.length) throw new ApiError(404, 'Guest not found.')
    response.status(409).json({ status: 'ALREADY_CHECKED_IN', guest: existing[0] })
  } catch (error) {
    respondWithError(response, error)
  }
}

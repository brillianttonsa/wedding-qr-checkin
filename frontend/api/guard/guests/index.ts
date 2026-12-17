import type { VercelRequest, VercelResponse } from '../../../server/vercel-types'
import { requireGuard } from '../../../server/guard-auth'
import {
  ApiError,
  respondWithError,
  setPrivateResponseHeaders,
} from '../../../server/http'
import { getNeonSql } from '../../../server/neon'

export default async function handler(request: VercelRequest, response: VercelResponse) {
  setPrivateResponseHeaders(response)
  if (request.method !== 'GET') {
    response.setHeader('Allow', 'GET')
    response.status(405).json({ error: 'Method not allowed.' })
    return
  }
  try {
    await requireGuard(request)
    const query = request.query.search
    const search = typeof query === 'string' ? query.trim() : ''
    if (search.length > 160) throw new ApiError(400, 'Search text is too long.')
    const sql = getNeonSql()
    const guests = search
      ? await sql`
          SELECT id, full_name AS "fullName", gender, who,
            checked_in AS "checkedIn", checked_in_at AS "checkedInAt"
          FROM remote_guests
          WHERE full_name ILIKE ${`%${search}%`}
          ORDER BY lower(full_name), id
          LIMIT 1000
        `
      : await sql`
          SELECT id, full_name AS "fullName", gender, who,
            checked_in AS "checkedIn", checked_in_at AS "checkedInAt"
          FROM remote_guests
          ORDER BY lower(full_name), id
          LIMIT 1000
        `
    response.status(200).json({ guests })
  } catch (error) {
    respondWithError(response, error)
  }
}

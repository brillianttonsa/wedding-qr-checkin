import { ApiError, errorResponse, jsonResponse } from '../server/http.ts'
import { requireGuestGender } from '../server/auth.ts'
import { getDatabase } from '../server/database.ts'

export async function GET(request: Request): Promise<Response> {
  try {
    const gender = requireGuestGender(request)
    const search = new URL(request.url).searchParams.get('search')?.trim() ?? ''
    if (search.length > 160) throw new ApiError(400, 'Search text is too long.')

    const sql = getDatabase()
    const [guests, stats] = await Promise.all([
      search
        ? sql`
          SELECT id, full_name AS "fullName", gender, who,
            checked_in AS "checkedIn", checked_in_at AS "checkedInAt"
          FROM remote_guests
          WHERE gender = ${gender} AND full_name ILIKE ${`%${search}%`}
          ORDER BY lower(full_name), id
          LIMIT 1000
        `
        : sql`
          SELECT id, full_name AS "fullName", gender, who,
            checked_in AS "checkedIn", checked_in_at AS "checkedInAt"
          FROM remote_guests
          WHERE gender = ${gender}
          ORDER BY lower(full_name), id
          LIMIT 1000
        `,
      sql`
        SELECT COUNT(*)::int AS total,
          COUNT(*) FILTER (WHERE checked_in)::int AS "checkedIn",
          COUNT(*) FILTER (WHERE NOT checked_in)::int AS waiting
        FROM remote_guests
        WHERE gender = ${gender}
      `,
    ])

    return jsonResponse({ guests, stats: stats[0] })
  } catch (error) {
    return errorResponse(error)
  }
}

export async function POST(request: Request): Promise<Response> {
  try {
    const gender = requireGuestGender(request)
    const body: unknown = await request.json().catch(() => null)
    if (
      typeof body !== 'object' ||
      body === null ||
      !('id' in body) ||
      typeof body.id !== 'number' ||
      !Number.isSafeInteger(body.id) ||
      body.id < 1
    ) {
      throw new ApiError(400, 'A valid guest id is required.')
    }

    const sql = getDatabase()
    const updated = await sql`
      UPDATE remote_guests
      SET checked_in = TRUE, checked_in_at = now()
      WHERE id = ${body.id} AND gender = ${gender} AND checked_in = FALSE
      RETURNING id, full_name AS "fullName", gender, who,
        checked_in AS "checkedIn", checked_in_at AS "checkedInAt"
    `
    if (updated.length) {
      return jsonResponse({ status: 'CHECKED_IN', guest: updated[0] })
    }

    const existing = await sql`
      SELECT id, full_name AS "fullName", gender, who,
        checked_in AS "checkedIn", checked_in_at AS "checkedInAt"
      FROM remote_guests
      WHERE id = ${body.id} AND gender = ${gender}
      LIMIT 1
    `
    if (!existing.length) throw new ApiError(404, 'Guest not found.')
    return jsonResponse({ status: 'ALREADY_CHECKED_IN', guest: existing[0] })
  } catch (error) {
    return errorResponse(error)
  }
}

import { ApiError, errorResponse, jsonResponse } from '../server/http.ts'
import { getDatabase } from '../server/database.ts'

export async function GET(request: Request): Promise<Response> {
  try {
    const params = new URL(request.url).searchParams
    const search = params.get('search')?.trim() ?? ''
    const genderParam = params.get('gender')
    if (search.length > 160) throw new ApiError(400, 'Search text is too long.')
    if (genderParam !== null && genderParam !== 'M' && genderParam !== 'F') {
      throw new ApiError(400, 'Gender must be M or F.')
    }

    const sql = getDatabase()
    const gender = genderParam ?? undefined
    const getGuests = () => {
      if (gender && search) {
        return sql`
          SELECT id, full_name AS "fullName", gender, who,
            checked_in AS "checkedIn", checked_in_at AS "checkedInAt"
          FROM remote_guests
          WHERE gender = ${gender} AND full_name ILIKE ${`%${search}%`}
          ORDER BY lower(full_name), id
          LIMIT 1000
        `
      }
      if (gender) {
        return sql`
          SELECT id, full_name AS "fullName", gender, who,
            checked_in AS "checkedIn", checked_in_at AS "checkedInAt"
          FROM remote_guests
          WHERE gender = ${gender}
          ORDER BY lower(full_name), id
          LIMIT 1000
        `
      }
      if (search) {
        return sql`
          SELECT id, full_name AS "fullName", gender, who,
            checked_in AS "checkedIn", checked_in_at AS "checkedInAt"
          FROM remote_guests
          WHERE full_name ILIKE ${`%${search}%`}
          ORDER BY lower(full_name), id
          LIMIT 1000
        `
      }
      return sql`
        SELECT id, full_name AS "fullName", gender, who,
          checked_in AS "checkedIn", checked_in_at AS "checkedInAt"
        FROM remote_guests
        ORDER BY lower(full_name), id
        LIMIT 1000
      `
    }
    const [guests, statsRows] = await Promise.all([
      getGuests(),
      sql`
        SELECT gender, COUNT(*)::int AS total,
          COUNT(*) FILTER (WHERE checked_in)::int AS "checkedIn",
          COUNT(*) FILTER (WHERE NOT checked_in)::int AS waiting
        FROM remote_guests
        GROUP BY gender
      `,
    ])

    const stats = {
      M: { total: 0, checkedIn: 0, waiting: 0 },
      F: { total: 0, checkedIn: 0, waiting: 0 },
    }
    for (const row of statsRows) {
      const rowGender: unknown = row.gender
      if (rowGender === 'M' || rowGender === 'F') {
        stats[rowGender] = {
          total: Number(row.total),
          checkedIn: Number(row.checkedIn),
          waiting: Number(row.waiting),
        }
      }
    }
    return jsonResponse({ guests, stats })
  } catch (error) {
    return errorResponse(error)
  }
}

export async function POST(request: Request): Promise<Response> {
  try {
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
      WHERE id = ${body.id} AND checked_in = FALSE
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
      WHERE id = ${body.id}
      LIMIT 1
    `
    if (!existing.length) throw new ApiError(404, 'Guest not found.')
    return jsonResponse({ status: 'ALREADY_CHECKED_IN', guest: existing[0] })
  } catch (error) {
    return errorResponse(error)
  }
}

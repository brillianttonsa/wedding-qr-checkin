import { genderForPin } from '../server/auth.ts'
import { ApiError, errorResponse, jsonResponse } from '../server/http.ts'

export async function POST(request: Request): Promise<Response> {
  try {
    const body: unknown = await request.json().catch(() => null)
    if (
      typeof body !== 'object' ||
      body === null ||
      !('pin' in body) ||
      typeof body.pin !== 'string'
    ) {
      throw new ApiError(400, 'Enter a PIN.')
    }

    const gender = genderForPin(body.pin)
    return jsonResponse({ gender })
  } catch (error) {
    return errorResponse(error)
  }
}

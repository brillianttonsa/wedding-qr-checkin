import type { VercelRequest, VercelResponse } from '../../server/vercel-types'
import { requireGuard } from '../../server/guard-auth'
import { respondWithError, setPrivateResponseHeaders } from '../../server/http'

export default async function handler(request: VercelRequest, response: VercelResponse) {
  setPrivateResponseHeaders(response)
  if (request.method !== 'GET') {
    response.setHeader('Allow', 'GET')
    response.status(405).json({ error: 'Method not allowed.' })
    return
  }
  try {
    response.status(200).json({ guard: await requireGuard(request) })
  } catch (error) {
    respondWithError(response, error)
  }
}

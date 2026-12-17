import type { VercelRequest, VercelResponse } from '../../server/vercel-types'
import { clearGuardCookie } from '../../server/guard-auth'
import { setPrivateResponseHeaders } from '../../server/http'

export default function handler(request: VercelRequest, response: VercelResponse) {
  setPrivateResponseHeaders(response)
  if (request.method !== 'POST') {
    response.setHeader('Allow', 'POST')
    response.status(405).json({ error: 'Method not allowed.' })
    return
  }
  clearGuardCookie(response)
  response.status(200).json({ status: 'SIGNED_OUT' })
}

import type { VercelResponse } from './vercel-types'

export class ApiError extends Error {
  constructor(
    readonly statusCode: number,
    message: string,
  ) {
    super(message)
  }
}

export function setPrivateResponseHeaders(response: VercelResponse): void {
  response.setHeader('Cache-Control', 'private, no-store')
  response.setHeader('Pragma', 'no-cache')
}

export function respondWithError(response: VercelResponse, error: unknown) {
  if (error instanceof ApiError) {
    response.status(error.statusCode).json({ error: error.message })
    return
  }
  console.error('Remote guard API request failed', {
    name: error instanceof Error ? error.name : 'UnknownError',
  })
  response.status(500).json({ error: 'The remote check-in service failed.' })
}

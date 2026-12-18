const noStoreHeaders = { 'Cache-Control': 'no-store' }

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message)
  }
}

export function jsonResponse(body: unknown, status = 200, extraHeaders: HeadersInit = {}): Response {
  const headers = new Headers(noStoreHeaders)
  headers.set('Content-Type', 'application/json; charset=utf-8')
  new Headers(extraHeaders).forEach((value, name) => headers.set(name, value))
  return new Response(JSON.stringify(body), { status, headers })
}

export function errorResponse(error: unknown): Response {
  if (error instanceof ApiError) {
    return jsonResponse({ error: error.message }, error.status)
  }

  const name = error instanceof Error ? error.name : 'UnknownError'
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String(error.code)
      : undefined
  const message =
    error instanceof Error
      ? error.message.replace(/postgres(?:ql)?:\/\/[^\s"'<>]+/gi, '[redacted connection string]')
      : 'Unknown error'
  console.error('Guest API request failed', { name, code, message })
  return jsonResponse({ error: 'The guest check-in service failed.' }, 500)
}

import type { IncomingMessage, ServerResponse } from 'node:http'
import type { Plugin } from 'vite'
import { GET as getHealth } from '../api/health.ts'
import { GET as getGuests, POST as checkInGuest } from '../api/guest.ts'
import { POST as login } from '../api/auth.ts'

type ApiHandler = (request: Request) => Promise<Response> | Response

async function readBody(request: IncomingMessage): Promise<Buffer> {
  const chunks: Buffer[] = []
  for await (const chunk of request) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk))
  }
  return Buffer.concat(chunks)
}

async function sendResponse(response: Response, target: ServerResponse): Promise<void> {
  target.statusCode = response.status
  response.headers.forEach((value, name) => target.setHeader(name, value))
  target.end(Buffer.from(await response.arrayBuffer()))
}

function sendFailure(target: ServerResponse): void {
  if (target.headersSent) {
    target.destroy()
    return
  }
  target.statusCode = 500
  target.setHeader('Content-Type', 'application/json; charset=utf-8')
  target.setHeader('Cache-Control', 'no-store')
  target.end(JSON.stringify({ error: 'The local guest API failed.' }))
}

export function guestDevApi(): Plugin {
  return {
    name: 'guest-dev-api',
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        const url = new URL(request.url ?? '/', 'http://localhost')
        let handler: ApiHandler | undefined
        if (url.pathname === '/api/health' && request.method === 'GET') {
          handler = getHealth
        } else if (url.pathname === '/api/auth' && request.method === 'POST') {
          handler = login
        } else if (url.pathname === '/api/guest' && request.method === 'GET') {
          handler = getGuests
        } else if (url.pathname === '/api/guest' && request.method === 'POST') {
          handler = checkInGuest
        }

        if (!handler) {
          next()
          return
        }

        void (async () => {
          const body =
            request.method === 'POST' ? (await readBody(request)).toString('utf8') : undefined
          const headers = new Headers({
            'Content-Type': request.headers['content-type']?.toString() ?? 'application/json',
          })
          const guestPin = request.headers['x-guest-pin']
          if (typeof guestPin === 'string') headers.set('X-Guest-Pin', guestPin)
          const webRequest = new Request(url, {
            method: request.method,
            headers,
            body,
          })
          await sendResponse(await handler(webRequest), response)
        })().catch((error: unknown) => {
          const name = error instanceof Error ? error.name : 'UnknownError'
          console.error('Local guest API failed', { name })
          sendFailure(response)
        })
      })
    },
  }
}

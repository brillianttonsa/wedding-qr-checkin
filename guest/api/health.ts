import { jsonResponse } from '../server/http.ts'

// export function GET(): Response {
//   return jsonResponse({
//     status: 'ok',
//     neonConfigured: Boolean(process.env.NEON_DATABASE_URL),
//   })
// }
export function GET(): Response {
  return Response.json({
    status: 'ok',
    message: 'Vercel API function is running',
    node: process.version,
  })
}

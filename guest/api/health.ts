import { jsonResponse } from '../server/http.ts'

export function GET(): Response {
  return jsonResponse({
    status: 'ok',
    neonConfigured: Boolean("postgresql://neondb_owner:npg_Vxbm5vsyqK3S@ep-damp-cake-bjhmlajv-pooler.c-3.eu-west-2.aws.neon.tech/neondb?sslmode=require&channel_binding=require"),
  })
}

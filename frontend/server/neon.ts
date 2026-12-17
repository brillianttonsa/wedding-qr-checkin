import { neon } from '@neondatabase/serverless'

export function getNeonSql() {
  const connectionString = "postgresql://neondb_owner:npg_Vxbm5vsyqK3S@ep-damp-cake-bjhmlajv-pooler.c-3.eu-west-2.aws.neon.tech/neondb?sslmode=require&channel_binding=require";
  if (!connectionString) {
    throw new Error('NEON_DATABASE_URL is not configured for Vercel functions')
  }
  return neon(connectionString)
}

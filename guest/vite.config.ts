import { loadEnv, defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { guestDevApi } from './server/dev-api.ts'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  if (!process.env.NEON_DATABASE_URL && env.NEON_DATABASE_URL) {
    process.env.NEON_DATABASE_URL = env.NEON_DATABASE_URL
  }

  return {
    plugins: [react(), guestDevApi()],
  }
})

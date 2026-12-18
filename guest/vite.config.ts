import { loadEnv, defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { guestDevApi } from './server/dev-api.ts'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  for (const key of ['NEON_DATABASE_URL', 'GUEST_M_PIN', 'GUEST_F_PIN'] as const) {
    if (!process.env[key] && env[key]) process.env[key] = env[key]
  }

  return {
    plugins: [react(), guestDevApi()],
  }
})

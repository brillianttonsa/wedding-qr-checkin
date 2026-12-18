import { jsonResponse } from '../server/http.ts'

export function GET(): Response {
  const malePin = process.env.GUEST_M_PIN
  const femalePin = process.env.GUEST_F_PIN
  return jsonResponse({
    status: 'ok',
    neonConfigured: Boolean(process.env.NEON_DATABASE_URL),
    pinsConfigured:
      Boolean(malePin && femalePin) &&
      malePin !== femalePin &&
      /^\d{6,12}$/.test(malePin ?? '') &&
      /^\d{6,12}$/.test(femalePin ?? ''),
  })
}

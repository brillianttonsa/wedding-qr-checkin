import { timingSafeEqual } from 'node:crypto'
import { ApiError } from './http.ts'

export type GuestGender = 'M' | 'F'

const PIN_PATTERN = /^\d{6,12}$/

function getPins(): Record<GuestGender, string> {
  const malePin = process.env.GUEST_M_PIN
  const femalePin = process.env.GUEST_F_PIN
  if (
    !malePin ||
    !femalePin ||
    !PIN_PATTERN.test(malePin) ||
    !PIN_PATTERN.test(femalePin) ||
    malePin === femalePin
  ) {
    throw new Error('Set distinct 6-12 digit GUEST_M_PIN and GUEST_F_PIN values.')
  }
  return { M: malePin, F: femalePin }
}

export function genderForPin(pin: string): GuestGender {
  const pins = getPins()
  const pinBytes = Buffer.from(pin)
  const maleBytes = Buffer.from(pins.M)
  const femaleBytes = Buffer.from(pins.F)
  if (pinBytes.length === maleBytes.length && timingSafeEqual(pinBytes, maleBytes)) return 'M'
  if (pinBytes.length === femaleBytes.length && timingSafeEqual(pinBytes, femaleBytes)) return 'F'
  throw new ApiError(401, 'That PIN is incorrect.')
}

export function requireGuestGender(request: Request): GuestGender {
  const pin = request.headers.get('x-guest-pin')
  if (!pin) throw new ApiError(401, 'Enter the matching guest PIN to continue.')
  return genderForPin(pin)
}

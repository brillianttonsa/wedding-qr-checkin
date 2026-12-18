
import { timingSafeEqual } from 'node:crypto'
import { ApiError } from './http.ts'

export type GuestGender = 'M' | 'F'

const PIN_PATTERN = /^\d{6,12}$/

const PINS: Record<GuestGender, string> = {
  M: '123456789',
  F: '987654321',
}

function getPins(): Record<GuestGender, string> {
  if (
    !PIN_PATTERN.test(PINS.M) ||
    !PIN_PATTERN.test(PINS.F) ||
    PINS.M === PINS.F
  ) {
    throw new ApiError(
      503,
      'Guest PIN access is not configured correctly on this server.'
    )
  }

  return PINS
}

export function genderForPin(pin: string): GuestGender {
  const pins = getPins()
  const pinBytes = Buffer.from(pin)

  for (const gender of ['M', 'F'] as const) {
    const expectedBytes = Buffer.from(pins[gender])

    if (
      pinBytes.length === expectedBytes.length &&
      timingSafeEqual(pinBytes, expectedBytes)
    ) {
      return gender
    }
  }

  throw new ApiError(401, 'That PIN is incorrect.')
}

export function requireGuestGender(request: Request): GuestGender {
  const pin = request.headers.get('x-guest-pin')

  if (!pin) {
    throw new ApiError(401, 'Enter the matching guest PIN to continue.')
  }

  return genderForPin(pin)
}

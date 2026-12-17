export type UserRole = 'ADMIN' | 'GUARD'

export interface AuthUser {
  id: string
  username: string
  role: UserRole
}

export interface LoginResponse {
  accessToken: string
  user: AuthUser
}

export interface Guest {
  id: string
  fullName: string
  gender: 'M' | 'F' | null
  who: string | null
  cardSent: boolean
  createdAt: string
  invitationId: string | null
  invitationStatus: 'ACTIVE' | 'REVOKED' | null
  checkedInAt: string | null
  qrDownloadUrl: string | null
}

export interface IssuedInvitation {
  guest: Pick<Guest, 'id' | 'fullName'>
  invitation: { id: string; qrFileName: string }
  qrDownloadUrl: string
}

export interface DashboardStatistics {
  totalGuests: number
  admitted: number
  notAdmitted: number
  revoked: number
  maleGuests: number
  femaleGuests: number
  byWho: Array<{
    who: string | null
    totalGuests: number
    admitted: number
    notAdmitted: number
    maleGuests: number
    femaleGuests: number
    cardsSent: number
  }>
}

export interface NeonSyncSummary {
  confirmedRetrieved: number
  localUpdated: number
  alreadyEntered: number
  unmatched: number
  ambiguous: number
  failedUpdates: number
  unmatchedGuests: string[]
  ambiguousGuests: Array<{
    fullName: string
    gender: string | null
    who: string | null
    matchingLocalGuests: number
  }>
  failedGuestUpdates: Array<{ fullName: string; reason: string }>
}

export interface VerificationResult {
  status: 'VALID'
  invitationId: string
  guestName: string
}

export interface RejectedVerification {
  status: 'INVALID' | 'REVOKED' | 'ALREADY_USED'
}

export type VerifyResponse = VerificationResult | RejectedVerification

export interface ConfirmResponse {
  status: 'CONFIRMED'
  guestName: string
  checkedInAt: string
}

export type ConfirmResult =
  | ConfirmResponse
  | { status: 'INVALID' | 'REVOKED' | 'ALREADY_USED' }

export interface ImportResult {
  successful: IssuedInvitation[]
  failed: Array<{ row: number; error: string }>
}

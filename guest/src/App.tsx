import { useEffect, useState, type FormEvent } from 'react'

interface Guest {
  id: number
  fullName: string
  gender: 'M' | 'F'
  who: string
  checkedIn: boolean
  checkedInAt: string | null
}

interface CheckInResponse {
  status: 'CHECKED_IN' | 'ALREADY_CHECKED_IN'
  guest: Guest
}

interface GuestStats {
  total: number
  checkedIn: number
  waiting: number
}

type Gender = 'M' | 'F'

function isGender(value: unknown): value is Gender {
  return value === 'M' || value === 'F'
}

function isGuest(value: unknown): value is Guest {
  if (typeof value !== 'object' || value === null) return false
  return (
    'id' in value &&
    typeof value.id === 'number' &&
    'fullName' in value &&
    typeof value.fullName === 'string' &&
    'gender' in value &&
    (value.gender === 'M' || value.gender === 'F') &&
    'who' in value &&
    typeof value.who === 'string' &&
    'checkedIn' in value &&
    typeof value.checkedIn === 'boolean' &&
    'checkedInAt' in value &&
    (typeof value.checkedInAt === 'string' || value.checkedInAt === null)
  )
}

function isGuestStats(value: unknown): value is GuestStats {
  if (typeof value !== 'object' || value === null) return false
  return (
    'total' in value &&
    typeof value.total === 'number' &&
    Number.isInteger(value.total) &&
    value.total >= 0 &&
    'checkedIn' in value &&
    typeof value.checkedIn === 'number' &&
    Number.isInteger(value.checkedIn) &&
    value.checkedIn >= 0 &&
    'waiting' in value &&
    typeof value.waiting === 'number' &&
    Number.isInteger(value.waiting) &&
    value.waiting >= 0 &&
    value.total === value.checkedIn + value.waiting
  )
}

function getErrorMessage(body: unknown, status: number): string {
  if (
    typeof body === 'object' &&
    body !== null &&
    'error' in body &&
    typeof body.error === 'string'
  ) {
    return body.error
  }
  return `Request failed (${status}).`
}

async function readJson(response: Response): Promise<unknown> {
  return response.json().catch(() => null)
}

export default function App() {
  const [gender, setGender] = useState<Gender | null>(null)
  const [authPending, setAuthPending] = useState(false)
  const [pin, setPin] = useState('')
  const [accessPin, setAccessPin] = useState('')
  const [authError, setAuthError] = useState('')
  const [searchInput, setSearchInput] = useState('')
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<'all' | 'waiting' | 'entered'>('all')
  const [guests, setGuests] = useState<Guest[]>([])
  const [stats, setStats] = useState<GuestStats | null>(null)
  const [loading, setLoading] = useState(true)
  const [refreshKey, setRefreshKey] = useState(0)
  const [checkingInId, setCheckingInId] = useState<number | null>(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  useEffect(() => {
    const controller = new AbortController()

    async function loadGuests() {
      if (!gender || !accessPin) {
        setGuests([])
        setStats(null)
        setLoading(false)
        return
      }
      setLoading(true)
      setError('')
      try {
        const query = search ? `?search=${encodeURIComponent(search)}` : ''
        const response = await fetch(`/api/guest${query}`, {
          headers: { 'X-Guest-Pin': accessPin },
          signal: controller.signal,
        })
        const body = await readJson(response)
        if (!response.ok) throw new Error(getErrorMessage(body, response.status))
        if (
          typeof body !== 'object' ||
          body === null ||
          !('guests' in body) ||
          !Array.isArray(body.guests) ||
          !body.guests.every(isGuest) ||
          !('stats' in body) ||
          !isGuestStats(body.stats)
        ) {
          throw new Error('The guest service returned an invalid response.')
        }
        setGuests(body.guests)
        setStats(body.stats)
      } catch (requestError) {
        if (!controller.signal.aborted) {
          setStats(null)
          setError(requestError instanceof Error ? requestError.message : 'Unable to load guests.')
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false)
      }
    }

    void loadGuests()
    return () => controller.abort()
  }, [accessPin, gender, search, refreshKey])

  async function submitPin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setAuthPending(true)
    setAuthError('')
    try {
      const response = await fetch('/api/auth', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ pin }),
      })
      const body: unknown = await readJson(response)
      if (!response.ok) throw new Error(getErrorMessage(body, response.status))
      if (
        typeof body !== 'object' ||
        body === null ||
        !('gender' in body) ||
        !isGender(body.gender)
      ) {
        throw new Error('The access service returned an invalid response.')
      }
      setGender(body.gender)
      setAccessPin(pin)
      setPin('')
    } catch (requestError) {
      setAuthError(requestError instanceof Error ? requestError.message : 'Unable to verify PIN.')
    } finally {
      setAuthPending(false)
    }
  }

  function logout() {
    setGender(null)
    setAccessPin('')
    setGuests([])
    setStats(null)
    setSearch('')
    setSearchInput('')
    setNotice('')
    setAuthError('')
  }

  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setNotice('')
    setSearch(searchInput.trim())
  }

  async function checkIn(guest: Guest) {
    setCheckingInId(guest.id)
    setError('')
    setNotice('')
    try {
      const response = await fetch('/api/guest', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          'X-Guest-Pin': accessPin,
        },
        body: JSON.stringify({ id: guest.id }),
      })
      const body = await readJson(response)
      if (!response.ok) throw new Error(getErrorMessage(body, response.status))
      if (
        typeof body !== 'object' ||
        body === null ||
        !('guest' in body) ||
        !isGuest(body.guest) ||
        !('status' in body) ||
        (body.status !== 'CHECKED_IN' && body.status !== 'ALREADY_CHECKED_IN')
      ) {
        throw new Error('The check-in service returned an invalid response.')
      }

      const result = body as CheckInResponse
      setGuests((current) =>
        current.map((item) => (item.id === result.guest.id ? result.guest : item)),
      )
      setNotice(
        result.status === 'CHECKED_IN'
          ? `${result.guest.fullName} has been checked in.`
          : `${result.guest.fullName} was already checked in.`,
      )
      setRefreshKey((current) => current + 1)
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Unable to check in guest.')
    } finally {
      setCheckingInId(null)
    }
  }

  const visibleGuests = guests.filter((guest) =>
    statusFilter === 'all' || (statusFilter === 'entered' ? guest.checkedIn : !guest.checkedIn),
  )

  if (!gender) {
    return (
      <main className="page">
        <section className="login-card">
          <div className="brand-mark" aria-hidden="true">G</div>
          <span className="eyebrow">GUEST ADMISSION</span>
          <h1>Enter your PIN</h1>
          <p>Use the M PIN for male guests or the F PIN for female guests.</p>
          {authError ? <div className="error" role="alert">{authError}</div> : null}
          <form className="login-form" onSubmit={submitPin}>
            <label htmlFor="guest-pin">Guard PIN</label>
            <input
              id="guest-pin"
              type="password"
              inputMode="numeric"
              pattern="[0-9]{6,12}"
              minLength={6}
              maxLength={12}
              autoComplete="current-password"
              value={pin}
              onChange={(event) => setPin(event.target.value)}
              required
            />
            <button type="submit" className="primary-button" disabled={authPending}>
              {authPending ? 'Checking PIN…' : 'Continue'}
            </button>
          </form>
        </section>
      </main>
    )
  }

  return (
    <main className="page">
      <header className="topbar">
        <div className="brand-mark" aria-hidden="true">G</div>
        <div className="brand-copy">
          <strong>Gather</strong>
          <span>GUEST ADMISSION</span>
        </div>
        <span className="access-label">{gender === 'M' ? 'M-only access' : 'F-only access'}</span>
        <button type="button" className="secondary-button logout-button" onClick={logout}>
          Sign out
        </button>
      </header>

      <section className="content">
        <div className="intro">
          <span className="eyebrow">WELCOME</span>
          <h1>Check in a {gender === 'M' ? 'male' : 'female'} guest</h1>
          <p>Search the guest list, confirm the person, then mark their arrival.</p>
        </div>

        <div className="public-warning" role="note">
          This PIN can only view and check in {gender === 'M' ? 'male' : 'female'} guests.
        </div>

        {stats ? (
          <section className="stats-grid" aria-label="Guest statistics">
            <article className="stat-card">
              <span>Total {gender === 'M' ? 'men' : 'women'}</span>
              <strong>{stats.total}</strong>
            </article>
            <article className="stat-card">
              <span>Checked in</span>
              <strong>{stats.checkedIn}</strong>
            </article>
            <article className="stat-card">
              <span>Remaining</span>
              <strong>{stats.waiting}</strong>
            </article>
          </section>
        ) : loading ? (
          <div className="stats-loading" role="status">Loading guest statistics…</div>
        ) : null}

        <form className="search-panel" onSubmit={submitSearch}>
          <label htmlFor="guest-search">Guest name</label>
          <div className="search-row">
            <input
              id="guest-search"
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
              placeholder="Type a guest name…"
              autoComplete="off"
            />
            <button type="submit" className="primary-button">Search</button>
            <button
              type="button"
              className="secondary-button"
              onClick={() => setRefreshKey((current) => current + 1)}
              disabled={loading}
            >
              Refresh
            </button>
          </div>
        </form>

        <div className="list-heading">
          <div>
            <h2>Guest list</h2>
            <span>{visibleGuests.length} shown</span>
          </div>
          <label className="filter-label">
            <span className="sr-only">Filter guests</span>
            <select
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value as typeof statusFilter)}
            >
              <option value="all">All guests</option>
              <option value="waiting">Not checked in</option>
              <option value="entered">Checked in</option>
            </select>
          </label>
        </div>

        {notice ? <div className="notice" role="status">{notice}</div> : null}
        {error ? <div className="error" role="alert">{error}</div> : null}
        {loading ? <div className="empty-state">Loading guests…</div> : null}
        {!loading && !error && visibleGuests.length === 0 ? (
          <div className="empty-state">
            {search ? 'No matching guests. Check the spelling and try again.' : 'No guests found.'}
          </div>
        ) : null}

        <div className="guest-list">
          {visibleGuests.map((guest) => (
            <article className={`guest-card${guest.checkedIn ? ' checked-in' : ''}`} key={guest.id}>
              <div className="guest-info">
                <h3>{guest.fullName}</h3>
                <p><span>{guest.gender}</span><span>{guest.who}</span></p>
              </div>
              {guest.checkedIn ? (
                <div className="guest-status">
                  <strong>Checked in</strong>
                  {guest.checkedInAt ? (
                    <span>
                      {new Date(guest.checkedInAt).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  ) : null}
                </div>
              ) : (
                <button
                  type="button"
                  className="primary-button"
                  onClick={() => void checkIn(guest)}
                  disabled={checkingInId === guest.id}
                >
                  {checkingInId === guest.id ? 'Checking in…' : 'Confirm entry'}
                </button>
              )}
            </article>
          ))}
        </div>
      </section>
      <footer>Guest list service</footer>
    </main>
  )
}

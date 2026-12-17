import { useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Check, LogOut, RefreshCw, Search, ShieldCheck } from 'lucide-react'

interface RemoteGuard {
  id: number
  username: string
  role: 'ADMIN' | 'GUARD'
}

interface RemoteGuest {
  id: number
  fullName: string
  gender: 'M' | 'F'
  who: string
  checkedIn: boolean
  checkedInAt: string | null
}

class RemoteApiError extends Error {
  readonly status: number

  constructor(
    message: string,
    status: number,
  ) {
    super(message)
    this.status = status
  }
}

async function remoteRequest<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response
  try {
    response = await fetch(path, {
      ...init,
      credentials: 'same-origin',
      headers: {
        Accept: 'application/json',
        ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
        ...init?.headers,
      },
    })
  } catch {
    throw new RemoteApiError('Cannot reach the remote check-in service.', 0)
  }

  const body: unknown = await response.json().catch(() => null)
  if (!response.ok) {
    const message =
      typeof body === 'object' && body !== null && 'error' in body && typeof body.error === 'string'
        ? body.error
        : `Request failed (${response.status}).`
    throw new RemoteApiError(message, response.status)
  }
  return body as T
}

const remoteApi = {
  session: () => remoteRequest<{ guard: RemoteGuard }>('/api/guard/session'),
  login: (username: string, password: string) =>
    remoteRequest<{ guard: RemoteGuard }>('/api/guard/login', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    }),
  logout: () => remoteRequest<{ status: string }>('/api/guard/logout', { method: 'POST' }),
  guests: (search: string) => {
    const query = search ? `?search=${encodeURIComponent(search)}` : ''
    return remoteRequest<{ guests: RemoteGuest[] }>(`/api/guard/guests${query}`)
  },
  checkIn: (id: number) =>
    remoteRequest<{ status: 'CHECKED_IN'; guest: RemoteGuest }>(
      `/api/guard/guests/${id}/check-in`,
      { method: 'POST', body: '{}' },
    ),
}

export function RemoteGuardPage() {
  const queryClient = useQueryClient()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [search, setSearch] = useState('')
  const [searchText, setSearchText] = useState('')
  const [statusFilter, setStatusFilter] = useState<'all' | 'waiting' | 'entered'>('all')
  const [notice, setNotice] = useState('')
  const sessionQuery = useQuery({
    queryKey: ['remote-guard-session'],
    queryFn: remoteApi.session,
    retry: false,
  })
  const guard = sessionQuery.data?.guard

  const guestsQuery = useQuery({
    queryKey: ['remote-guard-guests', search],
    queryFn: () => remoteApi.guests(search),
    enabled: Boolean(guard),
    retry: false,
  })

  const login = useMutation({
    mutationFn: () => remoteApi.login(username.trim(), password),
    onSuccess: async () => {
      setPassword('')
      setNotice('')
      await queryClient.invalidateQueries({ queryKey: ['remote-guard-session'] })
    },
  })
  const logout = useMutation({
    mutationFn: remoteApi.logout,
    onSuccess: async () => {
      await queryClient.removeQueries({ queryKey: ['remote-guard-guests'] })
      await queryClient.invalidateQueries({ queryKey: ['remote-guard-session'] })
    },
  })
  const checkIn = useMutation({
    mutationFn: remoteApi.checkIn,
    onSuccess: async ({ guest }) => {
      setNotice(`${guest.fullName} has been checked in.`)
      await queryClient.invalidateQueries({ queryKey: ['remote-guard-guests'] })
    },
    onError: async (error) => {
      if (error instanceof RemoteApiError && error.status === 409) {
        setNotice('This guest was already checked in by another guard.')
        await queryClient.invalidateQueries({ queryKey: ['remote-guard-guests'] })
      }
    },
  })

  function submitLogin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setNotice('')
    login.mutate()
  }

  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSearch(searchText.trim())
    setNotice('')
  }

  if (sessionQuery.isPending) {
    return <main className="remote-guard-page"><div className="remote-guard-loading">Checking secure session…</div></main>
  }

  if (!guard) {
    const sessionError = sessionQuery.error
    const setupError = sessionError instanceof RemoteApiError && sessionError.status !== 401
    return (
      <main className="remote-guard-page">
        <section className="remote-guard-login">
          <div className="remote-guard-brand"><span className="remote-guard-mark"><ShieldCheck size={23} /></span><span><strong>Gather</strong><small>REMOTE EVENT CHECK-IN</small></span></div>
          <span className="eyebrow">SECURE GUARD ACCESS</span>
          <h1>Guest check-in</h1>
          <p>Sign in, find a guest by name, and confirm their arrival.</p>
          {setupError ? <div className="remote-guard-error" role="alert">{sessionError.message}</div> : null}
          <form className="remote-guard-form" onSubmit={submitLogin}>
            <label htmlFor="remote-username">Username</label>
            <input id="remote-username" autoComplete="username" value={username} onChange={(event) => setUsername(event.target.value)} required />
            <label htmlFor="remote-password">Password</label>
            <input id="remote-password" type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} required />
            {login.error ? <div className="remote-guard-error" role="alert">{login.error.message}</div> : null}
            <button className="button button-primary remote-guard-submit" type="submit" disabled={login.isPending}>
              {login.isPending ? 'Signing in…' : 'Sign in'}
            </button>
          </form>
        </section>
      </main>
    )
  }

  const guests = guestsQuery.data?.guests ?? []
  const visibleGuests = guests.filter((guest) =>
    statusFilter === 'all' || (statusFilter === 'entered' ? guest.checkedIn : !guest.checkedIn),
  )

  return (
    <main className="remote-guard-page">
      <header className="remote-guard-header">
        <div className="remote-guard-brand"><span className="remote-guard-mark"><ShieldCheck size={23} /></span><span><strong>Gather</strong><small>REMOTE EVENT CHECK-IN</small></span></div>
        <div className="remote-guard-account"><span>{guard.role === 'ADMIN' ? 'Administrator' : 'Guard'} · <strong>{guard.username}</strong></span><button className="button button-secondary" type="button" onClick={() => logout.mutate()} disabled={logout.isPending}><LogOut size={16} /> Sign out</button></div>
      </header>

      <section className="remote-guard-content">
        <div className="remote-guard-heading">
          <span className="eyebrow">GUEST ADMISSION</span>
          <h1>Check in a guest</h1>
          <p>Search the guest list, confirm the person, then mark their arrival.</p>
        </div>

        <form className="remote-guard-search" onSubmit={submitSearch}>
          <label htmlFor="remote-guest-search">Guest name</label>
          <div className="remote-guard-search-row">
            <div className="remote-guard-search-input"><Search size={19} /><input id="remote-guest-search" value={searchText} onChange={(event) => setSearchText(event.target.value)} placeholder="Type a guest name…" /></div>
            <button className="button button-primary" type="submit"><Search size={16} /> Search</button>
            <button className="button button-secondary" type="button" onClick={() => void guestsQuery.refetch()} disabled={guestsQuery.isFetching} aria-label="Refresh guest list"><RefreshCw size={17} /> Refresh</button>
          </div>
        </form>

        <div className="remote-guard-list-heading">
          <div><h2>Guest list</h2><span>{visibleGuests.length} shown</span></div>
          <select aria-label="Filter guest check-in status" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value as typeof statusFilter)}>
            <option value="all">All guests</option>
            <option value="waiting">Not checked in</option>
            <option value="entered">Checked in</option>
          </select>
        </div>

        {notice ? <div className="remote-guard-notice" role="status">{notice}</div> : null}
        {guestsQuery.error ? <div className="remote-guard-error" role="alert">{guestsQuery.error.message}</div> : null}
        {guestsQuery.isPending ? <div className="remote-guard-loading">Loading guest list…</div> : null}
        {!guestsQuery.isPending && !guestsQuery.error && visibleGuests.length === 0 ? (
          <div className="remote-guard-empty">{search ? 'No matching guests. Check the spelling and try again.' : 'No guests are available in the remote list.'}</div>
        ) : null}
        <div className="remote-guest-list">
          {visibleGuests.map((guest) => (
            <article className={`remote-guest-card${guest.checkedIn ? ' is-checked-in' : ''}`} key={guest.id}>
              <div className="remote-guest-info">
                <h3>{guest.fullName}</h3>
                <p><span>{guest.gender}</span><span>{guest.who}</span></p>
              </div>
              {guest.checkedIn ? (
                <div className="remote-guest-status"><span><Check size={16} /> Checked in</span><small>{guest.checkedInAt ? new Date(guest.checkedInAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : ''}</small></div>
              ) : (
                <button className="button button-primary" type="button" onClick={() => { setNotice(''); checkIn.mutate(guest.id) }} disabled={checkIn.isPending}>
                  <Check size={17} /> Confirm entry
                </button>
              )}
            </article>
          ))}
        </div>
        {checkIn.error && !(checkIn.error instanceof RemoteApiError && checkIn.error.status === 409) ? <div className="remote-guard-error" role="alert">{checkIn.error.message}</div> : null}
      </section>
    </main>
  )
}

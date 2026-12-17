import { useState, type ReactNode } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowDownToLine, CalendarDays, Check, Clock3, Download, FileImage, Plus, RefreshCw, Search, ShieldAlert, Trash2, Upload } from 'lucide-react'
import { api, ApiError, saveBlob } from '../api/client'
import type { Guest, IssuedInvitation } from '../api/types'
import { useAuth } from '../auth/useAuth'
import { PageHeader } from '../components/PageHeader'
import { GuestFormDialog } from '../features/guests/GuestFormDialog'
import { DeleteGuestDialog } from '../features/guests/DeleteGuestDialog'
import { GuestTable, type GuestAction } from '../features/guests/GuestTable'
import { ImportGuestsDialog } from '../features/guests/ImportGuestsDialog'
import { InvitationReasonDialog } from '../features/guests/InvitationReasonDialog'
import { QrPreviewDialog } from '../features/guests/QrPreviewDialog'
import { Modal } from '../components/Modal'
import invitationMessageTemplate from '../features/guests/invitation-message.txt?raw'

const filters = [
  { value: 'all', label: 'All guests' },
  { value: 'not-checked-in', label: 'Not arrived' },
  { value: 'checked-in', label: 'Admitted' },
  { value: 'revoked', label: 'Revoked' },
]

export function AdminPage() {
  const { token } = useAuth()
  const queryClient = useQueryClient()
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState('all')
  const [whoFilter, setWhoFilter] = useState('')
  const [cardSentFilter, setCardSentFilter] = useState<'all' | 'sent' | 'not-sent'>('all')
  const [dialog, setDialog] = useState<'register' | 'import' | null>(null)
  const [editingGuest, setEditingGuest] = useState<Guest | null>(null)
  const [deletingGuest, setDeletingGuest] = useState<Guest | null>(null)
  const [reasonAction, setReasonAction] = useState<{ guest: Guest; action: 'reissue' | 'revoke' } | null>(null)
  const [qrIssued, setQrIssued] = useState<IssuedInvitation | null>(null)
  const [bulkDeleteKind, setBulkDeleteKind] = useState<'qr' | 'cards' | null>(null)
  const [bulkDeletePhase, setBulkDeletePhase] = useState<'backup' | 'delete'>('backup')
  const [bulkDeleteSuccess, setBulkDeleteSuccess] = useState('')
  const [resetOpen, setResetOpen] = useState(false)
  const [error, setError] = useState('')
  const [actionNotice, setActionNotice] = useState('')

  const guestsQuery = useQuery({
    queryKey: ['guests', search, filter, whoFilter, cardSentFilter],
    queryFn: ({ signal }) => api.guests(token!, {
      search,
      status: filter,
      who: whoFilter,
      cardSent: cardSentFilter === 'all' ? undefined : cardSentFilter,
    }, signal),
    enabled: Boolean(token),
    refetchInterval: 15_000,
  })
  const whoCategoriesQuery = useQuery({
    queryKey: ['guest-who-categories'],
    queryFn: () => api.guestWhoCategories(token!),
    enabled: Boolean(token),
    refetchInterval: 15_000,
  })
  const statsQuery = useQuery({
    queryKey: ['statistics'],
    queryFn: () => api.statistics(token!),
    enabled: Boolean(token),
    refetchInterval: 15_000,
  })
  const groupCardsDownload = useMutation({
    mutationFn: async ({ who, notSentOnly }: { who: string; notSentOnly: boolean }) => {
      if (!token) throw new ApiError('Your session expired. Please sign in again.', 401)
      return api.downloadCardsForWho(token, who, notSentOnly)
    },
    onSuccess: (blob, { who, notSentOnly }) => {
      const safeWho = who.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').toLowerCase() || 'group'
      saveBlob(blob, `invitation-cards-${safeWho}${notSentOnly ? '-not-sent' : ''}.zip`)
    },
  })
  const cardSentUpdate = useMutation({
    mutationFn: async ({ guest, cardSent }: { guest: Guest; cardSent: boolean }) => {
      if (!token) throw new ApiError('Your session expired. Please sign in again.', 401)
      return api.updateCardSent(token, guest.id, cardSent)
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['guests'] }),
        queryClient.invalidateQueries({ queryKey: ['statistics'] }),
      ])
    },
  })
  const rosterDownload = useMutation({
    mutationFn: async (gender: 'M' | 'F') => {
      if (!token) throw new ApiError('Your session expired. Please sign in again.', 401)
      return api.downloadGuestRoster(token, gender)
    },
    onSuccess: (blob, gender) => saveBlob(blob, `guest-list-${gender}.xlsx`),
  })
  const neonSync = useMutation({
    mutationFn: async () => {
      if (!token) throw new ApiError('Your session expired. Please sign in again.', 401)
      return api.syncNeonCheckIns(token)
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['guests'] }),
        queryClient.invalidateQueries({ queryKey: ['statistics'] }),
      ])
    },
  })
  const pageError = guestsQuery.error ?? statsQuery.error

  const downloadAll = useMutation({
    mutationFn: async () => {
      if (!token) throw new ApiError('Your session expired. Please sign in again.', 401)
      return api.downloadAllQr(token)
    },
    onSuccess: (blob) => saveBlob(blob, 'wedding-qr-codes.zip'),
  })
  const downloadAllCards = useMutation({
    mutationFn: async () => {
      if (!token) throw new ApiError('Your session expired. Please sign in again.', 401)
      return api.downloadAllCards(token)
    },
    onSuccess: (blob) => saveBlob(blob, 'wedding-invitation-cards.zip'),
  })
  const bulkDelete = useMutation({
    mutationFn: async (kind: 'qr' | 'cards') => {
      if (!token) throw new ApiError('Your session expired. Please sign in again.', 401)
      setBulkDeletePhase('backup')
      const archive = kind === 'qr'
        ? await api.downloadAllQr(token)
        : await api.downloadAllCards(token)
      saveBlob(
        archive,
        kind === 'qr' ? 'wedding-qr-codes.zip' : 'wedding-invitation-cards.zip',
      )
      setBulkDeletePhase('delete')
      return kind === 'qr' ? api.deleteAllQr(token) : api.deleteAllCards(token)
    },
    onSuccess: async (_result, kind) => {
      setBulkDeleteKind(null)
      await queryClient.invalidateQueries({ queryKey: ['guests'] })
      await queryClient.invalidateQueries({ queryKey: ['statistics'] })
      await queryClient.invalidateQueries({ queryKey: ['guest-who-categories'] })
      setBulkDeleteSuccess(kind === 'qr'
        ? 'QR archive downloaded. All invitation codes and check-in history were deleted.'
        : 'Invitation-card archive downloaded. All stored card images were deleted.')
    },
  })
  const resetData = useMutation({
    mutationFn: async () => {
      if (!token) throw new ApiError('Your session expired. Please sign in again.', 401)
      return api.resetGuestData(token)
    },
    onSuccess: async (result) => {
      setResetOpen(false)
      await queryClient.invalidateQueries({ queryKey: ['guests'] })
      await queryClient.invalidateQueries({ queryKey: ['statistics'] })
      await queryClient.invalidateQueries({ queryKey: ['guest-who-categories'] })
      setBulkDeleteSuccess(
        `Reset complete: ${result.deletedGuests} guests, ${result.deletedInvitations} invitations, ${result.deletedCheckIns} check-ins, ${result.deletedQrFiles} QR files, and ${result.deletedCards} cards deleted. Login accounts were kept.`,
      )
    },
  })

  async function onGuestAction(action: GuestAction) {
    setError('')
    setActionNotice('')
    try {
      if (!token) throw new ApiError('Your session expired. Please sign in again.', 401)
      switch (action.type) {
        case 'edit':
          setEditingGuest(action.guest)
          break
        case 'download': {
          if (!action.guest.invitationId) return
          const { blob, fileName } = await api.downloadQr(token, action.guest.invitationId)
          saveBlob(blob, fileName)
          break
        }
        case 'download-card': {
          if (!action.guest.invitationId) return
          const { blob, fileName } = await api.downloadCard(token, action.guest.invitationId)
          saveBlob(blob, fileName)
          break
        }
        case 'card-sent':
          cardSentUpdate.mutate({ guest: action.guest, cardSent: action.cardSent })
          break
        case 'copy-message': {
          if (!navigator.clipboard?.writeText)
            throw new ApiError('Clipboard access is unavailable. Use a secure browser connection and try again.', 0)
          await navigator.clipboard.writeText(
            invitationMessageTemplate.replace('{{name}}', action.guest.fullName),
          )
          setActionNotice(`Invitation message for ${action.guest.fullName} copied.`)
          break
        }
        case 'issue': {
          const issued = await api.issueInvitation(token, action.guest.id)
          await queryClient.invalidateQueries({ queryKey: ['guests'] })
          await queryClient.invalidateQueries({ queryKey: ['statistics'] })
          setQrIssued(issued)
          break
        }
        case 'reissue':
        case 'revoke':
          setReasonAction({ guest: action.guest, action: action.type })
          break
        case 'delete':
          setDeletingGuest(action.guest)
          break
      }
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : 'Could not complete the guest action.')
    }
  }

  const stats = statsQuery.data
  return (
    <div className="page-content">
      <PageHeader
        eyebrow="ADMINISTRATION · 19 DECEMBER 2026"
        title="Guest overview"
        description="A clear view of your guests, invitations, and arrivals."
        actions={<>
          <button className="button button-secondary" type="button" onClick={() => setDialog('import')}><Upload size={16} /> Import list</button>
          <button className="button button-primary" type="button" onClick={() => setDialog('register')}><Plus size={17} /> Register guest</button>
          <button className="button button-danger button-small" type="button" onClick={() => { resetData.reset(); setBulkDeleteSuccess(''); setResetOpen(true) }} disabled={resetData.isPending}><Trash2 size={15} /> Reset all data</button>
        </>}
      />

      <section className="stat-grid" aria-label="Attendance statistics">
        <StatCard label="Registered guests" value={stats?.totalGuests} icon={<CalendarDays size={18} />} tone="lavender" />
        <StatCard label="Admitted" value={stats?.admitted} icon={<Check size={18} />} tone="green" />
        <StatCard label="Not arrived" value={stats?.notAdmitted} icon={<Clock3 size={18} />} tone="sand" />
        <StatCard label="Revoked invites" value={stats?.revoked} icon={<ShieldAlert size={18} />} tone="rose" />
        <StatCard label="M guests" value={stats?.maleGuests} icon={<span>M</span>} tone="lavender" />
        <StatCard label="F guests" value={stats?.femaleGuests} icon={<span>F</span>} tone="rose" />
      </section>

      <section className="neon-sync-panel" aria-labelledby="neon-sync-title">
        <div className="neon-sync-heading">
          <div>
            <span className="eyebrow">REMOTE GUARD CHECK-IN</span>
            <h2 id="neon-sync-title">Update local attendance</h2>
            <p>This only runs when you click the button. Confirmed Neon guests are matched by name, gender, and Who.</p>
          </div>
          <button className="button button-secondary" type="button" onClick={() => neonSync.mutate()} disabled={neonSync.isPending}>
            <RefreshCw size={16} />{neonSync.isPending ? 'Updating…' : 'Update from Neon'}
          </button>
        </div>
        {neonSync.error ? <div className="alert alert-error page-alert" role="alert">{neonSync.error instanceof ApiError ? neonSync.error.message : 'Could not synchronize confirmed remote guests.'}</div> : null}
        {neonSync.data ? (
          <div className="neon-sync-results">
            <div className="neon-sync-counts">
              <span><strong>{neonSync.data.confirmedRetrieved}</strong> confirmed in Neon</span>
              <span><strong>{neonSync.data.localUpdated}</strong> added locally</span>
              <span><strong>{neonSync.data.alreadyEntered}</strong> already entered</span>
              <span><strong>{neonSync.data.unmatched}</strong> unmatched</span>
              <span><strong>{neonSync.data.ambiguous}</strong> ambiguous</span>
              <span><strong>{neonSync.data.failedUpdates}</strong> failed updates</span>
            </div>
            {neonSync.data.unmatchedGuests.length ? <ReviewList title="No local match" names={neonSync.data.unmatchedGuests} /> : null}
            {neonSync.data.ambiguousGuests.length ? (
              <div className="neon-sync-review">
                <strong>Ambiguous matches — review manually</strong>
                <ul>{neonSync.data.ambiguousGuests.map((guest, index) => <li key={`${guest.fullName}-${index}`}>{guest.fullName} · {guest.gender ?? 'No gender'} · {guest.who ?? 'No Who'} ({guest.matchingLocalGuests} local matches)</li>)}</ul>
              </div>
            ) : null}
            {neonSync.data.failedGuestUpdates.length ? (
              <div className="neon-sync-review">
                <strong>Could not update locally</strong>
                <ul>{neonSync.data.failedGuestUpdates.map((guest, index) => <li key={`${guest.fullName}-${index}`}>{guest.fullName}: {guest.reason}</li>)}</ul>
              </div>
            ) : null}
          </div>
        ) : null}
      </section>

      <section className="who-statistics-panel" aria-labelledby="who-statistics-title">
        <div className="who-statistics-heading">
          <div>
            <h2 id="who-statistics-title">Guest statistics by Who</h2>
            <p>Preview the size, gender balance, and arrival status for each group.</p>
          </div>
        </div>
        {groupCardsDownload.error ? <div className="alert alert-error page-alert" role="alert">{groupCardsDownload.error instanceof ApiError ? groupCardsDownload.error.message : 'Could not download invitation cards for this group.'}</div> : null}
        {statsQuery.isLoading ? (
          <div className="who-statistics-empty"><span className="spinner" /> Loading group statistics…</div>
        ) : stats?.byWho.length ? (
          <div className="who-statistics-scroll">
            <table className="who-statistics-table">
              <thead><tr><th>WHO</th><th>TOTAL</th><th>M</th><th>F</th><th>CHECKED IN</th><th>CARDS SENT</th><th>NOT ARRIVED</th><th>DOWNLOAD</th></tr></thead>
              <tbody>
                {stats.byWho.map((group) => (
                  <tr key={group.who ?? 'unassigned'}>
                    <td>{group.who
                      ? <button className="who-stat-link" type="button" onClick={() => setWhoFilter(group.who!)}>{group.who}</button>
                      : <span className="who-unassigned">Unassigned</span>}</td>
                    <td>{group.totalGuests}</td>
                    <td>{group.maleGuests}</td>
                    <td>{group.femaleGuests}</td>
                    <td>{group.admitted}/{group.totalGuests}</td>
                    <td>{group.cardsSent}/{group.totalGuests}</td>
                    <td>{group.notAdmitted}</td>
                    <td>{group.who ? (
                      <div className="group-download-actions">
                        <button className="button button-secondary button-small" type="button" onClick={() => groupCardsDownload.mutate({ who: group.who!, notSentOnly: false })} disabled={groupCardsDownload.isPending}>
                          <Download size={14} />{groupCardsDownload.isPending && groupCardsDownload.variables?.who === group.who && !groupCardsDownload.variables.notSentOnly ? 'Preparing…' : 'Cards'}
                        </button>
                        <button className="icon-button" type="button" title={`Download cards for ${group.totalGuests - group.cardsSent} guests whose cards are not marked sent`} aria-label={`Download cards not marked sent in ${group.who}`} onClick={() => groupCardsDownload.mutate({ who: group.who!, notSentOnly: true })} disabled={group.cardsSent >= group.totalGuests || groupCardsDownload.isPending}>
                          <Download size={16} />
                        </button>
                      </div>
                    ) : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="who-statistics-empty">No guest statistics to show yet.</div>
        )}
      </section>

      <section className="guest-panel">
        <div className="panel-heading">
          <div><h2>Guest list</h2><p>Search your list and manage each invitation.</p></div>
          <div className="heading-actions">
          <button className="button button-secondary button-small" type="button" onClick={() => downloadAll.mutate()} disabled={downloadAll.isPending}>
            <ArrowDownToLine size={16} />{downloadAll.isPending ? 'Preparing ZIP…' : 'Download all QR'}
          </button>
          <button className="button button-secondary button-small" type="button" onClick={() => downloadAllCards.mutate()} disabled={downloadAllCards.isPending}>
            <FileImage size={16} />{downloadAllCards.isPending ? 'Preparing cards…' : 'Download all cards'}
          </button>
          <button className="button button-danger button-small" type="button" onClick={() => { bulkDelete.reset(); setBulkDeleteSuccess(''); setBulkDeleteKind('qr') }} disabled={bulkDelete.isPending || downloadAll.isPending || downloadAllCards.isPending}>
            <Trash2 size={15} />Backup &amp; delete QR
          </button>
          <button className="button button-danger button-small" type="button" onClick={() => { bulkDelete.reset(); setBulkDeleteSuccess(''); setBulkDeleteKind('cards') }} disabled={bulkDelete.isPending || downloadAll.isPending || downloadAllCards.isPending}>
            <Trash2 size={15} />Backup &amp; delete cards
          </button>
          </div>
        </div>
        <div className="roster-download-actions">
          <span>Download guest list:</span>
          <button className="button button-secondary button-small" type="button" onClick={() => rosterDownload.mutate('M')} disabled={rosterDownload.isPending}>
            <Download size={14} />{rosterDownload.isPending && rosterDownload.variables === 'M' ? 'Preparing M list…' : 'M list'}
          </button>
          <button className="button button-secondary button-small" type="button" onClick={() => rosterDownload.mutate('F')} disabled={rosterDownload.isPending}>
            <Download size={14} />{rosterDownload.isPending && rosterDownload.variables === 'F' ? 'Preparing F list…' : 'F list'}
          </button>
        </div>
        <div className="guest-toolbar">
          <label className="search-box"><Search size={17} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search guests by name" aria-label="Search guests by name" /></label>
          <div className="filter-tabs" role="group" aria-label="Filter guests">
            {filters.map((item) => <button key={item.value} type="button" className={filter === item.value ? 'filter-tab selected' : 'filter-tab'} onClick={() => setFilter(item.value)}>{item.label}</button>)}
          </div>
          <label className="who-filter">
            <span>Who</span>
            <select value={whoFilter} onChange={(event) => setWhoFilter(event.target.value)} aria-label="Filter guests by Who">
              <option value="">All groups</option>
              {(whoCategoriesQuery.data ?? []).map((category) => <option key={category} value={category}>{category}</option>)}
            </select>
          </label>
          <label className="who-filter">
            <span>Card</span>
            <select value={cardSentFilter} onChange={(event) => {
              const value = event.target.value
              setCardSentFilter(value === 'sent' || value === 'not-sent' ? value : 'all')
            }} aria-label="Filter guests by card sent status">
              <option value="all">All cards</option>
              <option value="sent">Sent</option>
              <option value="not-sent">Not sent</option>
            </select>
          </label>
        </div>
        {bulkDeleteSuccess ? <div className="alert alert-success page-alert" role="status">{bulkDeleteSuccess}</div> : null}
        {actionNotice ? <div className="alert alert-success page-alert" role="status">{actionNotice}</div> : null}
        {cardSentUpdate.error ? <div className="alert alert-error page-alert" role="alert">{cardSentUpdate.error instanceof ApiError ? cardSentUpdate.error.message : 'Could not update card delivery status.'}</div> : null}
        {rosterDownload.error ? <div className="alert alert-error page-alert" role="alert">{rosterDownload.error instanceof ApiError ? rosterDownload.error.message : 'Could not download the guest list.'}</div> : null}
        {error || downloadAll.error || downloadAllCards.error ? <div className="alert alert-error page-alert" role="alert">{error || (downloadAll.error instanceof ApiError ? downloadAll.error.message : downloadAllCards.error instanceof ApiError ? downloadAllCards.error.message : 'Could not download the invitation archive.')}</div> : null}
        {pageError ? <div className="alert alert-error page-alert" role="alert">{pageError instanceof ApiError ? pageError.message : 'Could not load the event data.'}</div> : null}
        <GuestTable guests={guestsQuery.data ?? []} loading={guestsQuery.isLoading} onAction={onGuestAction} />
        <div className="table-footer"><span>Showing {guestsQuery.data?.length ?? 0} guests</span><span className="live-indicator"><i /> Live updates every 15 seconds</span></div>
      </section>

      <footer className="page-footer"><span>Gather · Wedding guest admission</span><span>19 December 2026</span></footer>

      {dialog === 'register' ? <GuestFormDialog onClose={() => setDialog(null)} onIssued={(issued) => { setDialog(null); setQrIssued(issued) }} /> : null}
      {dialog === 'import' ? <ImportGuestsDialog onClose={() => setDialog(null)} /> : null}
      {editingGuest ? <GuestFormDialog guest={editingGuest} onClose={() => setEditingGuest(null)} onIssued={setQrIssued} /> : null}
      {deletingGuest ? <DeleteGuestDialog guest={deletingGuest} onClose={() => setDeletingGuest(null)} /> : null}
      {bulkDeleteKind ? (
        <Modal
          title={`Back up and delete all ${bulkDeleteKind === 'qr' ? 'QR codes' : 'invitation cards'}?`}
          description="The archive is downloaded before the delete request is sent."
          onClose={() => { if (!bulkDelete.isPending) setBulkDeleteKind(null) }}
        >
          <div className="modal-form">
            <p>{bulkDeleteKind === 'qr'
              ? 'This permanently deletes every invitation record and its check-in history, then removes all stored QR images. Every QR code will stop working; guest records remain so you can issue new invitations.'
              : 'This removes all stored card images. Guest and invitation records remain unchanged.'}</p>
            {bulkDelete.error ? (
              <div className="alert alert-error" role="alert">
                {bulkDeletePhase === 'delete' ? 'The backup was downloaded, but the delete request failed; some records or files may already have been removed. ' : ''}
                {bulkDelete.error instanceof ApiError ? bulkDelete.error.message : 'Could not complete the backup and deletion.'}
              </div>
            ) : null}
            <div className="modal-actions">
              <button className="button button-secondary" type="button" onClick={() => setBulkDeleteKind(null)} disabled={bulkDelete.isPending}>Cancel</button>
              <button className="button button-danger" type="button" onClick={() => bulkDelete.mutate(bulkDeleteKind)} disabled={bulkDelete.isPending}>
                {bulkDelete.isPending
                  ? bulkDeletePhase === 'backup' ? 'Preparing backup…' : 'Deleting…'
                  : `Download & delete all ${bulkDeleteKind === 'qr' ? 'QR codes' : 'cards'}`}
              </button>
            </div>
          </div>
        </Modal>
      ) : null}
      {resetOpen ? (
        <Modal
          title="Reset all guest data?"
          description="This reset skips downloads and cannot be undone."
          onClose={() => { if (!resetData.isPending) setResetOpen(false) }}
        >
          <div className="modal-form">
            <p>This permanently deletes every guest, invitation, check-in record, QR image, and invitation-card image. Admin and guard login accounts are kept. Since QR files have already been removed, no backup will be created.</p>
            {resetData.error ? (
              <div className="alert alert-error" role="alert">
                {resetData.error instanceof ApiError ? resetData.error.message : 'Could not reset guest data. Some records or files may already have been removed.'}
              </div>
            ) : null}
            <div className="modal-actions">
              <button className="button button-secondary" type="button" onClick={() => setResetOpen(false)} disabled={resetData.isPending}>Cancel</button>
              <button className="button button-danger" type="button" onClick={() => resetData.mutate()} disabled={resetData.isPending}>
                {resetData.isPending ? 'Resetting…' : 'Delete all guest data'}
              </button>
            </div>
          </div>
        </Modal>
      ) : null}
      {reasonAction ? <InvitationReasonDialog guest={reasonAction.guest} action={reasonAction.action} onClose={() => setReasonAction(null)} onIssued={(issued) => { setReasonAction(null); setQrIssued(issued) }} /> : null}
      {qrIssued ? <QrPreviewDialog issued={qrIssued} onClose={() => setQrIssued(null)} /> : null}
    </div>
  )
}

function StatCard({ label, value, icon, tone }: { label: string; value?: number; icon: ReactNode; tone: string }) {
  return <article className="stat-card"><span className={`stat-icon ${tone}`}>{icon}</span><div><span className="stat-label">{label}</span><strong>{value === undefined ? '—' : value.toLocaleString()}</strong></div><span className="stat-spark" aria-hidden="true">✳</span></article>
}

function ReviewList({ title, names }: { title: string; names: string[] }) {
  return (
    <div className="neon-sync-review">
      <strong>{title}</strong>
      <ul>{names.map((name, index) => <li key={`${name}-${index}`}>{name}</li>)}</ul>
    </div>
  )
}

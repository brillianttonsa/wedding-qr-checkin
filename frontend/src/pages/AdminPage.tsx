import { useState, type ReactNode } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowDownToLine, CalendarDays, Check, Clock3, FileImage, Plus, Search, ShieldAlert, Trash2, Upload } from 'lucide-react'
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

  const guestsQuery = useQuery({
    queryKey: ['guests', search, filter],
    queryFn: ({ signal }) => api.guests(token!, { search, status: filter }, signal),
    enabled: Boolean(token),
    refetchInterval: 15_000,
  })
  const statsQuery = useQuery({
    queryKey: ['statistics'],
    queryFn: () => api.statistics(token!),
    enabled: Boolean(token),
    refetchInterval: 15_000,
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
      setBulkDeleteSuccess(
        `Reset complete: ${result.deletedGuests} guests, ${result.deletedInvitations} invitations, ${result.deletedCheckIns} check-ins, ${result.deletedQrFiles} QR files, and ${result.deletedCards} cards deleted. Login accounts were kept.`,
      )
    },
  })

  async function onGuestAction(action: GuestAction) {
    setError('')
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
        <div className="guest-toolbar">
          <label className="search-box"><Search size={17} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search guests by name" aria-label="Search guests by name" /></label>
          <div className="filter-tabs" role="group" aria-label="Filter guests">
            {filters.map((item) => <button key={item.value} type="button" className={filter === item.value ? 'filter-tab selected' : 'filter-tab'} onClick={() => setFilter(item.value)}>{item.label}</button>)}
          </div>
        </div>
        {bulkDeleteSuccess ? <div className="alert alert-success page-alert" role="status">{bulkDeleteSuccess}</div> : null}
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

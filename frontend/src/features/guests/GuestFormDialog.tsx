import { useState, type FormEvent } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { ApiError, api } from '../../api/client'
import type { Guest, IssuedInvitation } from '../../api/types'
import { useAuth } from '../../auth/useAuth'
import { Modal } from '../../components/Modal'

export function GuestFormDialog({
  guest,
  onClose,
  onIssued,
}: {
  guest?: Guest
  onClose: () => void
  onIssued: (issued: IssuedInvitation) => void
}) {
  const { token } = useAuth()
  const queryClient = useQueryClient()
  const [fullName, setFullName] = useState(guest?.fullName ?? '')
  const [gender, setGender] = useState<'M' | 'F' | ''>(guest?.gender ?? '')
  const [who, setWho] = useState(guest?.who ?? '')

  const mutation = useMutation({
    mutationFn: async () => {
      if (!token) throw new ApiError('Your session expired. Please sign in again.', 401)
      if (!gender) throw new ApiError('Choose M or F for the guest.', 400)
      if (!who.trim()) throw new ApiError('Enter who this guest is associated with.', 400)
      if (guest) {
        await api.updateGuest(token, guest.id, { fullName, gender, who: who.trim() })
        return null
      }
      return api.registerGuest(token, { fullName, gender, who: who.trim() })
    },
    onSuccess: async (issued) => {
      await queryClient.invalidateQueries({ queryKey: ['guests'] })
      await queryClient.invalidateQueries({ queryKey: ['statistics'] })
      await queryClient.invalidateQueries({ queryKey: ['guest-who-categories'] })
      if (issued) onIssued(issued)
      else onClose()
    },
  })

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    mutation.mutate()
  }

  return (
    <Modal title={guest ? 'Edit guest details' : 'Register a guest'} description={guest ? 'Update their name and guest list details.' : 'An individual invitation and QR code will be created.'} onClose={onClose}>
      <form className="form-stack modal-form" onSubmit={submit}>
        <label className="field-label">Guest full name
          <input required minLength={2} maxLength={160} value={fullName} onChange={(event) => setFullName(event.target.value)} placeholder="e.g. Ahmed Mohamed" />
        </label>
        <label className="field-label">Gender
          <select required value={gender} onChange={(event) => {
            const value = event.target.value
            setGender(value === 'M' || value === 'F' ? value : '')
          }}>
            <option value="" disabled>Select M or F</option>
            <option value="M">M</option>
            <option value="F">F</option>
          </select>
        </label>
        <label className="field-label">Who
          <input required maxLength={160} value={who} onChange={(event) => setWho(event.target.value)} placeholder="e.g. Bride’s family" />
        </label>
        {mutation.error ? <div className="alert alert-error" role="alert">{mutation.error instanceof ApiError ? mutation.error.message : 'Could not save this guest.'}</div> : null}
        <div className="modal-actions">
          <button className="button button-secondary" type="button" onClick={onClose}>Cancel</button>
          <button className="button button-primary" type="submit" disabled={mutation.isPending}>{mutation.isPending ? 'Saving…' : guest ? 'Save changes' : 'Create guest & QR'}</button>
        </div>
      </form>
    </Modal>
  )
}

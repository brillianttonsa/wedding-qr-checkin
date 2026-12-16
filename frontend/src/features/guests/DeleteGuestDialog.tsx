import { useMutation, useQueryClient } from '@tanstack/react-query'
import { ApiError, api } from '../../api/client'
import type { Guest } from '../../api/types'
import { useAuth } from '../../auth/useAuth'
import { Modal } from '../../components/Modal'

export function DeleteGuestDialog({ guest, onClose }: { guest: Guest; onClose: () => void }) {
  const { token } = useAuth()
  const queryClient = useQueryClient()
  const mutation = useMutation({
    mutationFn: async () => {
      if (!token) throw new ApiError('Your session expired. Please sign in again.', 401)
      return api.deleteGuest(token, guest.id)
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['guests'] })
      await queryClient.invalidateQueries({ queryKey: ['statistics'] })
      await queryClient.invalidateQueries({ queryKey: ['guest-who-categories'] })
      onClose()
    },
  })

  return (
    <Modal title="Delete guest" description={`Delete ${guest.fullName}, their invitations, QR files, cards, and any check-in record? This cannot be undone.`} onClose={onClose}>
      <div className="modal-form">
        {mutation.error ? <div className="alert alert-error" role="alert">{mutation.error instanceof ApiError ? mutation.error.message : 'Could not delete this guest.'}</div> : null}
        <div className="modal-actions">
          <button className="button button-secondary" type="button" onClick={onClose}>Cancel</button>
          <button className="button button-danger" type="button" onClick={() => mutation.mutate()} disabled={mutation.isPending}>{mutation.isPending ? 'Deleting…' : 'Delete guest'}</button>
        </div>
      </div>
    </Modal>
  )
}

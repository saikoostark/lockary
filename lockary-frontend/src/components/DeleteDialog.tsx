import {
  Alert,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
} from '@mui/material'
import { useEffect, useState } from 'react'

import type { Credential } from '../types'
import { identityText } from '../utils'

interface Props {
  credential: Credential | null
  open: boolean
  onClose: () => void
  onConfirm: () => Promise<void>
  onDeleted?: () => void
}

export default function DeleteDialog({ credential, open, onClose, onConfirm, onDeleted }: Props) {
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (open) {
      setSubmitting(false)
      setError('')
    }
  }, [open, credential])

  const handleConfirm = async () => {
    setSubmitting(true)
    setError('')
    try {
      await onConfirm()
      onDeleted?.()
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Cannot delete this credential.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Dialog open={open} onClose={submitting ? undefined : onClose} maxWidth="xs" fullWidth>
      <DialogTitle>Delete this credential?</DialogTitle>
      <DialogContent>
        <DialogContentText>
          {credential ? `${credential.target.value} (${identityText(credential)})` : ''}
        </DialogContentText>
        <DialogContentText sx={{ mt: 1 }}>
          This removes the saved password for good. You cannot undo it.
        </DialogContentText>
        {error ? (
          <Alert severity="error" sx={{ mt: 2 }}>
            {error}
          </Alert>
        ) : null}
      </DialogContent>
      <DialogActions sx={{ px: 3, py: 2 }}>
        <Button onClick={onClose} disabled={submitting}>
          Cancel
        </Button>
        <Button color="error" variant="contained" onClick={handleConfirm} disabled={submitting}>
          {submitting ? 'Deleting…' : 'Delete'}
        </Button>
      </DialogActions>
    </Dialog>
  )
}

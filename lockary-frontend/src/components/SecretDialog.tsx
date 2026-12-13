import ContentCopyIcon from '@mui/icons-material/ContentCopy'
import VisibilityIcon from '@mui/icons-material/Visibility'
import VisibilityOffIcon from '@mui/icons-material/VisibilityOff'
import {
  Alert,
  Box,
  Button,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  InputAdornment,
  Stack,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material'
import { useEffect, useState } from 'react'

import { api } from '../api/client'
import { MONO_FONT } from '../theme'
import type { Credential, Secret } from '../types'
import { targetLabel } from '../utils'

interface Props {
  credential: Credential | null
  open: boolean
  onClose: () => void
  onCopied?: (message: string, severity?: 'success' | 'warning') => void
}

export default function SecretDialog({ credential, open, onClose, onCopied }: Props) {
  const [state, setState] = useState<{ loading: boolean; data: Secret | null; error: string }>({
    loading: false,
    data: null,
    error: '',
  })
  const [visible, setVisible] = useState(false)

  useEffect(() => {
    if (!open || !credential) return undefined
    let active = true
    setVisible(false)
    setState({ loading: true, data: null, error: '' })
    api
      .revealSecret(credential.id)
      .then((data) => {
        if (active) setState({ loading: false, data, error: '' })
      })
      .catch((error: Error) => {
        if (active) setState({ loading: false, data: null, error: error.message })
      })
    return () => {
      active = false
    }
  }, [open, credential])

  const copy = async () => {
    if (!state.data) return
    try {
      await navigator.clipboard.writeText(state.data.password)
      onCopied?.('Password copied to the clipboard.')
    } catch {
      onCopied?.('Cannot copy. Select the text and copy it by hand.', 'warning')
    }
  }

  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="xs">
      <DialogTitle>
        {credential
          ? `${targetLabel(credential.target.kind)} · ${credential.target.value}`
          : 'Password'}
      </DialogTitle>
      <DialogContent dividers>
        {state.loading ? (
          <Box display="flex" justifyContent="center" py={4}>
            <CircularProgress size={30} />
          </Box>
        ) : state.error ? (
          <Alert severity="error">{state.error}</Alert>
        ) : state.data ? (
          <Stack spacing={2} alignItems="center">
            <Box
              component="img"
              src={state.data.qr_code}
              alt="QR code with the password"
              sx={{
                width: 224,
                height: 224,
                bgcolor: 'white',
                borderRadius: 1.5,
                p: 1.5,
                border: '1px solid',
                borderColor: 'divider',
              }}
            />
            <Typography variant="caption" color="text.secondary" textAlign="center">
              The QR code contains only the password.
            </Typography>

            <TextField
              label="Password"
              value={state.data.password}
              fullWidth
              type={visible ? 'text' : 'password'}
              InputProps={{
                readOnly: true,
                sx: { fontFamily: MONO_FONT },
                endAdornment: (
                  <InputAdornment position="end">
                    <Tooltip title={visible ? 'Hide' : 'Show'}>
                      <IconButton
                        edge="end"
                        onClick={() => setVisible((value) => !value)}
                        aria-label={visible ? 'Hide password' : 'Show password'}
                      >
                        {visible ? <VisibilityOffIcon /> : <VisibilityIcon />}
                      </IconButton>
                    </Tooltip>
                    <Tooltip title="Copy">
                      <IconButton edge="end" onClick={copy} aria-label="Copy password">
                        <ContentCopyIcon />
                      </IconButton>
                    </Tooltip>
                  </InputAdornment>
                ),
              }}
            />
            <Typography variant="caption" color="text.secondary" sx={{ alignSelf: 'flex-start' }}>
              Last opened:{' '}
              {state.data.last_accessed_at
                ? new Date(state.data.last_accessed_at).toLocaleString()
                : 'Now'}
            </Typography>
          </Stack>
        ) : null}
      </DialogContent>
      <DialogActions sx={{ px: 3, py: 2 }}>
        <Button onClick={onClose}>Close</Button>
      </DialogActions>
    </Dialog>
  )
}

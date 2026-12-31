import ContentCopyIcon from '@mui/icons-material/ContentCopy'
import QrCode2Icon from '@mui/icons-material/QrCode2'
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
import type { Credential, Secret, SecretField } from '../types'
import { maskEmail, maskPhone, maskUsername, targetLabel } from '../utils'

interface Props {
  credential: Credential | null
  open: boolean
  onClose: () => void
  onCopied?: (message: string, severity?: 'success' | 'warning') => void
}

interface FieldRow {
  field: SecretField
  label: string
  value: string
  masked: string
}

const EMPTY_VISIBLE: Record<SecretField, boolean> = {
  password: false,
  email: false,
  username: false,
  phone: false,
  recovery_email: false,
}

function ariaName(field: SecretField): string {
  return field === 'recovery_email' ? 'recovery email' : field
}

export default function SecretDialog({ credential, open, onClose, onCopied }: Props) {
  const [state, setState] = useState<{ loading: boolean; data: Secret | null; error: string }>({
    loading: false,
    data: null,
    error: '',
  })
  const [visible, setVisible] = useState<Record<SecretField, boolean>>(EMPTY_VISIBLE)
  const [qrCodes, setQrCodes] = useState<Partial<Record<SecretField, string>>>({})
  const [tokenVisible, setTokenVisible] = useState<Record<number, boolean>>({})
  const [tokenQrCodes, setTokenQrCodes] = useState<Record<number, string>>({})
  const [qrError, setQrError] = useState('')

  useEffect(() => {
    if (!open || !credential) return undefined
    let active = true
    setVisible(EMPTY_VISIBLE)
    setQrCodes({})
    setTokenVisible({})
    setTokenQrCodes({})
    setQrError('')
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

  const fields: FieldRow[] = []
  if (state.data) {
    fields.push({
      field: 'password',
      label: 'Password',
      value: state.data.password,
      masked: '',
    })
    if (credential?.email) {
      fields.push({
        field: 'email',
        label: 'Email',
        value: credential.email,
        masked: maskEmail(credential.email),
      })
    }
    if (credential?.username) {
      fields.push({
        field: 'username',
        label: 'Username',
        value: credential.username,
        masked: maskUsername(credential.username),
      })
    }
    if (credential?.phone) {
      fields.push({
        field: 'phone',
        label: 'Phone',
        value: credential.phone,
        masked: maskPhone(credential.phone),
      })
    }
    if (credential?.recovery_email) {
      fields.push({
        field: 'recovery_email',
        label: 'Recovery email',
        value: credential.recovery_email,
        masked: maskEmail(credential.recovery_email),
      })
    }
  }

  const toggleVisible = (field: SecretField) => {
    setVisible((current) => ({ ...current, [field]: !current[field] }))
  }

  const copy = async (label: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value)
      onCopied?.(`${label} copied to the clipboard.`)
    } catch {
      onCopied?.('Cannot copy. Select the text and copy it by hand.', 'warning')
    }
  }

  const toggleQr = async (row: FieldRow) => {
    if (qrCodes[row.field]) {
      setQrCodes((current) => {
        const next = { ...current }
        delete next[row.field]
        return next
      })
      return
    }
    setQrError('')
    if (row.field === 'password' && state.data?.qr_code) {
      setQrCodes((current) => ({ ...current, password: state.data!.qr_code }))
      return
    }
    if (!credential) return
    try {
      const data = await api.fieldQr(credential.id, row.field)
      setQrCodes((current) => ({ ...current, [row.field]: data.qr_code }))
    } catch (error) {
      setQrError(error instanceof Error ? error.message : 'Cannot make the QR code.')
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
          <Stack spacing={2}>
            {qrError ? <Alert severity="error">{qrError}</Alert> : null}
            {fields.map((row) => {
              const name = row.field
              const nameText = ariaName(name)
              const shown = visible[row.field]
              const shownQr = qrCodes[row.field]
              const displayValue = shown ? row.value : name === 'password' ? row.value : row.masked
              return (
                <Box key={row.field}>
                  <TextField
                    label={row.label}
                    value={displayValue}
                    fullWidth
                    size="small"
                    type={name === 'password' && !shown ? 'password' : 'text'}
                    InputProps={{
                      readOnly: true,
                      sx: { fontFamily: MONO_FONT },
                      endAdornment: (
                        <InputAdornment position="end">
                          <Tooltip title={shown ? 'Hide' : 'Show'}>
                            <IconButton
                              edge="end"
                              size="small"
                              onClick={() => toggleVisible(row.field)}
                              aria-label={`${shown ? 'Hide' : 'Show'} ${nameText}`}
                            >
                              {shown ? (
                                <VisibilityOffIcon fontSize="small" />
                              ) : (
                                <VisibilityIcon fontSize="small" />
                              )}
                            </IconButton>
                          </Tooltip>
                          <Tooltip title="Copy">
                            <IconButton
                              edge="end"
                              size="small"
                              onClick={() => copy(row.label, row.value)}
                              aria-label={`Copy ${nameText}`}
                            >
                              <ContentCopyIcon fontSize="small" />
                            </IconButton>
                          </Tooltip>
                          <Tooltip title="QR code">
                            <IconButton
                              edge="end"
                              size="small"
                              onClick={() => toggleQr(row)}
                              aria-label={
                                shownQr
                                  ? `Hide QR code for ${nameText}`
                                  : `Show QR code for ${nameText}`
                              }
                            >
                              <QrCode2Icon fontSize="small" />
                            </IconButton>
                          </Tooltip>
                        </InputAdornment>
                      ),
                    }}
                  />
                  {shownQr ? (
                    <Stack spacing={1} alignItems="center" sx={{ mt: 1.5 }}>
                      <Box
                        component="img"
                        src={shownQr}
                        alt={`QR code with the ${nameText}`}
                        sx={{
                          width: 200,
                          height: 200,
                          bgcolor: 'white',
                          borderRadius: 1.5,
                          p: 1.5,
                          border: '1px solid',
                          borderColor: 'divider',
                        }}
                      />
                      <Typography variant="caption" color="text.secondary" textAlign="center">
                        The QR code contains only the {nameText}.
                      </Typography>
                    </Stack>
                  ) : null}
                </Box>
              )
            })}
            {state.data.tokens.length > 0 ? (
              <Box>
                <Typography
                  variant="overline"
                  color="primary"
                  sx={{ display: 'block', mb: 1 }}
                >
                  Tokens
                </Typography>
                <Stack spacing={2}>
                  {state.data.tokens.map((token) => {
                    const label = token.label || 'no-label'
                    const shown = Boolean(tokenVisible[token.id])
                    const shownQr = tokenQrCodes[token.id]
                    return (
                      <Box key={token.id}>
                        <TextField
                          label={label}
                          value={token.token}
                          fullWidth
                          size="small"
                          type={shown ? 'text' : 'password'}
                          InputProps={{
                            readOnly: true,
                            sx: { fontFamily: MONO_FONT },
                            endAdornment: (
                              <InputAdornment position="end">
                                <Tooltip title={shown ? 'Hide' : 'Show'}>
                                  <IconButton
                                    edge="end"
                                    size="small"
                                    onClick={() =>
                                      setTokenVisible((current) => ({
                                        ...current,
                                        [token.id]: !current[token.id],
                                      }))
                                    }
                                    aria-label={`${shown ? 'Hide' : 'Show'} token ${label}`}
                                  >
                                    {shown ? (
                                      <VisibilityOffIcon fontSize="small" />
                                    ) : (
                                      <VisibilityIcon fontSize="small" />
                                    )}
                                  </IconButton>
                                </Tooltip>
                                <Tooltip title="Copy">
                                  <IconButton
                                    edge="end"
                                    size="small"
                                    onClick={() => copy(`Token ${label}`, token.token)}
                                    aria-label={`Copy token ${label}`}
                                  >
                                    <ContentCopyIcon fontSize="small" />
                                  </IconButton>
                                </Tooltip>
                                <Tooltip title="QR code">
                                  <IconButton
                                    edge="end"
                                    size="small"
                                    onClick={() =>
                                      setTokenQrCodes((current) => {
                                        const next = { ...current }
                                        if (next[token.id]) delete next[token.id]
                                        else next[token.id] = token.qr_code
                                        return next
                                      })
                                    }
                                    aria-label={
                                      shownQr
                                        ? `Hide QR code for token ${label}`
                                        : `Show QR code for token ${label}`
                                    }
                                  >
                                    <QrCode2Icon fontSize="small" />
                                  </IconButton>
                                </Tooltip>
                              </InputAdornment>
                            ),
                          }}
                        />
                        {shownQr ? (
                          <Stack spacing={1} alignItems="center" sx={{ mt: 1.5 }}>
                            <Box
                              component="img"
                              src={shownQr}
                              alt={`QR code with token ${label}`}
                              sx={{
                                width: 200,
                                height: 200,
                                bgcolor: 'white',
                                borderRadius: 1.5,
                                p: 1.5,
                                border: '1px solid',
                                borderColor: 'divider',
                              }}
                            />
                            <Typography
                              variant="caption"
                              color="text.secondary"
                              textAlign="center"
                            >
                              The QR code contains only this token.
                            </Typography>
                          </Stack>
                        ) : null}
                      </Box>
                    )
                  })}
                </Stack>
              </Box>
            ) : null}
            {credential?.authenticator ? (
              <TextField
                label="Authenticator"
                value={credential.authenticator}
                fullWidth
                size="small"
                InputProps={{
                  readOnly: true,
                  endAdornment: (
                    <InputAdornment position="end">
                      <Tooltip title="Copy">
                        <IconButton
                          edge="end"
                          size="small"
                          onClick={() => copy('Authenticator', credential.authenticator)}
                          aria-label="Copy authenticator"
                        >
                          <ContentCopyIcon fontSize="small" />
                        </IconButton>
                      </Tooltip>
                    </InputAdornment>
                  ),
                }}
              />
            ) : null}
            <Typography variant="caption" color="text.secondary">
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

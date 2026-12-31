import AddIcon from '@mui/icons-material/Add'
import AutorenewIcon from '@mui/icons-material/Autorenew'
import CheckCircleRoundedIcon from '@mui/icons-material/CheckCircleRounded'
import ContentCopyIcon from '@mui/icons-material/ContentCopy'
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline'
import RadioButtonUncheckedRoundedIcon from '@mui/icons-material/RadioButtonUncheckedRounded'
import VisibilityIcon from '@mui/icons-material/Visibility'
import VisibilityOffIcon from '@mui/icons-material/VisibilityOff'
import {
  Alert,
  Autocomplete,
  Box,
  Button,
  Checkbox,
  CircularProgress,
  Collapse,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  IconButton,
  InputAdornment,
  Stack,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  Typography,
} from '@mui/material'
import { useEffect, useMemo, useState } from 'react'

import { ApiError, api } from '../api/client'
import { DEFAULT_POLICY, normalizePolicy, ruleChecklist } from '../password'
import type { Credential, CredentialPayload, PasswordIssue, PasswordPolicy, TargetKind } from '../types'


interface FormValues {
  kind: TargetKind
  target: string
  label: string
  email: string
  username: string
  phone: string
  recovery_email: string
  authenticator: string
  password: string
  password_confirm: string
}

const EMPTY_VALUES: FormValues = {
  kind: 'domain',
  target: '',
  label: '',
  email: '',
  username: '',
  phone: '',
  recovery_email: '',
  authenticator: '',
  password: '',
  password_confirm: '',
}

interface TokenDraft {
  key: string
  id?: number
  label: string
  token: string
  hasToken: boolean
  visible: boolean
}

let tokenKeyCounter = 0

function nextTokenKey(): string {
  tokenKeyCounter += 1
  return `token-${Date.now()}-${tokenKeyCounter}`
}

interface Props {
  open: boolean
  credential: Credential | null
  onClose: () => void
  onRequestSave: (payload: CredentialPayload) => Promise<void>
  onCopied?: (message: string, severity?: 'success' | 'warning') => void
}

function messagesOf(value: unknown): string[] {
  if (!value) return []
  if (!Array.isArray(value)) return [String(value)]
  return value
    .map((item) => (typeof item === 'string' ? item : (item as PasswordIssue)?.message))
    .filter(Boolean) as string[]
}

export default function CredentialFormDialog({
  open,
  credential,
  onClose,
  onRequestSave,
  onCopied,
}: Props) {
  const editing = Boolean(credential)
  const [values, setValues] = useState<FormValues>(EMPTY_VALUES)
  const [policy, setPolicy] = useState<PasswordPolicy>(DEFAULT_POLICY)
  const [errors, setErrors] = useState<Record<string, string[]>>({})
  const [formError, setFormError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [generating, setGenerating] = useState(false)
  const [visible, setVisible] = useState(false)
  const [advanced, setAdvanced] = useState(false)
  const [authenticatorOptions, setAuthenticatorOptions] = useState<string[]>([])
  const [authenticatorInput, setAuthenticatorInput] = useState('')
  const [tokenRows, setTokenRows] = useState<TokenDraft[]>([])
  const [revealing, setRevealing] = useState<string>('')

  useEffect(() => {
    if (!open) return
    let active = true
    api
      .listAuthenticators()
      .then((data) => {
        if (active) setAuthenticatorOptions(data.items.map((item) => item.name))
      })
      .catch(() => {
        if (active) setAuthenticatorOptions([])
      })
    return () => {
      active = false
    }
  }, [open])

  useEffect(() => {
    if (!open) return
    let active = true
    setValues(
      credential
        ? {
            kind: credential.target.kind,
            target: credential.target.value,
            label: credential.label || '',
            email: credential.email || '',
            username: credential.username || '',
            phone: credential.phone || '',
            recovery_email: credential.recovery_email || '',
            authenticator: credential.authenticator || '',
            password: '',
            password_confirm: '',
          }
        : { ...EMPTY_VALUES },
    )
    setAuthenticatorInput(credential?.authenticator || '')
    const savedTokens = credential?.tokens || []
    const rows: TokenDraft[] = savedTokens.map((token) => ({
      key: nextTokenKey(),
      id: token.id,
      label: token.label || '',
      token: '',
      hasToken: token.has_token,
      visible: false,
    }))
    setTokenRows(rows)
    setRevealing('')
    // Fill the saved token strings, so the edit form can show or copy them.
    savedTokens.forEach((token, index) => {
      if (!token.has_token) return
      const key = rows[index].key
      api
        .revealToken(token.id)
        .then((data) => {
          if (!active) return
          setTokenRows((current) =>
            current.map((row) =>
              row.key === key && row.id === token.id && !row.token
                ? { ...row, token: data.token }
                : row,
            ),
          )
        })
        .catch(() => {
          // The token stays empty and can be typed again.
        })
    })
    setPolicy(normalizePolicy(credential?.password_policy))
    setErrors({})
    setFormError('')
    setSubmitting(false)
    setGenerating(false)
    setVisible(false)
    setAdvanced(false)
    return () => {
      active = false
    }
  }, [open, credential])

  const setField =
    (field: keyof FormValues) =>
    (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      setValues((prev) => ({ ...prev, [field]: event.target.value }))

  const setPolicyField = <K extends keyof PasswordPolicy>(field: K, value: PasswordPolicy[K]) =>
    setPolicy((prev) => ({ ...prev, [field]: value }))

  const handleAuthenticatorChange = (raw: string) => {
    const value = raw.trim()
    setValues((prev) => ({ ...prev, authenticator: value }))
    setAuthenticatorInput(value)
    if (!value) return
    const existing = authenticatorOptions.find(
      (name) => name.toLowerCase() === value.toLowerCase(),
    )
    if (existing) {
      setValues((prev) => ({ ...prev, authenticator: existing }))
      setAuthenticatorInput(existing)
      return
    }
    setAuthenticatorOptions((prev) => [...prev, value])
    api
      .createAuthenticator(value)
      .then((saved) => {
        setAuthenticatorOptions((prev) =>
          prev.map((name) => (name === value ? saved.name : name)),
        )
        setValues((prev) =>
          prev.authenticator === value ? { ...prev, authenticator: saved.name } : prev,
        )
        setAuthenticatorInput((prev) => (prev === value ? saved.name : prev))
      })
      .catch(() => {
        // The credential save also creates the name.
      })
  }

  const addTokenRow = () => {
    setTokenRows((rows) => [
      ...rows,
      { key: nextTokenKey(), label: '', token: '', hasToken: false, visible: false },
    ])
  }

  const updateTokenRow = (key: string, patch: Partial<TokenDraft>) => {
    setTokenRows((rows) =>
      rows.map((row) => (row.key === key ? { ...row, ...patch } : row)),
    )
  }

  const removeTokenRow = (key: string) => {
    setTokenRows((rows) => rows.filter((row) => row.key !== key))
  }

  const toggleTokenVisibility = async (row: TokenDraft) => {
    if (row.visible) {
      updateTokenRow(row.key, { visible: false })
      return
    }
    if (row.token) {
      updateTokenRow(row.key, { visible: true })
      return
    }
    if (!row.id || !row.hasToken) {
      updateTokenRow(row.key, { visible: true })
      return
    }
    setRevealing(row.key)
    setFormError('')
    try {
      const data = await api.revealToken(row.id)
      updateTokenRow(row.key, { token: data.token, visible: true })
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'Cannot open this token.')
    } finally {
      setRevealing('')
    }
  }

  const copyToken = async (row: TokenDraft) => {
    if (!row.token) return
    try {
      await navigator.clipboard.writeText(row.token)
      onCopied?.('Token copied to the clipboard.')
    } catch {
      onCopied?.('Cannot copy. Select the text and copy it by hand.', 'warning')
    }
  }

  const targetIsPackage = values.kind === 'package'
  const identityMissing = !values.email.trim() && !values.username.trim() && !values.phone.trim()

  const checklist = useMemo(() => ruleChecklist(values.password, policy), [values.password, policy])
  const passwordPassing = checklist.every((rule) => rule.passed)

  const generate = async () => {
    setGenerating(true)
    setFormError('')
    try {
      const data = await api.generatePassword(policy)
      setValues((prev) => ({
        ...prev,
        password: data.password,
        password_confirm: data.password,
      }))
      setVisible(true)
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'Cannot generate a password.')
    } finally {
      setGenerating(false)
    }
  }

  const copyPassword = async () => {
    if (!values.password) return
    try {
      await navigator.clipboard.writeText(values.password)
      onCopied?.('Password copied to the clipboard.')
    } catch {
      onCopied?.('Cannot copy. Select the text and copy it by hand.', 'warning')
    }
  }

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault()
    const nextErrors: Record<string, string[]> = {}
    if (!values.target.trim()) {
      nextErrors.target = ['A domain or package is required.']
    }
    if (identityMissing) {
      nextErrors.identity = ['Add at least one of email, username or phone.']
    }
    if (!editing && !values.password) {
      nextErrors.password = ['The password is required.']
    }
    if (values.password && values.password !== values.password_confirm) {
      nextErrors.password_confirm = ['The passwords do not match.']
    }
    if (values.password && !passwordPassing) {
      nextErrors.password = checklist
        .filter((rule) => !rule.passed)
        .map((rule) => rule.label)
    }
    tokenRows.forEach((row, index) => {
      const needsToken = !row.id || !row.hasToken
      if (needsToken && !row.token) {
        nextErrors[`token-${index}`] = ['The token string is required.']
      }
    })

    setErrors(nextErrors)
    setFormError('')
    if (Object.keys(nextErrors).length > 0) return

    setSubmitting(true)
    try {
      const payload: CredentialPayload = {
        kind: values.kind,
        target: values.target.trim(),
        label: values.label.trim(),
        email: values.email.trim(),
        username: values.username.trim(),
        phone: values.phone.trim(),
        recovery_email: values.recovery_email.trim(),
        authenticator: values.authenticator.trim(),
        policy,
        tokens: tokenRows.map((row) => ({
          ...(row.id ? { id: row.id } : {}),
          label: row.label.trim(),
          token: row.token,
        })),
      }
      if (values.password) {
        payload.password = values.password
        payload.password_confirm = values.password_confirm
      }
      await onRequestSave(payload)
    } catch (error) {
      if (error instanceof ApiError) {
        setFormError(error.message)
        setErrors(error.details as Record<string, string[]>)
      } else {
        setFormError(error instanceof Error ? error.message : 'Something went wrong. Try again.')
      }
    } finally {
      setSubmitting(false)
    }
  }

  const fieldError = (name: string) => messagesOf(errors[name])[0] || ''

  return (
    <Dialog open={open} onClose={submitting ? undefined : onClose} fullWidth maxWidth="sm">
      <DialogTitle>{editing ? 'Edit credential' : 'Add a credential'}</DialogTitle>
      <Box component="form" onSubmit={handleSubmit} noValidate>
        <DialogContent dividers>
          <Stack spacing={2}>
            {formError ? <Alert severity="error">{formError}</Alert> : null}

            <ToggleButtonGroup
              exclusive
              value={values.kind}
              onChange={(_, value: TargetKind | null) => value && setValues((p) => ({ ...p, kind: value }))}
              aria-label="Domain or package"
            >
              <ToggleButton value="domain">Website domain</ToggleButton>
              <ToggleButton value="package">Mobile package</ToggleButton>
            </ToggleButtonGroup>

            <TextField
              label={targetIsPackage ? 'Package name' : 'Domain'}
              value={values.target}
              onChange={setField('target')}
              placeholder={targetIsPackage ? 'com.example.app' : 'example.com'}
              error={Boolean(fieldError('target'))}
              helperText={
                fieldError('target') ||
                (targetIsPackage ? 'For example com.whatsapp' : 'For example github.com')
              }
              autoFocus
              required
              fullWidth
              inputProps={{ 'aria-label': targetIsPackage ? 'Package name' : 'Domain' }}
            />
            <TextField
              label="Label (optional)"
              value={values.label}
              onChange={setField('label')}
              placeholder="Work, personal…"
              fullWidth
            />

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <TextField
                label="Recovery email (optional)"
                value={values.recovery_email}
                onChange={setField('recovery_email')}
                placeholder="backup@example.com"
              />
              <Autocomplete
                freeSolo
                options={authenticatorOptions}
                value={values.authenticator || null}
                inputValue={authenticatorInput}
                onChange={(_, next) =>
                  handleAuthenticatorChange(typeof next === 'string' ? next : '')
                }
                onInputChange={(_, next) => setAuthenticatorInput(next)}
                filterOptions={(options, state) => {
                  const query = state.inputValue.trim().toLowerCase()
                  const filtered = options.filter((name) =>
                    name.toLowerCase().includes(query),
                  )
                  const raw = state.inputValue.trim()
                  if (
                    raw &&
                    !options.some((name) => name.toLowerCase() === raw.toLowerCase())
                  ) {
                    filtered.push(raw)
                  }
                  return filtered
                }}
                getOptionLabel={(option) => option}
                renderOption={(props, option) => {
                  const { key, ...rest } = props
                  const isNew = !authenticatorOptions.includes(option)
                  return (
                    <li key={key} {...rest}>
                      {isNew ? `Add "${option}"` : option}
                    </li>
                  )
                }}
                renderInput={(params) => (
                  <TextField
                    {...params}
                    label="Authenticator (optional)"
                    placeholder="Search or add a name, for example Authy"
                  />
                )}
              />
            </div>

            <Box>
              <Typography variant="subtitle2" gutterBottom>
                Identity
              </Typography>
              <Typography variant="caption" color="text.secondary">
                Add one, two or all three. They belong to the same account.
              </Typography>
              <div className="mt-2 grid grid-cols-1 gap-3 sm:grid-cols-3">
                <TextField label="Email" value={values.email} onChange={setField('email')} />
                <TextField label="Username" value={values.username} onChange={setField('username')} />
                <TextField label="Phone" value={values.phone} onChange={setField('phone')} />
              </div>
              {fieldError('identity') ? (
                <Typography variant="caption" color="error" sx={{ display: 'block', mt: 1 }}>
                  {fieldError('identity')}
                </Typography>
              ) : null}
            </Box>

            <Box>
              <Stack direction="row" alignItems="center" justifyContent="space-between" spacing={1}>
                <Box>
                  <Typography variant="subtitle2">API tokens (optional)</Typography>
                  <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
                    Tokens for this account. Each token has its own label.
                  </Typography>
                </Box>
                <Button size="small" startIcon={<AddIcon />} onClick={addTokenRow}>
                  Add token
                </Button>
              </Stack>
              {tokenRows.length === 0 ? (
                <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1 }}>
                  No tokens for this account.
                </Typography>
              ) : null}
              {tokenRows.map((row, index) => {
                const tokenError = fieldError(`token-${index}`)
                const savedEmpty = Boolean(row.id) && row.hasToken && !row.token
                const busy = revealing === row.key
                return (
                  <Box
                    key={row.key}
                    sx={{
                      mt: 1.5,
                      p: 1.5,
                      border: '1px solid',
                      borderColor: 'divider',
                      borderRadius: 1.5,
                    }}
                  >
                    <Stack
                      direction={{ xs: 'column', sm: 'row' }}
                      spacing={1}
                      alignItems={{ xs: 'stretch', sm: 'flex-start' }}
                    >
                      <TextField
                        size="small"
                        label="Token label"
                        value={row.label}
                        onChange={(event) =>
                          updateTokenRow(row.key, { label: event.target.value })
                        }
                        placeholder="Read and write, CI…"
                        sx={{ flex: '0 1 180px' }}
                        inputProps={{ 'aria-label': `Token label ${index + 1}` }}
                      />
                      <TextField
                        size="small"
                        label="Token"
                        value={row.token}
                        onChange={(event) =>
                          updateTokenRow(row.key, { token: event.target.value })
                        }
                        type={row.visible ? 'text' : 'password'}
                        placeholder={row.id ? 'Leave empty to keep the saved token' : 'Paste the token'}
                        error={Boolean(tokenError)}
                        helperText={tokenError}
                        sx={{ flex: 1 }}
                        inputProps={{ 'aria-label': `Token ${index + 1}` }}
                        InputProps={{
                          endAdornment: (
                            <InputAdornment position="end">
                              <Tooltip title="Copy">
                                <span>
                                  <IconButton
                                    size="small"
                                    edge="end"
                                    disabled={!row.token}
                                    onClick={() => copyToken(row)}
                                    aria-label={`Copy token ${index + 1}`}
                                  >
                                    <ContentCopyIcon fontSize="small" />
                                  </IconButton>
                                </span>
                              </Tooltip>
                              <Tooltip title={row.visible ? 'Hide' : 'Show'}>
                                <span>
                                  <IconButton
                                    size="small"
                                    edge="end"
                                    disabled={busy}
                                    onClick={() => toggleTokenVisibility(row)}
                                    aria-label={
                                      row.visible
                                        ? `Hide token ${index + 1}`
                                        : `Show token ${index + 1}`
                                    }
                                  >
                                    {busy ? (
                                      <CircularProgress size={16} />
                                    ) : row.visible ? (
                                      <VisibilityOffIcon fontSize="small" />
                                    ) : (
                                      <VisibilityIcon fontSize="small" />
                                    )}
                                  </IconButton>
                                </span>
                              </Tooltip>
                            </InputAdornment>
                          ),
                        }}
                      />
                      <Tooltip title="Remove this token">
                        <IconButton
                          size="small"
                          onClick={() => removeTokenRow(row.key)}
                          aria-label={`Remove token ${index + 1}`}
                          sx={{ alignSelf: { xs: 'flex-end', sm: 'center' } }}
                        >
                          <DeleteOutlineIcon fontSize="small" />
                        </IconButton>
                      </Tooltip>
                    </Stack>
                    {savedEmpty ? (
                      <Typography variant="caption" color="text.secondary">
                        The saved token stays as it is.
                      </Typography>
                    ) : null}
                  </Box>
                )
              })}
            </Box>

            <TextField
              label="Password"
              value={values.password}
              onChange={setField('password')}
              type={visible ? 'text' : 'password'}
              required={!editing}
              error={Boolean(fieldError('password'))}
              helperText={
                fieldError('password') ||
                (editing ? 'Leave empty to keep the current password.' : 'Type one or generate one.')
              }
              fullWidth
              inputProps={{ 'aria-label': 'Password' }}
              InputProps={{
                endAdornment: (
                  <InputAdornment position="end">
                    <Tooltip title="Generate a password that fits the rules">
                      <span>
                        <IconButton
                          onClick={generate}
                          disabled={generating}
                          edge="end"
                          aria-label="Generate password"
                        >
                          {generating ? <CircularProgress size={18} /> : <AutorenewIcon />}
                        </IconButton>
                      </span>
                    </Tooltip>
                    <Tooltip title="Copy">
                      <span>
                        <IconButton
                          onClick={copyPassword}
                          disabled={!values.password}
                          edge="end"
                          aria-label="Copy password"
                        >
                          <ContentCopyIcon fontSize="small" />
                        </IconButton>
                      </span>
                    </Tooltip>
                    <Tooltip title={visible ? 'Hide' : 'Show'}>
                      <IconButton
                        onClick={() => setVisible((value) => !value)}
                        edge="end"
                        aria-label={visible ? 'Hide password' : 'Show password'}
                      >
                        {visible ? <VisibilityOffIcon /> : <VisibilityIcon />}
                      </IconButton>
                    </Tooltip>
                  </InputAdornment>
                ),
              }}
            />

            {values.password ? (
              <Box
                data-testid="password-rules"
                sx={{
                  border: '1px solid',
                  borderColor: 'divider',
                  borderRadius: 1.5,
                  p: 1.5,
                  bgcolor: 'background.default',
                }}
              >
                <Typography variant="caption" color="text.secondary">
                  Checked on this page, before it is saved.
                </Typography>
                <div className="mt-1 grid grid-cols-1 gap-1 sm:grid-cols-2">
                  {checklist.map((rule) => (
                    <Stack key={rule.code} direction="row" spacing={0.75} alignItems="center">
                      {rule.passed ? (
                        <CheckCircleRoundedIcon sx={{ fontSize: 16, color: 'success.main' }} />
                      ) : (
                        <RadioButtonUncheckedRoundedIcon sx={{ fontSize: 16, color: 'text.secondary' }} />
                      )}
                      <Typography
                        variant="caption"
                        color={rule.passed ? 'text.secondary' : 'error'}
                      >
                        {rule.label}
                      </Typography>
                    </Stack>
                  ))}
                </div>
              </Box>
            ) : null}

            <TextField
              label="Confirm password"
              value={values.password_confirm}
              onChange={setField('password_confirm')}
              type={visible ? 'text' : 'password'}
              required={!editing}
              error={Boolean(fieldError('password_confirm'))}
              helperText={fieldError('password_confirm')}
              fullWidth
              inputProps={{ 'aria-label': 'Confirm password' }}
            />

            <Button
              variant="text"
              size="small"
              onClick={() => setAdvanced((value) => !value)}
              sx={{ alignSelf: 'flex-start' }}
            >
              {advanced ? 'Hide advanced password rules' : 'Advanced password rules'}
            </Button>
            <Collapse in={advanced} unmountOnExit>
              <Box
                sx={{
                  border: '1px solid',
                  borderColor: 'divider',
                  borderRadius: 1.5,
                  p: 2,
                }}
              >
                <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
                  A checked class must appear in the password. An unchecked class is not
                  accepted at all.
                </Typography>
                <div className="grid grid-cols-1 gap-0 sm:grid-cols-2">
                  <FormControlLabel
                    control={
                      <Checkbox
                        checked={policy.has_lowercase}
                        onChange={(event) => setPolicyField('has_lowercase', event.target.checked)}
                      />
                    }
                    label="Lowercase letters (a–z)"
                  />
                  <FormControlLabel
                    control={
                      <Checkbox
                        checked={policy.has_uppercase}
                        onChange={(event) => setPolicyField('has_uppercase', event.target.checked)}
                      />
                    }
                    label="Uppercase letters (A–Z)"
                  />
                  <FormControlLabel
                    control={
                      <Checkbox
                        checked={policy.has_number}
                        onChange={(event) => setPolicyField('has_number', event.target.checked)}
                      />
                    }
                    label="Numbers (0–9)"
                  />
                  <FormControlLabel
                    control={
                      <Checkbox
                        checked={policy.has_special}
                        onChange={(event) => setPolicyField('has_special', event.target.checked)}
                      />
                    }
                    label="Special characters (!@#…)"
                  />
                </div>
                <TextField
                  label="Minimum length"
                  type="number"
                  value={policy.min_length}
                  onChange={(event) => {
                    const value = Number(event.target.value)
                    if (Number.isFinite(value)) setPolicyField('min_length', value)
                  }}
                  inputProps={{ min: 4, max: 128 }}
                  sx={{ width: 180, mt: 1 }}
                  fullWidth={false}
                />
              </Box>
            </Collapse>
          </Stack>
        </DialogContent>
        <DialogActions sx={{ px: 3, py: 2 }}>
          <Button onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
          <Button type="submit" variant="contained" disabled={submitting}>
            {submitting ? 'Saving…' : editing ? 'Save changes' : 'Add credential'}
          </Button>
        </DialogActions>
      </Box>
    </Dialog>
  )
}

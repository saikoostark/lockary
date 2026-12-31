import AddIcon from '@mui/icons-material/Add'
import DarkModeOutlinedIcon from '@mui/icons-material/DarkModeOutlined'
import LightModeOutlinedIcon from '@mui/icons-material/LightModeOutlined'
import LockOutlinedIcon from '@mui/icons-material/LockOutlined'
import {
  Alert,
  AppBar,
  Box,
  Button,
  Chip,
  Container,
  CssBaseline,
  IconButton,
  Snackbar,
  Stack,
  ToggleButton,
  ToggleButtonGroup,
  Toolbar,
  Tooltip,
  Typography,
} from '@mui/material'
import { ThemeProvider } from '@mui/material/styles'
import { useCallback, useEffect, useLayoutEffect, useMemo, useState } from 'react'

import { api } from './api/client'
import CredentialFormDialog from './components/CredentialFormDialog'
import CredentialTable from './components/CredentialTable'
import DeleteDialog from './components/DeleteDialog'
import DuplicateDialog from './components/DuplicateDialog'
import GroupedCredentialTable from './components/GroupedCredentialTable'
import SearchPanel from './components/SearchPanel'
import SecretDialog from './components/SecretDialog'
import { buildTheme } from './theme'
import type {
  Credential,
  CredentialPage,
  CredentialPayload,
  FilterGroup,
  Mode,
  SearchQuery,
  TargetGroupPage,
} from './types'
import {
  EMPTY_PAGINATION,
  hasActiveConditions,
  newCondition,
  newGroup,
  toSearchNode,
} from './utils'

type Severity = 'success' | 'info' | 'warning' | 'error'

interface Snack {
  message: string
  severity: Severity
}

type ViewMode = 'scattered' | 'grouped'

function initialMode(): Mode {
  const stored = window.localStorage.getItem('lockary-theme')
  // Light is the default. Only a stored value changes it.
  return stored === 'dark' ? 'dark' : 'light'
}

function initialView(): ViewMode {
  return window.localStorage.getItem('lockary-view') === 'scattered' ? 'scattered' : 'grouped'
}

export default function App() {
  const [mode, setMode] = useState<Mode>(initialMode)
  const theme = useMemo(() => buildTheme(mode), [mode])

  const [draftFilter, setDraftFilter] = useState<FilterGroup>(newGroup)
  const [appliedFilter, setAppliedFilter] = useState<FilterGroup>(newGroup)
  const [ordering, setOrdering] = useState('-created_at')
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(10)
  const [result, setResult] = useState<CredentialPage>({
    items: [],
    pagination: EMPTY_PAGINATION,
  })
  const [viewMode, setViewMode] = useState<ViewMode>(initialView)
  const [groupsResult, setGroupsResult] = useState<TargetGroupPage>({
    groups: [],
    pagination: EMPTY_PAGINATION,
    total_credentials: 0,
  })
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [keyAvailable, setKeyAvailable] = useState(true)
  const [snack, setSnack] = useState<Snack | null>(null)

  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<Credential | null>(null)
  const [secretFor, setSecretFor] = useState<Credential | null>(null)
  const [deleteFor, setDeleteFor] = useState<Credential | null>(null)
  const [pendingSave, setPendingSave] = useState<CredentialPayload | null>(null)
  const [duplicateMatches, setDuplicateMatches] = useState<Credential[] | null>(null)
  const [savingAnyway, setSavingAnyway] = useState(false)

  const filtersActive = hasActiveConditions(appliedFilter)

  const notify = useCallback((message: string, severity: Severity = 'success') => {
    setSnack({ message, severity })
  }, [])

  // Runs before the browser paints, so a mode change never shows a light frame.
  useLayoutEffect(() => {
    window.localStorage.setItem('lockary-theme', mode)
    document.documentElement.classList.toggle('dark', mode === 'dark')
    document.documentElement.style.colorScheme = mode
    const meta = document.querySelector('meta[name="theme-color"]')
    if (meta) {
      meta.setAttribute('content', mode === 'dark' ? '#0a0a0b' : '#f3f0eb')
    }
  }, [mode])

  useEffect(() => {
    api
      .health()
      .then((data) => setKeyAvailable(Boolean(data.key_available)))
      .catch(() => setKeyAvailable(false))
  }, [])

  const load = useCallback(async () => {
    setLoading(true)
    setLoadError('')
    try {
      const groups = toSearchNode(appliedFilter)
      if (viewMode === 'grouped') {
        const query: SearchQuery = {
          ...(groups ? { groups } : {}),
          ordering,
          page,
          page_size: pageSize,
        }
        const data = await api.groupedCredentials(query)
        setGroupsResult(data)
      } else {
        const data = groups
          ? await api.searchCredentials({ groups, ordering, page, page_size: pageSize })
          : await api.listCredentials({ page, page_size: pageSize })
        setResult(data)
      }
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : 'Cannot load your vault.')
      // Keep the rows that are already on the screen, so the page does not jump.
      if (viewMode === 'grouped') {
        setGroupsResult((previous) =>
          previous.groups.length > 0
            ? previous
            : {
                groups: [],
                pagination: { ...EMPTY_PAGINATION, page, page_size: pageSize },
                total_credentials: 0,
              },
        )
      } else {
        setResult((previous) =>
          previous.items.length > 0
            ? previous
            : {
                items: [],
                pagination: { ...EMPTY_PAGINATION, page, page_size: pageSize },
              },
        )
      }
    } finally {
      setLoading(false)
    }
  }, [appliedFilter, ordering, page, pageSize, viewMode])

  useEffect(() => {
    load()
  }, [load])

  useEffect(() => {
    if (loading || page <= 1) return
    if (viewMode === 'grouped') {
      if (groupsResult.pagination.total > 0 && groupsResult.groups.length === 0) {
        setPage((current) => Math.max(1, current - 1))
      }
    } else if (result.pagination.total > 0 && result.items.length === 0) {
      setPage((current) => Math.max(1, current - 1))
    }
  }, [loading, viewMode, result, groupsResult, page])

  const loadTargetCredentials = useCallback(
    async (targetId: number) => {
      const groups = toSearchNode(appliedFilter)
      const query: SearchQuery = {
        ...(groups ? { groups } : {}),
        ordering,
        page: 1,
        page_size: 100,
      }
      const data = await api.targetCredentials(targetId, query)
      return data.items
    },
    [appliedFilter, ordering],
  )

  const persist = useCallback(
    async (payload: CredentialPayload) => {
      const wasEditing = Boolean(editing)
      if (wasEditing && editing) {
        await api.updateCredential(editing.id, payload)
        notify('Credential updated.')
      } else {
        await api.createCredential(payload)
        notify('Credential added.')
      }
      setFormOpen(false)
      setEditing(null)
      setPendingSave(null)
      setDuplicateMatches(null)
      if (!wasEditing && page !== 1) {
        setPage(1)
      } else {
        await load()
      }
    },
    [editing, page, load, notify],
  )

  const handleRequestSave = async (payload: CredentialPayload) => {
    if (!editing) {
      const duplicates = await api.checkDuplicates({
        kind: payload.kind,
        target: payload.target,
        email: payload.email,
        username: payload.username,
        phone: payload.phone,
      })
      if (duplicates.has_matches) {
        setPendingSave(payload)
        setDuplicateMatches(duplicates.matches)
        return
      }
    }
    await persist(payload)
  }

  const handleSaveAnyway = async () => {
    if (!pendingSave) return
    setSavingAnyway(true)
    try {
      await persist(pendingSave)
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Cannot save this credential.', 'error')
      setDuplicateMatches(null)
    } finally {
      setSavingAnyway(false)
    }
  }

  const handleOpenExisting = (match: Credential) => {
    const filter = newGroup([
      { ...newCondition('target'), value: match.target.value },
    ])
    setDraftFilter(filter)
    setAppliedFilter(filter)
    setPage(1)
    setFormOpen(false)
    setEditing(null)
    setPendingSave(null)
    setDuplicateMatches(null)
    notify('Showing the existing entry.', 'info')
  }

  const confirmDelete = async () => {
    if (!deleteFor) return
    await api.deleteCredential(deleteFor.id)
  }

  const handleDeleted = () => {
    setDeleteFor(null)
    notify('Credential deleted.')
    load()
  }

  const handleSearch = () => {
    setAppliedFilter(draftFilter)
    setPage(1)
  }

  const handleReset = () => {
    const empty = newGroup()
    setDraftFilter(empty)
    setAppliedFilter(empty)
    setPage(1)
  }

  return (
    <ThemeProvider theme={theme}>
      <CssBaseline />
      <Box sx={{ minHeight: '100vh', pb: 8 }}>
        <AppBar
          position="sticky"
          color="transparent"
          elevation={0}
          sx={{
            backdropFilter: 'blur(18px)',
            bgcolor: mode === 'dark' ? 'rgba(10,10,11,0.72)' : 'rgba(243,240,235,0.78)',
            borderBottom: '1px solid',
            borderColor: 'divider',
          }}
        >
          <Container maxWidth="lg">
            <Toolbar disableGutters sx={{ minHeight: { xs: 64, sm: 72 }, gap: 1.5 }}>
              <Box
                sx={{
                  width: 40,
                  height: 40,
                  borderRadius: 1.5,
                  display: 'grid',
                  placeItems: 'center',
                  background: 'linear-gradient(135deg, #7fe3b0 0%, #2f9d70 100%)',
                  color: '#05130c',
                  boxShadow: '0 8px 24px -12px rgba(47,157,112,0.9)',
                }}
              >
                <LockOutlinedIcon fontSize="small" />
              </Box>
              <Box sx={{ flexGrow: 1, minWidth: 0 }}>
                <Typography variant="subtitle1" fontWeight={800} letterSpacing="-0.02em">
                  Lockary
                </Typography>
                <Typography
                  variant="caption"
                  color="text.secondary"
                  sx={{ display: { xs: 'none', sm: 'block' } }}
                >
                  Local vault · encrypted at rest
                </Typography>
              </Box>
              <Tooltip title={mode === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}>
                <IconButton
                  onClick={() => setMode((value) => (value === 'dark' ? 'light' : 'dark'))}
                  aria-label="Toggle dark mode"
                >
                  {mode === 'dark' ? <LightModeOutlinedIcon /> : <DarkModeOutlinedIcon />}
                </IconButton>
              </Tooltip>
              <Button
                variant="contained"
                startIcon={<AddIcon />}
                onClick={() => {
                  setEditing(null)
                  setFormOpen(true)
                }}
              >
                Add
              </Button>
            </Toolbar>
          </Container>
        </AppBar>

        <Container maxWidth="lg" sx={{ pt: { xs: 4, sm: 6 } }}>
          <Box sx={{ mb: 3 }}>
            <Typography variant="overline" color="primary">
              Private vault
            </Typography>
            <Typography variant="h4" sx={{ mt: 0.5, fontSize: { xs: 30, sm: 38 } }}>
              Your passwords, kept close.
            </Typography>
            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} sx={{ mt: 1.5 }}>
              <Typography variant="body1" color="text.secondary" sx={{ maxWidth: 560 }}>
                Passwords stay encrypted in the database. You see one only when you ask for it.
              </Typography>
              <Chip
                label={`${
                  viewMode === 'grouped'
                    ? groupsResult.total_credentials
                    : result.pagination.total
                } saved`}
                variant="outlined"
                sx={{ alignSelf: { xs: 'flex-start', sm: 'center' } }}
              />
            </Stack>
          </Box>

          {!keyAvailable ? (
            <Alert severity="warning" sx={{ mb: 2 }}>
              No usable key file. Run <code>uv run python manage.py createkey</code> before you
              add or open credentials.
            </Alert>
          ) : null}

          <Stack spacing={2.5}>
            <SearchPanel
              group={draftFilter}
              ordering={ordering}
              onChange={setDraftFilter}
              onOrderingChange={(next) => {
                setOrdering(next)
                setPage(1)
              }}
              onSearch={handleSearch}
              onReset={handleReset}
              loading={loading}
            />

            {loadError ? <Alert severity="error">{loadError}</Alert> : null}

            <Stack direction="row" justifyContent="flex-end">
              <ToggleButtonGroup
                size="small"
                exclusive
                value={viewMode}
                onChange={(_, next: ViewMode | null) => {
                  if (!next) return
                  setViewMode(next)
                  window.localStorage.setItem('lockary-view', next)
                  setPage(1)
                }}
                aria-label="Table view"
              >
                <ToggleButton value="scattered" aria-label="Scattered view">
                  Scattered
                </ToggleButton>
                <ToggleButton value="grouped" aria-label="Grouped by target view">
                  Grouped by target
                </ToggleButton>
              </ToggleButtonGroup>
            </Stack>

            {viewMode === 'grouped' ? (
              <GroupedCredentialTable
                groups={groupsResult.groups}
                pagination={groupsResult.pagination}
                loading={loading}
                filtersActive={filtersActive}
                page={page}
                pageSize={pageSize}
                onPageChange={setPage}
                onPageSizeChange={(size) => {
                  setPageSize(size)
                  setPage(1)
                }}
                onShow={setSecretFor}
                onEdit={(credential) => {
                  setEditing(credential)
                  setFormOpen(true)
                }}
                onDelete={setDeleteFor}
                onAdd={() => {
                  setEditing(null)
                  setFormOpen(true)
                }}
                loadTargetCredentials={loadTargetCredentials}
              />
            ) : (
              <CredentialTable
                credentials={result.items}
                pagination={result.pagination}
                loading={loading}
                filtersActive={filtersActive}
                page={page}
                pageSize={pageSize}
                onPageChange={setPage}
                onPageSizeChange={(size) => {
                  setPageSize(size)
                  setPage(1)
                }}
                onShow={setSecretFor}
                onEdit={(credential) => {
                  setEditing(credential)
                  setFormOpen(true)
                }}
                onDelete={setDeleteFor}
                onAdd={() => {
                  setEditing(null)
                  setFormOpen(true)
                }}
              />
            )}
          </Stack>
        </Container>
      </Box>

      <CredentialFormDialog
        open={formOpen}
        credential={editing}
        onClose={() => {
          setFormOpen(false)
          setEditing(null)
        }}
        onRequestSave={handleRequestSave}
        onCopied={notify}
      />

      <SecretDialog
        open={Boolean(secretFor)}
        credential={secretFor}
        onClose={() => {
          setSecretFor(null)
          load()
        }}
        onCopied={notify}
      />

      <DeleteDialog
        open={Boolean(deleteFor)}
        credential={deleteFor}
        onClose={() => setDeleteFor(null)}
        onConfirm={confirmDelete}
        onDeleted={handleDeleted}
      />

      <DuplicateDialog
        open={Boolean(duplicateMatches)}
        matches={duplicateMatches}
        saving={savingAnyway}
        onClose={() => {
          setDuplicateMatches(null)
          setPendingSave(null)
        }}
        onOpenExisting={handleOpenExisting}
        onSaveAnyway={handleSaveAnyway}
      />

      <Snackbar
        open={Boolean(snack)}
        autoHideDuration={3500}
        onClose={() => setSnack(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
      >
        <Alert
          severity={snack?.severity || 'success'}
          onClose={() => setSnack(null)}
          variant="filled"
        >
          {snack?.message}
        </Alert>
      </Snackbar>
    </ThemeProvider>
  )
}

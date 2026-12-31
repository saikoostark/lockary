import ExpandLessIcon from '@mui/icons-material/ExpandLess'
import ExpandMoreIcon from '@mui/icons-material/ExpandMore'
import KeyOutlinedIcon from '@mui/icons-material/KeyOutlined'
import {
  Alert,
  Avatar,
  Box,
  Button,
  Chip,
  CircularProgress,
  IconButton,
  LinearProgress,
  Paper,
  Skeleton,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TablePagination,
  TableRow,
  Typography,
} from '@mui/material'
import { Fragment, useCallback, useEffect, useRef, useState } from 'react'

import type { Credential, Pagination, TargetGroup } from '../types'
import { formatDate, monogram } from '../utils'
import { CredentialActions, IdentityCell } from './CredentialTable'

interface Props {
  groups: TargetGroup[]
  pagination: Pagination
  loading: boolean
  filtersActive: boolean
  page: number
  pageSize: number
  onPageChange: (page: number) => void
  onPageSizeChange: (size: number) => void
  onShow: (credential: Credential) => void
  onEdit: (credential: Credential) => void
  onDelete: (credential: Credential) => void
  onAdd: () => void
  loadTargetCredentials: (targetId: number) => Promise<Credential[]>
}

interface EntryState {
  items: Credential[]
  loading: boolean
  error: string
}

function TargetHeader({ group }: { group: TargetGroup }) {
  const isPackage = group.target.kind === 'package'
  return (
    <Stack direction="row" spacing={1.5} alignItems="center" sx={{ minWidth: 0 }}>
      <Avatar
        variant="rounded"
        sx={{
          width: 38,
          height: 38,
          borderRadius: 1.5,
          fontSize: 15,
          fontWeight: 700,
          bgcolor: isPackage ? 'secondary.main' : 'primary.main',
          color: isPackage ? 'secondary.contrastText' : 'primary.contrastText',
        }}
      >
        {monogram(group.target.value)}
      </Avatar>
      <Box sx={{ minWidth: 0 }}>
        <Stack direction="row" spacing={0.75} alignItems="center">
          <Typography variant="body2" fontWeight={700} noWrap>
            {group.target.value}
          </Typography>
          <Chip
            size="small"
            label={isPackage ? 'pkg' : 'web'}
            variant="outlined"
            sx={{ height: 18, fontSize: 10 }}
          />
        </Stack>
      </Box>
    </Stack>
  )
}

function SkeletonRows() {
  return (
    <>
      {[0, 1, 2].map((row) => (
        <TableRow key={row}>
          <TableCell>
            <Stack spacing={0.5}>
              <Skeleton variant="text" width={150} height={18} />
              <Skeleton variant="text" width={110} height={14} />
            </Stack>
          </TableCell>
          <TableCell>
            <Skeleton variant="text" width={70} height={18} />
          </TableCell>
          <TableCell>
            <Skeleton variant="text" width={24} height={18} />
          </TableCell>
          <TableCell>
            <Skeleton variant="text" width={96} height={18} />
          </TableCell>
          <TableCell>
            <Skeleton variant="text" width={96} height={18} />
          </TableCell>
          <TableCell align="right">
            <Stack direction="row" spacing={0.5} justifyContent="flex-end">
              <Skeleton variant="circular" width={24} height={24} />
              <Skeleton variant="circular" width={24} height={24} />
              <Skeleton variant="circular" width={24} height={24} />
            </Stack>
          </TableCell>
        </TableRow>
      ))}
    </>
  )
}

function EmptyState({ filtersActive, onAdd }: { filtersActive: boolean; onAdd: () => void }) {
  return (
    <Stack spacing={1} alignItems="center">
      <Avatar
        variant="rounded"
        sx={{ bgcolor: 'action.hover', color: 'text.secondary', width: 48, height: 48 }}
      >
        <KeyOutlinedIcon />
      </Avatar>
      <Typography variant="body2" color="text.secondary">
        {filtersActive
          ? 'No entry matches these filters. Try OR, or clear the filters.'
          : 'Your vault is empty. Add your first credential.'}
      </Typography>
      {!filtersActive ? (
        <Typography
          component="button"
          type="button"
          onClick={onAdd}
          variant="body2"
          sx={{
            border: 0,
            background: 'none',
            color: 'primary.main',
            cursor: 'pointer',
            fontWeight: 700,
          }}
        >
          Add credential
        </Typography>
      ) : null}
    </Stack>
  )
}

export default function GroupedCredentialTable({
  groups,
  pagination,
  loading,
  filtersActive,
  page,
  pageSize,
  onPageChange,
  onPageSizeChange,
  onShow,
  onEdit,
  onDelete,
  onAdd,
  loadTargetCredentials,
}: Props) {
  const firstLoad = loading && groups.length === 0
  const refreshing = loading && groups.length > 0

  const [expanded, setExpanded] = useState<Set<number>>(new Set())
  const [entries, setEntries] = useState<Record<number, EntryState>>({})
  const requested = useRef<Set<number>>(new Set())
  const expandedRef = useRef<Set<number>>(new Set())
  const previousKey = useRef('')
  const previousLoader = useRef<Props['loadTargetCredentials'] | null>(null)

  useEffect(() => {
    expandedRef.current = expanded
  }, [expanded])

  const requestGroup = useCallback(
    (targetId: number) => {
      if (requested.current.has(targetId)) return
      requested.current.add(targetId)
      setEntries((previous) => ({
        ...previous,
        [targetId]: { items: [], loading: true, error: '' },
      }))
      loadTargetCredentials(targetId)
        .then((items) =>
          setEntries((previous) => ({
            ...previous,
            [targetId]: { items, loading: false, error: '' },
          })),
        )
        .catch((error) =>
          setEntries((previous) => ({
            ...previous,
            [targetId]: {
              items: [],
              loading: false,
              error:
                error instanceof Error ? error.message : 'Cannot load these credentials.',
            },
          })),
        )
    },
    [loadTargetCredentials],
  )

  const groupsKey = groups.map((group) => group.target.id).join(',')

  // A new page, filter or ordering folds every target. A plain reload of the
  // same groups keeps them open and loads their rows again.
  useEffect(() => {
    const sameGroups =
      groupsKey !== '' &&
      groupsKey === previousKey.current &&
      loadTargetCredentials === previousLoader.current
    previousKey.current = groupsKey
    previousLoader.current = loadTargetCredentials
    requested.current = new Set()
    setEntries({})
    if (!sameGroups) {
      setExpanded(new Set())
      return
    }
    expandedRef.current.forEach((targetId) => requestGroup(targetId))
  }, [groups, groupsKey, loadTargetCredentials, requestGroup])

  const toggleGroup = (targetId: number) => {
    const isOpen = expanded.has(targetId)
    setExpanded((previous) => {
      const next = new Set(previous)
      if (next.has(targetId)) next.delete(targetId)
      else next.add(targetId)
      return next
    })
    if (!isOpen) requestGroup(targetId)
  }

  const expandAll = () => {
    setExpanded(new Set(groups.map((group) => group.target.id)))
    groups.forEach((group) => requestGroup(group.target.id))
  }

  const collapseAll = () => {
    setExpanded(new Set())
  }

  return (
    <Paper variant="outlined" sx={{ borderRadius: 2, overflow: 'hidden', borderColor: 'divider' }}>
      <Stack
        direction="row"
        spacing={1}
        justifyContent="flex-end"
        sx={{ px: 1.5, py: 1, borderBottom: '1px solid', borderColor: 'divider' }}
      >
        <Button
          size="small"
          variant="outlined"
          startIcon={<ExpandMoreIcon />}
          onClick={expandAll}
          disabled={groups.length === 0}
        >
          Expand all
        </Button>
        <Button
          size="small"
          variant="outlined"
          startIcon={<ExpandLessIcon />}
          onClick={collapseAll}
          disabled={expanded.size === 0}
        >
          Collapse all
        </Button>
      </Stack>
      <Box sx={{ position: 'relative' }}>
        {refreshing ? (
          <LinearProgress
            sx={{ position: 'absolute', top: 0, left: 0, right: 0, height: 2, zIndex: 3 }}
            aria-label="Loading entries"
          />
        ) : null}
        <TableContainer
          sx={{
            maxHeight: '62vh',
            opacity: refreshing ? 0.65 : 1,
            transition: 'opacity 120ms ease',
          }}
        >
          <Table stickyHeader size="small" aria-label="Grouped credentials" sx={{ minWidth: 700 }}>
            <TableHead>
              <TableRow>
                <TableCell>Target or app</TableCell>
                <TableCell>Credentials</TableCell>
                <TableCell>Latest entry</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {firstLoad ? (
                <TableRow>
                  <TableCell colSpan={3} align="center" sx={{ py: 7 }}>
                    <CircularProgress size={26} />
                  </TableCell>
                </TableRow>
              ) : groups.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={3} align="center" sx={{ py: 7 }}>
                    <EmptyState filtersActive={filtersActive} onAdd={onAdd} />
                  </TableCell>
                </TableRow>
              ) : (
                groups.map((group) => {
                  const isOpen = expanded.has(group.target.id)
                  const entry = entries[group.target.id]
                  const isEntryLoading = !entry || entry.loading
                  return (
                    <Fragment key={group.target.id}>
                      <TableRow
                        hover
                        onClick={() => toggleGroup(group.target.id)}
                        sx={{ cursor: 'pointer' }}
                      >
                        <TableCell>
                          <Stack direction="row" spacing={1} alignItems="center">
                            <IconButton
                              size="small"
                              onClick={(event) => {
                                event.stopPropagation()
                                toggleGroup(group.target.id)
                              }}
                              aria-label={`${isOpen ? 'Collapse' : 'Expand'} ${group.target.value}`}
                              aria-expanded={isOpen}
                            >
                              {isOpen ? <ExpandLessIcon /> : <ExpandMoreIcon />}
                            </IconButton>
                            <TargetHeader group={group} />
                          </Stack>
                        </TableCell>
                        <TableCell sx={{ whiteSpace: 'nowrap' }}>
                          <Chip
                            size="small"
                            variant="outlined"
                            label={`${group.credential_count} ${
                              group.credential_count === 1 ? 'entry' : 'entries'
                            }`}
                          />
                        </TableCell>
                        <TableCell sx={{ whiteSpace: 'nowrap' }}>
                          {formatDate(group.latest_created_at)}
                        </TableCell>
                      </TableRow>
                      {isOpen ? (
                        <TableRow>
                          <TableCell
                            colSpan={3}
                            sx={{ py: 0, px: 0, bgcolor: 'action.hover' }}
                          >
                            <Box sx={{ px: { xs: 1, sm: 2 }, py: 1 }}>
                              {isEntryLoading ? (
                                <Box
                                  role="status"
                                  aria-label={`Loading credentials for ${group.target.value}`}
                                >
                                  <Table size="small" aria-hidden="true">
                                    <TableBody>
                                      <SkeletonRows />
                                    </TableBody>
                                  </Table>
                                </Box>
                              ) : entry.error ? (
                                <Alert severity="error">{entry.error}</Alert>
                              ) : entry.items.length === 0 ? (
                                <Typography
                                  variant="body2"
                                  color="text.secondary"
                                  sx={{ py: 2, textAlign: 'center' }}
                                >
                                  No credentials match these filters.
                                </Typography>
                              ) : (
                                <Table
                                  size="small"
                                  aria-label={`Credentials for ${group.target.value}`}
                                >
                                  <TableHead
                                    sx={{ '& .MuiTableCell-head': { bgcolor: 'transparent' } }}
                                  >
                                    <TableRow>
                                      <TableCell>Identity</TableCell>
                                      <TableCell>Label</TableCell>
                                      <TableCell>Tokens</TableCell>
                                      <TableCell>Added</TableCell>
                                      <TableCell>Last opened</TableCell>
                                      <TableCell align="right">Actions</TableCell>
                                    </TableRow>
                                  </TableHead>
                                  <TableBody>
                                    {entry.items.map((credential) => (
                                      <TableRow key={credential.id} hover>
                                        <TableCell>
                                          <IdentityCell credential={credential} />
                                        </TableCell>
                                        <TableCell>
                                          <Typography
                                            variant="body2"
                                            color={
                                              credential.label ? 'text.primary' : 'text.secondary'
                                            }
                                          >
                                            {credential.label || '—'}
                                          </Typography>
                                        </TableCell>
                                        <TableCell sx={{ whiteSpace: 'nowrap' }}>
                                          {credential.token_count > 0
                                            ? credential.token_count
                                            : '—'}
                                        </TableCell>
                                        <TableCell sx={{ whiteSpace: 'nowrap' }}>
                                          {formatDate(credential.created_at)}
                                        </TableCell>
                                        <TableCell sx={{ whiteSpace: 'nowrap' }}>
                                          {formatDate(credential.last_accessed_at)}
                                        </TableCell>
                                        <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>
                                          <CredentialActions
                                            credential={credential}
                                            onShow={onShow}
                                            onEdit={onEdit}
                                            onDelete={onDelete}
                                          />
                                        </TableCell>
                                      </TableRow>
                                    ))}
                                  </TableBody>
                                </Table>
                              )}
                            </Box>
                          </TableCell>
                        </TableRow>
                      ) : null}
                    </Fragment>
                  )
                })
              )}
            </TableBody>
          </Table>
        </TableContainer>
      </Box>

      <TablePagination
        component="div"
        count={pagination.total || 0}
        page={Math.max(0, page - 1)}
        rowsPerPage={pageSize}
        rowsPerPageOptions={[10, 25, 50]}
        onPageChange={(_, nextPage) => onPageChange(nextPage + 1)}
        onRowsPerPageChange={(event) => onPageSizeChange(Number(event.target.value))}
        labelRowsPerPage="Groups per page"
        labelDisplayedRows={({ from, to, count }) => `${from}–${to} of ${count} groups`}
      />
    </Paper>
  )
}

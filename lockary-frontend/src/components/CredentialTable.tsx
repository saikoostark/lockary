import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline'
import EditOutlinedIcon from '@mui/icons-material/EditOutlined'
import KeyOutlinedIcon from '@mui/icons-material/KeyOutlined'
import VisibilityOutlinedIcon from '@mui/icons-material/VisibilityOutlined'
import {
  Avatar,
  Box,
  Chip,
  CircularProgress,
  IconButton,
  LinearProgress,
  Paper,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TablePagination,
  TableRow,
  Tooltip,
  Typography,
} from '@mui/material'

import type { Credential, Pagination } from '../types'
import { formatDate, maskField, monogram } from '../utils'

interface Props {
  credentials: Credential[]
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
}

function SiteCell({ credential }: { credential: Credential }) {
  const isPackage = credential.target.kind === 'package'
  return (
    <Stack direction="row" spacing={1.5} alignItems="center">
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
        {monogram(credential.target.value)}
      </Avatar>
      <Box sx={{ minWidth: 0 }}>
        <Stack direction="row" spacing={0.75} alignItems="center">
          <Typography variant="body2" fontWeight={700} noWrap>
            {credential.target.value}
          </Typography>
          <Chip
            size="small"
            label={isPackage ? 'pkg' : 'web'}
            variant="outlined"
            sx={{ height: 18, fontSize: 10 }}
          />
        </Stack>
        {credential.label ? (
          <Typography variant="caption" color="text.secondary">
            {credential.label}
          </Typography>
        ) : null}
      </Box>
    </Stack>
  )
}

export function IdentityCell({ credential }: { credential: Credential }) {
  const rows: [string, string][] = (
    [
      ['Email', maskField('email', credential.email)],
      ['User', maskField('username', credential.username)],
      ['Phone', maskField('phone', credential.phone)],
    ] as [string, string][]
  ).filter(([, value]) => Boolean(value))

  if (rows.length === 0) {
    return (
      <Typography variant="body2" color="text.secondary">
        —
      </Typography>
    )
  }

  return (
    <Stack spacing={0.25}>
      {rows.map(([label, value]) => (
        <Typography key={label} variant="body2" sx={{ whiteSpace: 'nowrap', fontSize: 13 }}>
          <Box component="span" sx={{ color: 'text.secondary', mr: 0.75 }}>
            {label}
          </Box>
          {value}
        </Typography>
      ))}
    </Stack>
  )
}

export function CredentialActions({
  credential,
  onShow,
  onEdit,
  onDelete,
}: {
  credential: Credential
  onShow: (credential: Credential) => void
  onEdit: (credential: Credential) => void
  onDelete: (credential: Credential) => void
}) {
  return (
    <>
      <Tooltip title="Show password">
        <IconButton
          size="small"
          onClick={() => onShow(credential)}
          aria-label="Show password"
        >
          <VisibilityOutlinedIcon fontSize="small" />
        </IconButton>
      </Tooltip>
      <Tooltip title="Edit">
        <IconButton
          size="small"
          onClick={() => onEdit(credential)}
          aria-label="Edit credential"
        >
          <EditOutlinedIcon fontSize="small" />
        </IconButton>
      </Tooltip>
      <Tooltip title="Delete">
        <IconButton
          size="small"
          color="error"
          onClick={() => onDelete(credential)}
          aria-label="Delete credential"
        >
          <DeleteOutlineIcon fontSize="small" />
        </IconButton>
      </Tooltip>
    </>
  )
}

export default function CredentialTable({
  credentials,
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
}: Props) {
  const firstLoad = loading && credentials.length === 0
  const refreshing = loading && credentials.length > 0

  return (
    <Paper variant="outlined" sx={{ borderRadius: 2, overflow: 'hidden', borderColor: 'divider' }}>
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
        <Table stickyHeader size="small" aria-label="Saved credentials" sx={{ minWidth: 800 }}>
          <TableHead>
            <TableRow>
              <TableCell>Site or app</TableCell>
              <TableCell>Identity</TableCell>
              <TableCell>Tokens</TableCell>
              <TableCell>Added</TableCell>
              <TableCell>Last opened</TableCell>
              <TableCell align="right">Actions</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {firstLoad ? (
              <TableRow>
                <TableCell colSpan={6} align="center" sx={{ py: 7 }}>
                  <CircularProgress size={26} />
                </TableCell>
              </TableRow>
            ) : credentials.length === 0 ? (
              <TableRow>
                <TableCell colSpan={6} align="center" sx={{ py: 7 }}>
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
                </TableCell>
              </TableRow>
            ) : (
              credentials.map((credential) => (
                <TableRow key={credential.id} hover>
                  <TableCell>
                    <SiteCell credential={credential} />
                  </TableCell>
                  <TableCell>
                    <IdentityCell credential={credential} />
                  </TableCell>
                  <TableCell sx={{ whiteSpace: 'nowrap' }}>
                    {credential.token_count > 0 ? credential.token_count : '—'}
                  </TableCell>
                  <TableCell sx={{ whiteSpace: 'nowrap' }}>{formatDate(credential.created_at)}</TableCell>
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
              ))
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
      />
    </Paper>
  )
}

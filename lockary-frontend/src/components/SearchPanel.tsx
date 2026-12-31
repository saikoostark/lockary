import AddIcon from '@mui/icons-material/Add'
import CloseIcon from '@mui/icons-material/Close'
import RestartAltIcon from '@mui/icons-material/RestartAlt'
import SearchIcon from '@mui/icons-material/Search'
import {
  Box,
  Button,
  IconButton,
  MenuItem,
  Paper,
  Stack,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material'
import { Fragment } from 'react'
import type {
  Connector,
  FilterCondition,
  FilterField,
  FilterGroup,
  FilterNode,
} from '../types'
import { FIELD_LABELS, FIELD_PLACEHOLDERS, newCondition, newGroup } from '../utils'

const FIELDS: FilterField[] = ['target', 'kind', 'email', 'username', 'phone', 'tokens']

const ORDERING_OPTIONS = [
  { value: '-created_at', label: 'Newest first' },
  { value: 'created_at', label: 'Oldest first' },
  { value: '-last_accessed_at', label: 'Last opened' },
  { value: '-token_count', label: 'Most tokens' },
  { value: 'target', label: 'Site A–Z' },
]

interface Props {
  group: FilterGroup
  ordering: string
  onChange: (group: FilterGroup) => void
  onOrderingChange: (ordering: string) => void
  onSearch: () => void
  onReset: () => void
  loading: boolean
}

function numberConditions(group: FilterGroup, numbers: Map<string, number>) {
  group.children.forEach((child) => {
    if (child.type === 'condition') {
      numbers.set(child.id, numbers.size + 1)
    } else {
      numberConditions(child, numbers)
    }
  })
}

function ConnectorPill({
  connector,
  onToggle,
}: {
  connector: Connector
  onToggle: () => void
}) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-label={`Change to ${connector === 'and' ? 'OR' : 'AND'}`}
      className="flex items-center gap-2 rounded-md px-4 py-1 text-xs font-semibold uppercase tracking-widest transition-colors"
      style={{
        border: '1px dashed currentColor',
        background: 'transparent',
        color: 'inherit',
        cursor: 'pointer',
        opacity: 0.7,
      }}
    >
      <span aria-hidden="true">↕</span>
      {connector === 'and' ? 'AND' : 'OR'}
    </button>
  )
}

function ConditionRow({
  condition,
  position,
  onChange,
  onRemove,
}: {
  condition: FilterCondition
  position: number
  onChange: (next: FilterCondition) => void
  onRemove: () => void
}) {
  return (
    <Box
      sx={{
        display: 'grid',
        gap: 1,
        gridTemplateColumns: { xs: '1fr', sm: '190px 1fr 40px' },
        alignItems: 'center',
        p: 1.5,
        borderRadius: 1.5,
        border: '1px solid',
        borderColor: 'divider',
        bgcolor: 'background.default',
      }}
    >
      <TextField
        select
        size="small"
        label="Field"
        value={condition.field}
        onChange={(event) =>
          onChange({
            ...condition,
            field: event.target.value as FilterField,
            value:
              event.target.value === 'kind'
                ? 'domain'
                : event.target.value === 'tokens'
                  ? 'any'
                  : '',
          })
        }
      >
        {FIELDS.map((field) => (
          <MenuItem key={field} value={field}>
            {FIELD_LABELS[field]}
          </MenuItem>
        ))}
      </TextField>

      {condition.field === 'kind' ? (
        <TextField
          select
          size="small"
          label="Match kind"
          value={condition.value || 'domain'}
          onChange={(event) => onChange({ ...condition, value: event.target.value })}
        >
          <MenuItem value="domain">Domain</MenuItem>
          <MenuItem value="package">Package</MenuItem>
        </TextField>
      ) : condition.field === 'tokens' ? (
        <TextField
          select
          size="small"
          label="Tokens"
          value={condition.value || 'any'}
          onChange={(event) => onChange({ ...condition, value: event.target.value })}
        >
          <MenuItem value="any">All</MenuItem>
          <MenuItem value="has">Has tokens</MenuItem>
          <MenuItem value="none">No tokens</MenuItem>
        </TextField>
      ) : (
        <TextField
          size="small"
          label="Value"
          value={condition.value}
          onChange={(event) => onChange({ ...condition, value: event.target.value })}
          placeholder={FIELD_PLACEHOLDERS[condition.field]}
          inputProps={{ 'aria-label': `Filter value ${position}` }}
        />
      )}

      <Tooltip title="Remove this condition">
        <span>
          <IconButton
            size="small"
            onClick={onRemove}
            aria-label={`Remove filter ${position}`}
          >
            <CloseIcon fontSize="small" />
          </IconButton>
        </span>
      </Tooltip>
    </Box>
  )
}

function GroupEditor({
  group,
  depth,
  numbers,
  onChange,
  onRemove,
}: {
  group: FilterGroup
  depth: number
  numbers: Map<string, number>
  onChange: (next: FilterGroup) => void
  onRemove?: () => void
}) {
  const replaceChild = (id: string, next: FilterNode | null) => {
    onChange({
      ...group,
      children: next
        ? group.children.map((child) => (child.id === id ? next : child))
        : group.children.filter((child) => child.id !== id),
    })
  }

  return (
    <Box
      data-testid={depth === 0 ? 'filter-group' : 'filter-group-nested'}
      sx={{
        p: depth === 0 ? 0 : 1.5,
        borderRadius: 1.5,
        border: depth === 0 ? 'none' : '1px solid',
        borderColor: 'divider',
        bgcolor: depth === 0 ? 'transparent' : 'background.default',
      }}
    >
      {depth > 0 ? (
        <Stack
          direction="row"
          alignItems="center"
          justifyContent="space-between"
          sx={{ mb: 1 }}
        >
          <Typography
            variant="caption"
            color="text.secondary"
            sx={{ letterSpacing: '0.08em', textTransform: 'uppercase' }}
          >
            Group
          </Typography>
          <IconButton size="small" onClick={onRemove} aria-label="Remove group">
            <CloseIcon fontSize="small" />
          </IconButton>
        </Stack>
      ) : null}

      {group.children.length === 0 ? (
        <Typography variant="body2" color="text.secondary" sx={{ py: 1 }}>
          No condition. All saved entries are listed.
        </Typography>
      ) : null}

      {group.children.map((child, index) => (
        <Fragment key={child.id}>
          {index > 0 ? (
            <Box sx={{ display: 'flex', justifyContent: 'center', my: 1 }}>
              <ConnectorPill
                connector={group.connector}
                onToggle={() =>
                  onChange({
                    ...group,
                    connector: group.connector === 'and' ? 'or' : 'and',
                  })
                }
              />
            </Box>
          ) : null}

          {child.type === 'condition' ? (
            <ConditionRow
              condition={child}
              position={numbers.get(child.id) ?? 1}
              onChange={(next) => replaceChild(child.id, next)}
              onRemove={() => replaceChild(child.id, null)}
            />
          ) : (
            <GroupEditor
              group={child}
              depth={depth + 1}
              numbers={numbers}
              onChange={(next) => replaceChild(child.id, next)}
              onRemove={() => replaceChild(child.id, null)}
            />
          )}
        </Fragment>
      ))}

      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1} sx={{ mt: 1.5 }}>
        <Button
          type="button"
          size="small"
          startIcon={<AddIcon />}
          onClick={() =>
            onChange({ ...group, children: [...group.children, newCondition()] })
          }
          sx={{ border: '1px dashed', borderColor: 'divider', flexGrow: 1 }}
        >
          Add condition
        </Button>
        <Button
          type="button"
          size="small"
          startIcon={<AddIcon />}
          onClick={() => onChange({ ...group, children: [...group.children, newGroup()] })}
          sx={{ border: '1px dashed', borderColor: 'divider', flexGrow: 1 }}
        >
          Add group
        </Button>
      </Stack>
    </Box>
  )
}

export default function SearchPanel({
  group,
  ordering,
  onChange,
  onOrderingChange,
  onSearch,
  onReset,
  loading,
}: Props) {
  const numbers = new Map<string, number>()
  numberConditions(group, numbers)

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault()
    onSearch()
  }

  return (
    <Paper
      component="form"
      onSubmit={handleSubmit}
      variant="outlined"
      sx={{ p: { xs: 2, sm: 2.5 }, borderRadius: 2, borderColor: 'divider' }}
    >
      <Stack
        direction={{ xs: 'column', sm: 'row' }}
        alignItems={{ xs: 'flex-start', sm: 'center' }}
        justifyContent="space-between"
        spacing={1}
        sx={{ mb: 2 }}
      >
        <Box>
          <Typography variant="subtitle2" color="primary">
            Filters
          </Typography>
          <Typography variant="body2" color="text.secondary">
            Stack conditions and groups. Each group joins its items with AND or OR.
          </Typography>
        </Box>
        <TextField
          select
          size="small"
          label="Sort by"
          value={ordering}
          onChange={(event) => onOrderingChange(event.target.value)}
          sx={{ minWidth: 168 }}
        >
          {ORDERING_OPTIONS.map((option) => (
            <MenuItem key={option.value} value={option.value}>
              {option.label}
            </MenuItem>
          ))}
        </TextField>
      </Stack>

      <div className="block-stack" data-testid="filter-blocks">
        <GroupEditor group={group} depth={0} numbers={numbers} onChange={onChange} />
      </div>

      <Stack direction="row" spacing={1} sx={{ mt: 2 }}>
        <Button type="submit" variant="contained" startIcon={<SearchIcon />} disabled={loading}>
          Search
        </Button>
        <Button
          variant="outlined"
          startIcon={<RestartAltIcon />}
          onClick={onReset}
          disabled={loading}
        >
          Clear
        </Button>
      </Stack>
    </Paper>
  )
}

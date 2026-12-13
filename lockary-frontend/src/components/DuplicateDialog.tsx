import LockOutlinedIcon from '@mui/icons-material/LockOutlined'
import {
  Alert,
  Avatar,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  List,
  ListItem,
  ListItemAvatar,
  ListItemButton,
  ListItemText,
  Stack,
} from '@mui/material'

import type { Credential } from '../types'
import { formatDate, identityText } from '../utils'

interface Props {
  open: boolean
  matches: Credential[] | null
  saving: boolean
  onClose: () => void
  onOpenExisting: (match: Credential) => void
  onSaveAnyway: () => void
}

export default function DuplicateDialog({
  open,
  matches,
  saving,
  onClose,
  onOpenExisting,
  onSaveAnyway,
}: Props) {
  return (
    <Dialog open={open} onClose={saving ? undefined : onClose} fullWidth maxWidth="sm">
      <DialogTitle>You may already have this entry</DialogTitle>
      <DialogContent dividers>
        <Alert severity="info" sx={{ mb: 2 }}>
          This site has an entry with the same email, username or phone. Open it instead of
          saving a copy?
        </Alert>
        <List disablePadding>
          {(matches || []).map((match) => (
            <ListItem key={match.id} disablePadding>
              <ListItemButton onClick={() => onOpenExisting(match)}>
                <ListItemAvatar>
                  <Avatar sx={{ bgcolor: 'primary.main', color: 'primary.contrastText' }}>
                    <LockOutlinedIcon fontSize="small" />
                  </Avatar>
                </ListItemAvatar>
                <ListItemText
                  primary={match.target.value}
                  secondary={
                    <Stack component="span" spacing={0.25}>
                      <span>{identityText(match)}</span>
                      <span>Added {formatDate(match.created_at)}</span>
                    </Stack>
                  }
                />
              </ListItemButton>
            </ListItem>
          ))}
        </List>
      </DialogContent>
      <DialogActions sx={{ px: 3, py: 2 }}>
        <Button onClick={onClose} disabled={saving}>
          Cancel
        </Button>
        <Button variant="contained" onClick={onSaveAnyway} disabled={saving}>
          {saving ? 'Saving…' : 'Save as a new entry'}
        </Button>
      </DialogActions>
    </Dialog>
  )
}

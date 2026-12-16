import React from 'react'
import Button from '@mui/material/Button'
import Dialog from '@mui/material/Dialog'
import DialogActions from '@mui/material/DialogActions'
import DialogContent from '@mui/material/DialogContent'
import DialogContentText from '@mui/material/DialogContentText'
import DialogTitle from '@mui/material/DialogTitle'
import Checkbox from '@mui/material/Checkbox'
import FormControlLabel from '@mui/material/FormControlLabel'
import TextField from '@mui/material/TextField'

interface Props {
  open: boolean
  count: number
  onClose: () => void
  onSave: (comment: string, isPrivate: boolean) => Promise<void>
}

/** Writes your comment to every selected frame (setComment takes a list of koaids). */
export function BulkCommentDialog({ open, count, onClose, onSave }: Props) {
  const [comment, setComment] = React.useState('')
  const [isPrivate, setIsPrivate] = React.useState(false)
  const [saving, setSaving] = React.useState(false)

  React.useEffect(() => {
    if (open) {
      setComment('')
      setIsPrivate(false)
    }
  }, [open])

  const handleSave = async () => {
    setSaving(true)
    try {
      await onSave(comment.trim(), isPrivate)
      onClose()
    } catch {
      // onSave reports the error; leave the dialog open so the comment isn't lost
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="sm">
      <DialogTitle>Comment on {count} frame{count === 1 ? '' : 's'}</DialogTitle>
      <DialogContent>
        <DialogContentText sx={{ mb: 2 }}>
          This replaces your comment on the selected frames (an empty comment removes it).
          Other observers' comments are not changed.
        </DialogContentText>
        <TextField
          autoFocus
          fullWidth
          multiline
          minRows={2}
          label="Comment"
          value={comment}
          onChange={(e) => setComment(e.target.value)}
        />
        <FormControlLabel
          sx={{ mt: 1 }}
          control={<Checkbox checked={isPrivate} onChange={(e) => setIsPrivate(e.target.checked)} />}
          label="Private: only you (and admins) can see it"
        />
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="contained" onClick={handleSave} disabled={saving}>Save</Button>
      </DialogActions>
    </Dialog>
  )
}

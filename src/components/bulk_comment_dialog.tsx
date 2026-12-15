import React from 'react'
import Button from '@mui/material/Button'
import Dialog from '@mui/material/Dialog'
import DialogActions from '@mui/material/DialogActions'
import DialogContent from '@mui/material/DialogContent'
import DialogContentText from '@mui/material/DialogContentText'
import DialogTitle from '@mui/material/DialogTitle'
import TextField from '@mui/material/TextField'

interface Props {
  open: boolean
  count: number
  onClose: () => void
  onSave: (comment: string) => Promise<void>
}

/** Writes one comment to every selected frame (setComment takes a list of koaids). */
export function BulkCommentDialog({ open, count, onClose, onSave }: Props) {
  const [comment, setComment] = React.useState('')
  const [saving, setSaving] = React.useState(false)

  React.useEffect(() => {
    if (open) setComment('')
  }, [open])

  const handleSave = async () => {
    setSaving(true)
    try {
      await onSave(comment.trim())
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
          This replaces any comment the selected frames already have.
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
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="contained" onClick={handleSave} disabled={saving}>Save</Button>
      </DialogActions>
    </Dialog>
  )
}

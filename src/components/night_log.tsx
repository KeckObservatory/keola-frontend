import React from 'react'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Checkbox from '@mui/material/Checkbox'
import Chip from '@mui/material/Chip'
import Dialog from '@mui/material/Dialog'
import DialogActions from '@mui/material/DialogActions'
import DialogContent from '@mui/material/DialogContent'
import DialogContentText from '@mui/material/DialogContentText'
import DialogTitle from '@mui/material/DialogTitle'
import Divider from '@mui/material/Divider'
import FormControlLabel from '@mui/material/FormControlLabel'
import IconButton from '@mui/material/IconButton'
import Paper from '@mui/material/Paper'
import Stack from '@mui/material/Stack'
import TextField from '@mui/material/TextField'
import Tooltip from '@mui/material/Tooltip'
import Typography from '@mui/material/Typography'
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline'
import EditOutlinedIcon from '@mui/icons-material/EditOutlined'
import dayjs from '../dayjs_setup.ts'
import { config } from '../config.ts'
import { NightComment } from '../api/types.ts'
import { NightComments } from '../hooks/use_night_comments.ts'
import { PrivateMark } from './comment_cell.tsx'

const PRIVATE_LABEL = 'Private: only you (and admins) can see it'

const PrivateCheckbox = ({ checked, onChange }: { checked: boolean, onChange: (checked: boolean) => void }) => (
  <FormControlLabel
    sx={{ flexShrink: 0, mr: 0 }}
    control={<Checkbox size="small" checked={checked} onChange={(e) => onChange(e.target.checked)} />}
    label={<Typography variant="body2">Private</Typography>}
    title={PRIVATE_LABEL}
  />
)

const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e))

// Observers think in HST; frame headers are in UT. Show both. An entry written outside the
// night itself (the HST evening before the UT date, through that morning) also gets its date.
export const format_time = (iso: string, utdate: string) => {
  const t = dayjs.utc(iso)
  const hst = t.tz(config.timezone)
  const nightStart = dayjs.utc(utdate, config.utdate_format).subtract(1, 'day').format('YYYY-MM-DD')
  const nightEnd = dayjs.utc(utdate, config.utdate_format).format('YYYY-MM-DD')
  const inNight = hst.format('YYYY-MM-DD') === nightStart || (hst.format('YYYY-MM-DD') === nightEnd && hst.hour() < 12)
  return `${inNight ? '' : hst.format('MMM D ')}${hst.format('HH:mm')} HST · ${t.format('HH:mm')} UT`
}

const submit_keys = (e: React.KeyboardEvent, submit: () => void, cancel?: () => void) => {
  if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
    e.preventDefault()
    submit()
  } else if (e.key === 'Escape' && cancel) {
    cancel()
  }
}

interface EntryProps {
  entry: NightComment
  utdate: string
  mine: boolean
  onUpdate: (id: number, comment: string, isPrivate: boolean) => Promise<void>
  onDelete: (entry: NightComment) => void
  onError: (message: string) => void
}

function NightLogEntry({ entry, utdate, mine, onUpdate, onDelete, onError }: EntryProps) {
  const [editing, setEditing] = React.useState(false)
  const [draft, setDraft] = React.useState(entry.comment)
  const [draftPrivate, setDraftPrivate] = React.useState(!!entry.private)
  const [saving, setSaving] = React.useState(false)
  const edited = entry.last_mod && entry.last_mod !== entry.created

  const startEdit = () => { setDraft(entry.comment); setDraftPrivate(!!entry.private); setEditing(true) }
  const save = async () => {
    const comment = draft.trim()
    if (!comment || (comment === entry.comment && draftPrivate === !!entry.private)) { setEditing(false); return }
    setSaving(true)
    try {
      await onUpdate(entry.id, comment, draftPrivate)
      setEditing(false)
    } catch (e) {
      onError(`Night comment was not saved: ${errorText(e)}`)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Box sx={{ py: 1, px: 0.5, '&:hover .keola-entry-actions': { opacity: 1 } }}>
      <Stack direction="row" spacing={1} alignItems="center">
        <Typography variant="body2" sx={{ fontWeight: 600 }}>
          {entry.private && <PrivateMark title={mine ? PRIVATE_LABEL : 'Private: only its author (and admins) can see it'} />}
          {entry.author}
        </Typography>
        <Typography variant="caption" color="text.secondary">
          {format_time(entry.created, utdate)}
        </Typography>
        {edited && (
          <Tooltip title={`Edited ${format_time(entry.last_mod, utdate)}`}>
            <Typography variant="caption" color="text.secondary">(edited)</Typography>
          </Tooltip>
        )}
        <Box sx={{ flexGrow: 1 }} />
        {mine && !editing && (
          <Stack direction="row" className="keola-entry-actions" sx={{ opacity: 0.4, transition: 'opacity 0.15s' }}>
            <Tooltip title="Edit">
              <IconButton size="small" onClick={startEdit} aria-label="edit night comment">
                <EditOutlinedIcon fontSize="small" />
              </IconButton>
            </Tooltip>
            <Tooltip title="Delete">
              <IconButton size="small" onClick={() => onDelete(entry)} aria-label="delete night comment">
                <DeleteOutlineIcon fontSize="small" />
              </IconButton>
            </Tooltip>
          </Stack>
        )}
      </Stack>
      {editing ? (
        <Stack spacing={1} sx={{ mt: 0.5 }}>
          <TextField
            autoFocus
            multiline
            fullWidth
            size="small"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => submit_keys(e, save, () => setEditing(false))}
          />
          <Stack direction="row" spacing={1} justifyContent="flex-end" alignItems="center">
            <PrivateCheckbox checked={draftPrivate} onChange={setDraftPrivate} />
            <Box sx={{ flexGrow: 1 }} />
            <Button size="small" onClick={() => setEditing(false)}>Cancel</Button>
            <Button size="small" variant="contained" onClick={save} disabled={saving || !draft.trim()}>Save</Button>
          </Stack>
        </Stack>
      ) : (
        <Typography variant="body2" sx={{ whiteSpace: 'pre-wrap', mt: 0.25 }}>{entry.comment}</Typography>
      )}
    </Box>
  )
}

interface Props {
  log: NightComments
  utdate: string // UT date YYYYMMDD
  /** The logged-in observer; entries by anyone else are read-only. */
  obsid?: number
  /** a past night: the log is shown but nothing can be added, edited or deleted */
  readOnly: boolean
  onError: (message: string) => void
}

/** The running log of comments on the whole program-night. */
export function NightLog({ log, utdate, obsid, readOnly, onError }: Props) {
  const [draft, setDraft] = React.useState('')
  const [draftPrivate, setDraftPrivate] = React.useState(false)
  const [adding, setAdding] = React.useState(false)
  const [toDelete, setToDelete] = React.useState<NightComment>()
  const listRef = React.useRef<HTMLDivElement>(null)

  // Leaving tonight drops an unsent draft and closes the delete dialog.
  React.useEffect(() => {
    if (readOnly) {
      setDraft('')
      setToDelete(undefined)
    }
  }, [readOnly])

  // Keep the newest entry in view
  React.useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight })
  }, [log.entries.length])

  const add = async () => {
    const comment = draft.trim()
    if (!comment) return
    setAdding(true)
    try {
      await log.add(comment, draftPrivate)
      setDraft('')
      setDraftPrivate(false)
    } catch (e) {
      onError(`Night comment was not saved: ${errorText(e)}`)
    } finally {
      setAdding(false)
    }
  }

  const confirmDelete = async () => {
    if (!toDelete) return
    try {
      await log.remove(toDelete.id)
    } catch (e) {
      onError(`Night comment was not deleted: ${errorText(e)}`)
    }
    setToDelete(undefined)
  }

  return (
    <Paper variant="outlined" sx={{ p: 1.5 }}>
      <Stack direction="row" spacing={1.5} alignItems="baseline" sx={{ px: 0.5 }}>
        <Typography variant="h6" component="h2">Night log</Typography>
        <Chip size="small" label={`${log.entries.length} ${log.entries.length === 1 ? 'entry' : 'entries'}`} />
        <Typography variant="body2" color="text.secondary">Notes on the whole night: weather, dome, problems, plan changes.</Typography>
      </Stack>

      {log.error && <Alert severity="error" sx={{ mt: 1 }}>Could not load the night log: {log.error}</Alert>}

      <Box ref={listRef} sx={{ maxHeight: 320, overflowY: 'auto', mt: 1 }}>
        {log.entries.length === 0 && !log.loading && !log.error && (
          <Typography variant="body2" color="text.secondary" sx={{ px: 0.5, py: 1 }}>
            {readOnly ? 'Nothing was logged for this night.' : 'Nothing logged for this night yet.'}
          </Typography>
        )}
        {log.entries.map((entry, i) => (
          <React.Fragment key={entry.id}>
            {i > 0 && <Divider />}
            <NightLogEntry
              entry={entry}
              utdate={utdate}
              mine={!readOnly && obsid !== undefined && entry.obsid === obsid}
              onUpdate={log.update}
              onDelete={setToDelete}
              onError={onError}
            />
          </React.Fragment>
        ))}
      </Box>

      {readOnly ? (
        <Typography variant="caption" color="text.secondary" sx={{ display: 'block', px: 0.5, mt: 1 }}>
          Only tonight's log can be added to.
        </Typography>
      ) : (
        <Stack direction="row" spacing={1} alignItems="flex-start" sx={{ mt: 1 }}>
          <TextField
            multiline
            fullWidth
            size="small"
            minRows={1}
            maxRows={6}
            placeholder="Add to the night log…  (Ctrl+Enter to add)"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => submit_keys(e, add)}
            inputProps={{ 'aria-label': 'new night comment' }}
          />
          <PrivateCheckbox checked={draftPrivate} onChange={setDraftPrivate} />
          <Button variant="contained" onClick={add} disabled={adding || !draft.trim()} sx={{ flexShrink: 0, height: 40 }}>
            Add
          </Button>
        </Stack>
      )}

      <Dialog open={!!toDelete} onClose={() => setToDelete(undefined)}>
        <DialogTitle>Delete this night comment?</DialogTitle>
        <DialogContent>
          <DialogContentText sx={{ whiteSpace: 'pre-wrap' }}>{toDelete?.comment}</DialogContentText>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setToDelete(undefined)}>Cancel</Button>
          <Button color="error" variant="contained" onClick={confirmDelete}>Delete</Button>
        </DialogActions>
      </Dialog>
    </Paper>
  )
}

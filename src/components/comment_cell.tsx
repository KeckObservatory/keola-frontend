import React from 'react'
import Box from '@mui/material/Box'
import IconButton from '@mui/material/IconButton'
import InputBase from '@mui/material/InputBase'
import CircularProgress from '@mui/material/CircularProgress'
import Tooltip from '@mui/material/Tooltip'
import Typography from '@mui/material/Typography'
import CheckIcon from '@mui/icons-material/Check'
import ErrorOutlineIcon from '@mui/icons-material/ErrorOutline'
import LockIcon from '@mui/icons-material/Lock'
import LockOpenIcon from '@mui/icons-material/LockOpen'

type SaveState = 'idle' | 'saving' | 'saved' | 'error'

const PRIVATE_TIP = 'Private: only you (and admins) can see it'
const PUBLIC_TIP = 'Public: everyone on the program can see it'

/** A lock shown next to a private comment. */
export const PrivateMark = ({ title = 'Private: only its author (and admins) can see it' }: { title?: string }) => (
  <Tooltip title={title}>
    <LockIcon sx={{ fontSize: '1em', verticalAlign: '-0.1em', color: 'text.secondary', mr: 0.5 }} aria-label="private" />
  </Tooltip>
)

/** Your comment on a frame on a past night: shown, not editable. */
export const ReadOnlyComment = ({ value, isPrivate }: { value: string, isPrivate?: boolean }) => (
  <Typography variant="inherit" noWrap sx={{ px: 1, color: value ? 'text.primary' : 'text.disabled' }}>
    {value && isPrivate && <PrivateMark title={PRIVATE_TIP} />}
    {value || '—'}
  </Typography>
)

interface Props {
  koaid: string
  /** your saved comment on the frame ('' for none) */
  value: string
  /** whether your saved comment is private */
  isPrivate: boolean
  /** Sends the comment event. Rejects if the save failed. */
  onCommit: (koaid: string, comment: string, isPrivate: boolean) => Promise<void>
}

/**
 * Always-visible input for your comment on one frame. The comment is saved when the field
 * loses focus or on Enter, and only if the text (or its privacy) changed. Escape puts back
 * the saved text. The lock button makes it private: only you and admins see it.
 */
export const CommentCell = React.memo(function CommentCell({ koaid, value, isPrivate, onCommit }: Props) {
  const [draft, setDraft] = React.useState(value)
  const [draftPrivate, setDraftPrivate] = React.useState(isPrivate)
  const [saveState, setSaveState] = React.useState<SaveState>('idle')
  const [errorMsg, setErrorMsg] = React.useState('')
  const focused = React.useRef(false)
  const inputRef = React.useRef<HTMLInputElement>(null)

  // Take a newer saved value (a bulk comment, a reload) unless the observer is typing.
  React.useEffect(() => {
    if (!focused.current) {
      setDraft(value)
      setDraftPrivate(isPrivate)
    }
  }, [value, isPrivate])

  React.useEffect(() => {
    if (saveState !== 'saved') return
    const timer = setTimeout(() => setSaveState('idle'), 1500)
    return () => clearTimeout(timer)
  }, [saveState])

  const commit = async (nextPrivate = draftPrivate) => {
    const comment = draft.trim()
    // an empty comment has no privacy to save
    if (comment === value && (!comment || nextPrivate === isPrivate)) {
      setDraft(value)
      return
    }
    setSaveState('saving')
    try {
      await onCommit(koaid, comment, comment ? nextPrivate : false)
      setSaveState('saved')
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : String(e))
      setSaveState('error')
    }
  }

  const handleKeyDown = (e: React.KeyboardEvent) => {
    // Keep the grid from treating typing as cell navigation or row selection.
    e.stopPropagation()
    if (e.key === 'Enter') {
      inputRef.current?.blur()
    } else if (e.key === 'Escape') {
      setDraft(value)
      setDraftPrivate(isPrivate)
      setSaveState('idle')
      // blur after the reset is rendered, so commit sees no change
      setTimeout(() => inputRef.current?.blur())
    }
  }

  const adornment = {
    idle: null,
    saving: <CircularProgress size={14} />,
    saved: <CheckIcon fontSize="small" color="success" />,
    error: (
      <Tooltip title={`Comment not saved: ${errorMsg}`}>
        <ErrorOutlineIcon fontSize="small" color="error" />
      </Tooltip>
    ),
  }[saveState]

  // While typing, the new privacy is saved with the text; otherwise a click saves it now.
  const togglePrivate = () => {
    const next = !draftPrivate
    setDraftPrivate(next)
    if (!focused.current && draft.trim()) commit(next)
  }

  const lock = (
    <Tooltip title={draftPrivate ? `${PRIVATE_TIP}. Click to make it public.` : `${PUBLIC_TIP}. Click to make it private.`}>
      <IconButton
        size="small"
        onMouseDown={(e) => e.preventDefault()} // keep the focus (and the draft) in the field
        onKeyDown={(e) => e.stopPropagation()} // Space and Enter press the button, not select the row
        onClick={togglePrivate}
        aria-label={draftPrivate ? `make comment for ${koaid} public` : `make comment for ${koaid} private`}
        aria-pressed={draftPrivate}
        sx={{ p: 0.25, mr: 0.25, color: draftPrivate ? 'primary.main' : 'text.disabled' }}
      >
        {draftPrivate ? <LockIcon sx={{ fontSize: 16 }} /> : <LockOpenIcon sx={{ fontSize: 16 }} />}
      </IconButton>
    </Tooltip>
  )

  return (
    <Box sx={{ width: '100%' }}>
      <InputBase
        inputRef={inputRef}
        fullWidth
        value={draft}
        placeholder="Add comment…"
        onChange={(e) => {
          setDraft(e.target.value)
          if (saveState === 'error') setSaveState('idle')
        }}
        onFocus={() => { focused.current = true }}
        onBlur={() => { focused.current = false; commit() }}
        startAdornment={lock}
        onKeyDown={handleKeyDown}
        endAdornment={adornment}
        inputProps={{ 'aria-label': `comment for ${koaid}` }}
        sx={{
          fontSize: 'inherit',
          pl: 0.25,
          pr: 1,
          borderRadius: 1,
          border: 1,
          borderColor: saveState === 'error' ? 'error.main' : 'divider',
          '&.Mui-focused': { borderColor: 'primary.main' },
        }}
      />
    </Box>
  )
})

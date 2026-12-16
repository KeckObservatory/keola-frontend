import React from 'react'
import InputBase from '@mui/material/InputBase'
import CircularProgress from '@mui/material/CircularProgress'
import Tooltip from '@mui/material/Tooltip'
import Typography from '@mui/material/Typography'
import CheckIcon from '@mui/icons-material/Check'
import ErrorOutlineIcon from '@mui/icons-material/ErrorOutline'

type SaveState = 'idle' | 'saving' | 'saved' | 'error'

/** A frame's comment on a past night: shown, not editable. */
export const ReadOnlyComment = ({ value, author }: { value: string, author?: string }) => (
  <Tooltip title={author ? `Comment by ${author}` : ''} placement="left" enterDelay={500}>
    <Typography variant="inherit" noWrap sx={{ px: 1, color: value ? 'text.primary' : 'text.disabled' }}>
      {value || '—'}
    </Typography>
  </Tooltip>
)

interface Props {
  koaid: string
  value: string
  /** who last saved the comment ("you", "observer 1234"), shown on hover */
  author?: string
  /** Sends the comment event. Rejects if the save failed. */
  onCommit: (koaid: string, comment: string) => Promise<void>
}

/**
 * Always-visible comment input for one frame. The comment is saved when the field
 * loses focus or on Enter, and only if the text changed. Escape puts back the saved text.
 */
export const CommentCell = React.memo(function CommentCell({ koaid, value, author, onCommit }: Props) {
  const [draft, setDraft] = React.useState(value)
  const [saveState, setSaveState] = React.useState<SaveState>('idle')
  const [errorMsg, setErrorMsg] = React.useState('')
  const focused = React.useRef(false)
  const inputRef = React.useRef<HTMLInputElement>(null)

  // Take a newer saved value (a bulk comment, a reload) unless the observer is typing.
  React.useEffect(() => {
    if (!focused.current) setDraft(value)
  }, [value])

  React.useEffect(() => {
    if (saveState !== 'saved') return
    const timer = setTimeout(() => setSaveState('idle'), 1500)
    return () => clearTimeout(timer)
  }, [saveState])

  const commit = async () => {
    const comment = draft.trim()
    if (comment === value) {
      setDraft(value)
      return
    }
    setSaveState('saving')
    try {
      await onCommit(koaid, comment)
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

  return (
    <Tooltip
      title={author ? `Comment by ${author}` : ''}
      placement="left"
      enterDelay={500}
      disableFocusListener // not while typing
    >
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
        onKeyDown={handleKeyDown}
        endAdornment={adornment}
        inputProps={{ 'aria-label': `comment for ${koaid}` }}
        sx={{
          fontSize: 'inherit',
          px: 1,
          borderRadius: 1,
          border: 1,
          borderColor: saveState === 'error' ? 'error.main' : 'divider',
          '&.Mui-focused': { borderColor: 'primary.main' },
        }}
      />
    </Tooltip>
  )
})

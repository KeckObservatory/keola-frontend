import AppBar from '@mui/material/AppBar'
import Chip from '@mui/material/Chip'
import Switch from '@mui/material/Switch'
import Toolbar from '@mui/material/Toolbar'
import Tooltip from '@mui/material/Tooltip'
import Typography from '@mui/material/Typography'
import DarkModeIcon from '@mui/icons-material/DarkMode'
import LightModeIcon from '@mui/icons-material/LightMode'
import { config } from '../config.ts'

interface Props {
  username: string
  darkState: boolean
  onThemeChange: () => void
}

// Silver in both themes. Bands of light and dark grey read as polished metal, a faint
// diagonal glint adds the sheen, and the inset highlight and shadow give the bar's edges depth.
const brushedSilver = {
  color: '#1c1f24',
  backgroundColor: '#c0c4c8',
  backgroundImage: [
    'linear-gradient(115deg, rgba(255,255,255,0) 30%, rgba(255,255,255,0.55) 45%, rgba(255,255,255,0) 60%)',
    'linear-gradient(180deg, #f4f5f6 0%, #d5d8dc 22%, #b4b9bf 50%, #a3a9b0 51%, #c3c7cc 78%, #e2e4e7 100%)',
  ].join(', '),
  boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.9), inset 0 -1px 0 rgba(0,0,0,0.25), 0 2px 6px rgba(0,0,0,0.35)',
  borderBottom: '1px solid #8a9097',
}

export function TopBar({ username, darkState, onThemeChange }: Props) {
  return (
    <AppBar position="sticky" sx={brushedSilver}>
      <Toolbar sx={{ gap: 2 }}>
        <Typography component="h1" variant="h6" noWrap sx={{ fontWeight: 700, textShadow: '0 1px 0 rgba(255,255,255,0.7)' }}>
          KeOLA
        </Typography>
        <Typography variant="body2" noWrap sx={{ opacity: 0.8, flexGrow: 1 }}>
          Keck Observing Log Archive
        </Typography>
        {config.use_mock && (
          <Tooltip title="Frames are generated in the browser and comments are kept in localStorage. Set VITE_USE_MOCK=false to use the backend.">
            <Chip label="MOCK DATA" size="small" sx={{ bgcolor: 'secondary.main', color: '#000', fontWeight: 700, letterSpacing: 1 }} />
          </Tooltip>
        )}
        {username && <Typography variant="body1" noWrap>{username}</Typography>}
        <Tooltip title={darkState ? 'Switch to light mode' : 'Switch to dark mode'}>
          <Switch
            checked={darkState}
            onChange={onThemeChange}
            icon={<LightModeIcon sx={{ color: '#ffb300' }} />}
            checkedIcon={<DarkModeIcon sx={{ color: '#90caf9' }} />}
          />
        </Tooltip>
      </Toolbar>
    </AppBar>
  )
}

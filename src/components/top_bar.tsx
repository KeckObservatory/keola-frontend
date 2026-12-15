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

export function TopBar({ username, darkState, onThemeChange }: Props) {
  return (
    <AppBar position="sticky">
      <Toolbar sx={{ gap: 2 }}>
        <Typography component="h1" variant="h6" noWrap>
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

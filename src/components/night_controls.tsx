import Autocomplete from '@mui/material/Autocomplete'
import Chip from '@mui/material/Chip'
import IconButton from '@mui/material/IconButton'
import Stack from '@mui/material/Stack'
import TextField from '@mui/material/TextField'
import Tooltip from '@mui/material/Tooltip'
import Typography from '@mui/material/Typography'
import RefreshIcon from '@mui/icons-material/Refresh'
import SensorsIcon from '@mui/icons-material/Sensors'
import SensorsOffIcon from '@mui/icons-material/SensorsOff'
import { DatePicker } from '@mui/x-date-pickers/DatePicker'
import dayjs from '../dayjs_setup.ts'
import { config } from '../config.ts'

interface Props {
  semids: string[]
  semid: string | undefined
  onSemidChange: (semid: string | undefined) => void
  utdate: string // YYYYMMDD
  onUtdateChange: (utdate: string) => void
  live: boolean
  isTonight: boolean
  loading: boolean
  onRefresh: () => void
}

export function NightControls(props: Props) {
  const utday = dayjs.utc(props.utdate, config.utdate_format, true)
  // The UT date's night started the HST evening before (see utdate_to_hstdate in koa_blueprint.py).
  const hstNight = utday.isValid() ? utday.subtract(1, 'day').format('ddd YYYY-MM-DD') : ''

  return (
    <Stack direction="row" spacing={2} alignItems="center" useFlexGap flexWrap="wrap">
      <Autocomplete
        freeSolo
        autoSelect
        options={props.semids}
        value={props.semid ?? null}
        onChange={(_, value) => props.onSemidChange(value?.trim() || undefined)}
        sx={{ width: 220 }}
        renderInput={(params) => (
          <TextField {...params} label="Program (semid)" size="small" placeholder="2026B_K123" />
        )}
      />
      <DatePicker
        label="UT date"
        value={utday.isValid() ? utday : null}
        onChange={(value) => {
          if (value && value.isValid()) props.onUtdateChange(value.format(config.utdate_format))
        }}
        format={config.display_date_format}
        timezone="UTC"
        slotProps={{ textField: { size: 'small', sx: { width: 170 } } }}
      />
      {hstNight && (
        <Typography variant="body2" color="text.secondary">
          HST night of {hstNight}
        </Typography>
      )}
      <Stack direction="row" spacing={1} alignItems="center" sx={{ marginLeft: 'auto' }}>
        {props.live && props.isTonight ? (
          <Tooltip title="New frames appear as KOA ingests them">
            <Chip icon={<SensorsIcon />} label="Live" color="success" size="small" variant="outlined" />
          </Tooltip>
        ) : (
          <Tooltip title={props.live ? 'Live updates are only sent for tonight' : 'Live updates are not connected yet; use refresh'}>
            <Chip icon={<SensorsOffIcon />} label="Not live" size="small" variant="outlined" />
          </Tooltip>
        )}
        <Tooltip title="Reload frames and comments">
          <span>
            <IconButton onClick={props.onRefresh} disabled={props.loading || !props.semid} aria-label="refresh">
              <RefreshIcon />
            </IconButton>
          </span>
        </Tooltip>
      </Stack>
    </Stack>
  )
}

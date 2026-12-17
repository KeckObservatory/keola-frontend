import Autocomplete from '@mui/material/Autocomplete'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Chip from '@mui/material/Chip'
import IconButton from '@mui/material/IconButton'
import Stack from '@mui/material/Stack'
import TextField from '@mui/material/TextField'
import Tooltip from '@mui/material/Tooltip'
import Typography from '@mui/material/Typography'
import RefreshIcon from '@mui/icons-material/Refresh'
import PictureAsPdfIcon from '@mui/icons-material/PictureAsPdf'
import TableViewIcon from '@mui/icons-material/TableView'
import SensorsIcon from '@mui/icons-material/Sensors'
import SensorsOffIcon from '@mui/icons-material/SensorsOff'
import { DatePicker } from '@mui/x-date-pickers/DatePicker'
import dayjs from '../dayjs_setup.ts'
import { config } from '../config.ts'
import { ScheduledProgram } from '../api/types.ts'

interface Props {
  /** the observer's programs on the shown night */
  semids: string[]
  /** instruments per semid, for the option labels */
  programs?: ScheduledProgram[]
  /** false while the programs are loading */
  programsReady: boolean
  semid: string | undefined
  onSemidChange: (semid: string | undefined) => void
  /** the selected night's instruments, from the telescope schedule */
  instruments: string[]
  utdate: string // YYYYMMDD
  /** a UT date YYYYMMDD; the latest one that can be picked is today's */
  onUtdateChange: (utdate: string) => void
  today: string
  live: boolean
  isTonight: boolean
  loading: boolean
  onRefresh: () => void
  /** opens the print dialog on the whole-night report; undefined while there is nothing to save */
  onSavePdf?: () => void
  /** downloads the whole night as CSV; undefined while there is nothing to save */
  onSaveCsv?: () => void
}

export function NightControls(props: Props) {
  const utday = dayjs.utc(props.utdate, config.utdate_format, true)
  // Observers name a night by its HST evening; the UT date is the day after
  // (see utdate_to_hstdate in koa_blueprint.py).
  const hstNight = utday.isValid() ? utday.subtract(1, 'day') : null
  const instrumentsOf = (semid: string) => props.programs?.find((p) => p.semid === semid)?.instruments ?? []
  const todayUt = dayjs.utc(props.today, config.utdate_format)

  return (
    <Stack direction="row" spacing={2} alignItems="center" useFlexGap flexWrap="wrap">
      <Autocomplete
        freeSolo
        forcePopupIcon // freeSolo hides the dropdown arrow by default; this is a pulldown first
        autoSelect
        openOnFocus
        options={props.semids}
        value={props.semid ?? null}
        onChange={(_, value) => props.onSemidChange(value?.trim() || undefined)}
        loading={!props.programsReady}
        noOptionsText={props.isTonight ? 'You have no programs scheduled tonight' : 'You had no programs scheduled that night'}
        sx={{ width: 300 }}
        renderOption={(optionProps, semid) => {
          const { key, ...rest } = optionProps as typeof optionProps & { key: string }
          const insts = instrumentsOf(semid)
          return (
            <Box component="li" key={key} {...rest} sx={{ display: 'flex', justifyContent: 'space-between', gap: 2 }}>
              <span>{semid}</span>
              {insts.length > 0 && <Typography variant="caption" color="text.secondary">{insts.join(', ')}</Typography>}
            </Box>
          )
        }}
        renderInput={(params) => (
          <TextField
            {...params}
            label="Your Semid"
            size="small"
            placeholder="2026B_K123"
            helperText={props.semid ? (props.instruments.join(', ') || ' ') : `${props.semids.length} scheduled ${props.isTonight ? 'tonight' : 'that night'}`}
          />
        )}
      />
      {/* Picks the night to show; the semid list above is that night's programs. */}
      <DatePicker
        label="UT date"
        timezone="UTC"
        format={config.display_date_format}
        value={utday.isValid() ? utday : null}
        maxDate={todayUt}
        onChange={(value) => { if (value?.isValid() && !value.isAfter(todayUt, 'day')) props.onUtdateChange(value.utc().format(config.utdate_format)) }}
        slotProps={{
          textField: {
            size: 'small',
            sx: { width: 210 },
            helperText: hstNight ? `Night of ${hstNight.format('ddd YYYY-MM-DD')} HST` : ' ',
          },
        }}
      />
      {!props.isTonight && (
        <Button size="small" onClick={() => props.onUtdateChange(props.today)} sx={{ alignSelf: 'flex-start', mt: 0.5 }}>
          Tonight
        </Button>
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
        <Tooltip title="Save the whole night as a PDF: choose “Save as PDF” in the print dialog">
          <span>
            <IconButton onClick={props.onSavePdf} disabled={!props.onSavePdf || props.loading} aria-label="save night as PDF">
              <PictureAsPdfIcon />
            </IconButton>
          </span>
        </Tooltip>
        <Tooltip title="Save the whole night as a CSV: every frame and night log entry, in time order">
          <span>
            <IconButton onClick={props.onSaveCsv} disabled={!props.onSaveCsv || props.loading} aria-label="save night as CSV">
              <TableViewIcon />
            </IconButton>
          </span>
        </Tooltip>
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

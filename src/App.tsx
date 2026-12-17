import React from 'react'
import CssBaseline from '@mui/material/CssBaseline'
import { ThemeProvider } from '@mui/material/styles'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Chip from '@mui/material/Chip'
import LinearProgress from '@mui/material/LinearProgress'
import Paper from '@mui/material/Paper'
import Skeleton from '@mui/material/Skeleton'
import Snackbar from '@mui/material/Snackbar'
import Stack from '@mui/material/Stack'
import Typography from '@mui/material/Typography'
import { BooleanParam, StringParam, useQueryParam, withDefault } from 'use-query-params'
import dayjs from './dayjs_setup.ts'
import { make_theme } from './theme.ts'
import { config } from './config.ts'
import { INSTRUMENTS } from './instruments.ts'
import { koa_api } from './api/koa_api.ts'
import { SessionData } from './api/types.ts'
import { useNightLog } from './hooks/use_night_log.ts'
import { useNightComments } from './hooks/use_night_comments.ts'
import { useNightInstruments } from './hooks/use_night_instruments.ts'
import { TopBar } from './components/top_bar.tsx'
import { NightControls } from './components/night_controls.tsx'
import { InstrumentTable } from './components/instrument_table.tsx'
import { NightLog } from './components/night_log.tsx'
import { NightReport, SCREEN_ONLY_CLASS } from './components/night_report.tsx'
import { download_text, night_csv } from './night_csv.ts'
import { has_comment } from './comments.ts'

interface SnackbarMessage {
  message: string
  severity: 'success' | 'error' | 'warning' | 'info'
}

const today_utdate = () => dayjs.utc().format(config.utdate_format)

function App() {
  const [darkState, setDarkState] = useQueryParam('darkState', withDefault(BooleanParam, true))
  const [semidParam, setSemidParam] = useQueryParam('semid', StringParam)
  const [utdateParam, setUtdateParam] = useQueryParam('utdate', StringParam)
  // The observer's programs for the shown night; sessionUtdate is the night they were loaded for.
  const [session, setSession] = React.useState<SessionData>()
  const [sessionUtdate, setSessionUtdate] = React.useState<string>()
  const [sessionError, setSessionError] = React.useState<string>()
  // set when the date picker changes the night, so the program follows it (see below)
  const dateChanged = React.useRef(false)
  const [snackbar, setSnackbar] = React.useState<SnackbarMessage>()

  const theme = React.useMemo(() => make_theme(darkState), [darkState])
  // Tonight unless ?utdate=YYYYMMDD (set by the date picker) names a past night.
  const today = today_utdate()
  const utdate = utdateParam && dayjs.utc(utdateParam, config.utdate_format, true).isValid() ? utdateParam : today
  const isTonight = utdate === today
  const setUtdate = (value: string) => {
    if (value !== utdate) dateChanged.current = true
    setUtdateParam(value === today ? undefined : value)
  }
  const nightText = isTonight ? 'tonight' : `on UT ${dayjs.utc(utdate, config.utdate_format).format(config.display_date_format)}`

  // The program list is the night's: reload it whenever the night changes. The previous
  // night's list (and the observer's name) stays up until the new one arrives.
  React.useEffect(() => {
    let cancelled = false
    setSessionError(undefined)
    koa_api.get_session_data(utdate)
      .then((data) => {
        if (cancelled) return
        setSession(data)
        setSessionUtdate(utdate)
      })
      .catch((e) => { if (!cancelled) setSessionError(e instanceof Error ? e.message : String(e)) })
    return () => { cancelled = true }
  }, [utdate])
  const programsReady = sessionUtdate === utdate || !!sessionError
  const nightSession = sessionUtdate === utdate ? session : undefined

  // After the date picker moves to another night, a program the observer had picked that
  // isn't theirs that night gives way to the night's first one. A semid in a link (or typed
  // in) is kept when the page opens, so links to someone's night still work.
  React.useEffect(() => {
    if (!nightSession || !dateChanged.current) return
    dateChanged.current = false
    if (semidParam && !nightSession.semids.includes(semidParam)) setSemidParam(undefined)
  }, [nightSession, semidParam, setSemidParam])

  const semid = semidParam ?? nightSession?.semids[0]
  // The night's instruments come from the telescope schedule. The session's list for the
  // semid stands in when the schedule has none (or can't be reached).
  const sessionInstruments = (semid && nightSession?.programs?.find((p) => p.semid === semid)?.instruments) || []
  const night = useNightInstruments(semid, utdate, sessionInstruments)
  const instruments = night.instruments
  const notScheduled = !!semid && night.ready && instruments.length === 0

  // wait for the schedule, so a new night isn't first loaded with the previous night's instruments
  const log = useNightLog(semid, utdate, night.ready ? instruments : [], session?.obsid)
  // The night log's instrument only picks the telescope's KOA database. A telescope runs one
  // program at a time, so the night's instruments share a telescope; if not, the first one
  // (in schedule order) is used.
  const logInstrument = night.ready ? instruments[0] : undefined
  const nightComments = useNightComments(semid, utdate, logInstrument)
  const refresh = () => { log.reload(); nightComments.reload() }

  const onError = React.useCallback((message: string) => setSnackbar({ message, severity: 'error' }), [])

  // Save as PDF: render the whole-night report, open the print dialog, and drop the report
  // again once the dialog closes. The document title becomes the PDF's suggested file name.
  const [printing, setPrinting] = React.useState(false)
  React.useEffect(() => {
    if (!printing) return
    const title = document.title
    document.title = `keola_${semid}_${utdate}`
    const done = () => setPrinting(false)
    window.addEventListener('afterprint', done)
    const timer = setTimeout(() => window.print()) // after the report has rendered
    return () => {
      clearTimeout(timer)
      window.removeEventListener('afterprint', done)
      document.title = title
    }
  }, [printing, semid, utdate])

  // A table per instrument that has frames that night, in the order the schedule lists them.
  const withFrames = instruments.filter((inst) => (log.frames[inst]?.length ?? 0) > 0)
  const withoutFrames = instruments.filter((inst) => !withFrames.includes(inst))
  const loadedOnce = Object.keys(log.frames).length > 0 || !!log.error
  const canSave = !!semid && loadedOnce && (withFrames.length > 0 || nightComments.entries.length > 0)
  const saveCsv = () => download_text(
    night_csv({ instruments, frames: log.frames, comments: log.comments, nightComments: nightComments.entries }),
    `keola_${semid}_${utdate}.csv`,
  )

  return (
    <ThemeProvider theme={theme}>
      <CssBaseline />
      {printing && semid && (
        <NightReport
          semid={semid}
          utdate={utdate}
          instruments={instruments}
          frames={log.frames}
          comments={log.comments}
          nightComments={nightComments.entries}
          obsid={session?.obsid}
          observerName={session?.name}
        />
      )}
      <div className={SCREEN_ONLY_CLASS}>
        <TopBar username={session?.name ?? ''} darkState={darkState} onThemeChange={() => setDarkState(!darkState)} />
        {log.loading && <LinearProgress sx={{ position: 'sticky', top: 64, zIndex: 1100 }} />}
        <Box sx={{ maxWidth: 1800, mx: 'auto', p: 2 }}>
          <Stack spacing={2}>
            <Paper sx={{ p: 2 }}>
              <NightControls
                semids={nightSession?.semids ?? []}
                programs={nightSession?.programs}
                programsReady={programsReady}
                semid={semid}
                onSemidChange={(value) => setSemidParam(value)}
                instruments={instruments}
                utdate={utdate}
                onUtdateChange={setUtdate}
                today={today}
                live={koa_api.live_updates}
                isTonight={isTonight}
                loading={log.loading}
                onRefresh={refresh}
                onSavePdf={canSave ? () => setPrinting(true) : undefined}
                onSaveCsv={canSave ? saveCsv : undefined}
              />
            </Paper>

            {sessionError && <Alert severity="error">Could not load your programs {nightText}: {sessionError}</Alert>}
            {log.error && <Alert severity="error" sx={{ whiteSpace: 'pre-line' }}>{log.error}</Alert>}
            {night.error && (
              <Alert severity="warning">Could not read the telescope schedule: {night.error}</Alert>
            )}
            {notScheduled && (
              <Alert severity="info">
                {semid} is not on the telescope schedule {isTonight ? 'tonight' : `for the night of ${dayjs.utc(utdate, config.utdate_format).subtract(1, 'day').format('ddd YYYY-MM-DD')} HST`}, so there are no instruments to show frames for.
              </Alert>
            )}
            {nightSession && !semid && (
              <Alert severity="info">You have no programs scheduled {nightText}. Pick another night, or type a semid to see its frames.</Alert>
            )}

            {semid && logInstrument && <NightLog log={nightComments} utdate={utdate} obsid={session?.obsid} readOnly={!isTonight} onError={onError} />}

            {semid && !notScheduled && !loadedOnce && <Skeleton variant="rectangular" height={400} />}

            {semid && loadedOnce && withFrames.length === 0 && !log.loading && (
              <Alert severity="info">
                No frames for {semid} {nightText}{isTonight ? ' yet' : ''}.
              </Alert>
            )}

            {semid && withFrames.map((instrument) => {
              const frames = log.frames[instrument]
              const commented = frames.filter((row) => has_comment(log.comments[row.koaid])).length
              const telnr = INSTRUMENTS[instrument]?.telnr
              return (
                <Paper key={instrument} variant="outlined" sx={{ p: 1.5 }}>
                  <Stack direction="row" spacing={1.5} alignItems="baseline" sx={{ mb: 1, px: 0.5 }}>
                    <Typography variant="h6" component="h2">{instrument}</Typography>
                    {telnr && <Typography variant="body2" color="text.secondary">Keck {telnr === 1 ? 'I' : 'II'}</Typography>}
                    <Chip size="small" label={`${frames.length} frames`} />
                    <Chip size="small" variant="outlined" label={`${commented} commented`} />
                  </Stack>
                  <InstrumentTable
                    instrument={instrument}
                    semid={semid}
                    utdate={utdate}
                    frames={frames}
                    comments={log.comments}
                    newKoaids={log.newKoaids}
                    onSaveComment={log.saveComment}
                    obsid={session?.obsid}
                    onError={onError}
                    readOnly={!isTonight}
                  />
                </Paper>
              )
            })}

            {semid && loadedOnce && withFrames.length > 0 && withoutFrames.length > 0 && (
              <Typography variant="body2" color="text.secondary">
                No frames {nightText} from: {withoutFrames.join(', ')}
              </Typography>
            )}
          </Stack>
        </Box>
        <Snackbar
          anchorOrigin={{ vertical: 'top', horizontal: 'center' }}
          autoHideDuration={5000}
          open={!!snackbar}
          onClose={() => setSnackbar(undefined)}
        >
          <Alert onClose={() => setSnackbar(undefined)} severity={snackbar?.severity} variant="filled" sx={{ width: '100%' }}>
            {snackbar?.message}
          </Alert>
        </Snackbar>
      </div>
    </ThemeProvider>
  )
}

export default App

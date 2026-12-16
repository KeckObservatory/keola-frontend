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
import { TopBar } from './components/top_bar.tsx'
import { NightControls } from './components/night_controls.tsx'
import { InstrumentTable } from './components/instrument_table.tsx'
import { NightLog } from './components/night_log.tsx'

interface SnackbarMessage {
  message: string
  severity: 'success' | 'error' | 'warning' | 'info'
}

const today_utdate = () => dayjs.utc().format(config.utdate_format)

function App() {
  const [darkState, setDarkState] = useQueryParam('darkState', withDefault(BooleanParam, true))
  const [semidParam, setSemidParam] = useQueryParam('semid', StringParam)
  const [utdateParam] = useQueryParam('utdate', StringParam)
  const [session, setSession] = React.useState<SessionData>()
  const [sessionError, setSessionError] = React.useState<string>()
  const [snackbar, setSnackbar] = React.useState<SnackbarMessage>()

  const theme = React.useMemo(() => make_theme(darkState), [darkState])
  // Always tonight. ?utdate=YYYYMMDD still opens another night from a link.
  const utdate = utdateParam ?? today_utdate()

  React.useEffect(() => {
    koa_api.get_session_data()
      .then(setSession)
      .catch((e) => setSessionError(e instanceof Error ? e.message : String(e)))
  }, [])

  const semid = semidParam ?? session?.semids[0]
  const instruments = (semid && session?.programs?.find((p) => p.semid === semid)?.instruments) || (session?.instruments ?? [])

  const log = useNightLog(semid, utdate, instruments, session?.obsid)
  const nightComments = useNightComments(semid, utdate)
  const refresh = () => { log.reload(); nightComments.reload() }

  const onError = React.useCallback((message: string) => setSnackbar({ message, severity: 'error' }), [])

  // A table per instrument that has frames tonight, in the order the session lists them.
  const withFrames = instruments.filter((inst) => (log.frames[inst]?.length ?? 0) > 0)
  const withoutFrames = instruments.filter((inst) => !withFrames.includes(inst))
  const loadedOnce = Object.keys(log.frames).length > 0 || !!log.error

  return (
    <ThemeProvider theme={theme}>
      <CssBaseline />
      <TopBar username={session?.name ?? ''} darkState={darkState} onThemeChange={() => setDarkState(!darkState)} />
      {log.loading && <LinearProgress sx={{ position: 'sticky', top: 64, zIndex: 1100 }} />}
      <Box sx={{ maxWidth: 1800, mx: 'auto', p: 2 }}>
        <Stack spacing={2}>
          <Paper sx={{ p: 2 }}>
            <NightControls
              semids={session?.semids ?? []}
              programs={session?.programs}
              programsReady={!!session || !!sessionError}
              semid={semid}
              onSemidChange={(value) => setSemidParam(value)}
              utdate={utdate}
              live={koa_api.live_updates}
              isTonight={utdate === today_utdate()}
              loading={log.loading}
              onRefresh={refresh}
            />
          </Paper>

          {sessionError && <Alert severity="error">Could not load your session: {sessionError}</Alert>}
          {log.error && <Alert severity="error" sx={{ whiteSpace: 'pre-line' }}>{log.error}</Alert>}
          {session && !semid && (
            <Alert severity="info">You have no programs scheduled. Type a semid to see its frames.</Alert>
          )}

          {semid && <NightLog log={nightComments} utdate={utdate} obsid={session?.obsid} onError={onError} />}

          {semid && !loadedOnce && <Skeleton variant="rectangular" height={400} />}

          {semid && loadedOnce && withFrames.length === 0 && !log.loading && (
            <Alert severity="info">
              No frames for {semid} on UT {dayjs.utc(utdate, config.utdate_format).format(config.display_date_format)} yet.
            </Alert>
          )}

          {semid && withFrames.map((instrument) => {
            const frames = log.frames[instrument]
            const commented = frames.filter((row) => log.comments[row.koaid]?.comment).length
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
                />
              </Paper>
            )
          })}

          {semid && loadedOnce && withFrames.length > 0 && withoutFrames.length > 0 && (
            <Typography variant="body2" color="text.secondary">
              No frames tonight from: {withoutFrames.join(', ')}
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
    </ThemeProvider>
  )
}

export default App

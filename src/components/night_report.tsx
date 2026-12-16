import Box from '@mui/material/Box'
import GlobalStyles from '@mui/material/GlobalStyles'
import Table from '@mui/material/Table'
import TableBody from '@mui/material/TableBody'
import TableCell from '@mui/material/TableCell'
import TableHead from '@mui/material/TableHead'
import TableRow from '@mui/material/TableRow'
import Typography from '@mui/material/Typography'
import { ThemeProvider } from '@mui/material/styles'
import dayjs from '../dayjs_setup.ts'
import { config } from '../config.ts'
import { make_theme } from '../theme.ts'
import { HeaderRow, NightComment } from '../api/types.ts'
import { FrameComments, author_label, has_comment, others_comments, own_comment } from '../comments.ts'
import { column_heading, columns_for, format_value, INSTRUMENTS } from '../instruments.ts'
import { format_time } from './night_log.tsx'

/** Class of everything the page shows on screen; hidden when the report is printed. */
export const SCREEN_ONLY_CLASS = 'keola-screen-only'
const REPORT_CLASS = 'keola-night-report'

interface Props {
  semid: string
  utdate: string // YYYYMMDD
  /** instruments in schedule order; those with frames get a table */
  instruments: string[]
  frames: Record<string, HeaderRow[]>
  /** the comments the page can see: so private ones are only the observer's own (or, for an admin, all) */
  comments: FrameComments
  nightComments: NightComment[]
  /** the logged-in observer, to show "you" as a comment's author */
  obsid?: number
  observerName?: string
}

// oldest first: a log reads in the order the night happened
const chronological = (a: HeaderRow, b: HeaderRow) =>
  String(a.utdatetime ?? '').localeCompare(String(b.utdatetime ?? '')) || a.koaid.localeCompare(b.koaid)

// sizes in pt, as they print
const cellSx = { py: 0.4, px: 0.75, fontSize: '10.5pt', lineHeight: 1.35, verticalAlign: 'top' }
const textSx = { fontSize: '11pt' }

/**
 * The whole night as a printable document: the night log, then every instrument's frames
 * (all of them, not one page) with their comments. Hidden on screen; App renders it only
 * while printing, and the browser's print dialog saves it as a PDF.
 */
export function NightReport(props: Props) {
  const utday = dayjs.utc(props.utdate, config.utdate_format)
  const hstNight = utday.subtract(1, 'day')
  const withFrames = props.instruments.filter((inst) => (props.frames[inst]?.length ?? 0) > 0)

  return (
    // printed on white whatever the page's dark mode
    <ThemeProvider theme={make_theme(false)}>
      <GlobalStyles styles={{
        '@page': { size: 'landscape', margin: '10mm' },
        '@media screen': { [`.${REPORT_CLASS}`]: { display: 'none' } },
        '@media print': {
          [`.${SCREEN_ONLY_CLASS}`]: { display: 'none !important' },
          body: { background: '#fff' },
        },
      }} />
      <Box className={REPORT_CLASS} sx={{ color: '#000', bgcolor: '#fff', fontFamily: 'Roboto, Helvetica, Arial, sans-serif' }}>
        <Typography variant="h5" component="h1" sx={{ fontWeight: 600, fontSize: '18pt' }}>
          {props.semid} · Night of {hstNight.format('ddd YYYY-MM-DD')} HST
        </Typography>
        <Typography variant="body2" sx={{ ...textSx, mb: 2 }}>
          UT {utday.format(config.display_date_format)} · {props.instruments.join(', ') || 'no instruments scheduled'}
          {' · '}KeOLA, saved {dayjs().tz(config.timezone).format('YYYY-MM-DD HH:mm')} HST
          {props.observerName ? ` by ${props.observerName}` : ''}
        </Typography>

        <Typography variant="h6" component="h2" sx={{ fontSize: '14pt' }}>Night log</Typography>
        {props.nightComments.length === 0 ? (
          <Typography variant="body2" sx={{ ...textSx, mb: 2, fontStyle: 'italic' }}>Nothing was logged for this night.</Typography>
        ) : (
          <Table size="small" sx={{ mb: 2 }}>
            <TableHead>
              <TableRow>
                <TableCell sx={{ ...cellSx, width: '16em', fontWeight: 600 }}>Time</TableCell>
                <TableCell sx={{ ...cellSx, width: '14em', fontWeight: 600 }}>Author</TableCell>
                <TableCell sx={{ ...cellSx, fontWeight: 600 }}>Comment</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {props.nightComments.map((entry) => (
                <TableRow key={entry.id} sx={{ breakInside: 'avoid' }}>
                  <TableCell sx={cellSx}>{format_time(entry.created, props.utdate)}</TableCell>
                  <TableCell sx={cellSx}>{entry.author}{entry.private ? ' (private)' : ''}</TableCell>
                  <TableCell sx={{ ...cellSx, whiteSpace: 'pre-wrap' }}>{entry.comment}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}

        {withFrames.length === 0 && (
          <Typography variant="body2" sx={{ ...textSx, fontStyle: 'italic' }}>No frames for this night.</Typography>
        )}
        {withFrames.map((instrument, i) => {
          const columns = columns_for(instrument)
          const rows = [...props.frames[instrument]].sort(chronological)
          const commented = rows.filter((row) => has_comment(props.comments[row.koaid])).length
          const telnr = INSTRUMENTS[instrument]?.telnr
          return (
            // each instrument after the first starts on a new page
            <Box key={instrument} sx={{ mb: 2, breakBefore: i > 0 ? 'page' : 'auto' }}>
              <Typography variant="h6" component="h2" sx={{ fontSize: '14pt' }}>
                {instrument}{telnr ? ` · Keck ${telnr === 1 ? 'I' : 'II'}` : ''} · {rows.length} frames, {commented} commented
              </Typography>
              <Table size="small">
                {/* a table head repeats at the top of every printed page */}
                <TableHead>
                  <TableRow>
                    {columns.map((kw) => (
                      <TableCell key={kw.keyword} align={kw.type === 'number' ? 'right' : 'left'} sx={{ ...cellSx, fontWeight: 600 }}>
                        {column_heading(kw)}
                      </TableCell>
                    ))}
                    <TableCell sx={{ ...cellSx, fontWeight: 600, width: '28%' }}>Comments</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {rows.map((row) => {
                    // yours first, then other observers'
                    const mine = own_comment(props.comments[row.koaid], props.obsid)
                    const list = [...(mine ? [mine] : []), ...others_comments(props.comments[row.koaid], props.obsid)]
                    return (
                      <TableRow key={row.koaid} sx={{ breakInside: 'avoid' }}>
                        {columns.map((kw) => (
                          <TableCell key={kw.keyword} align={kw.type === 'number' ? 'right' : 'left'} sx={cellSx}>
                            {format_value(kw, row[kw.keyword])}
                          </TableCell>
                        ))}
                        <TableCell sx={{ ...cellSx, whiteSpace: 'pre-wrap' }}>
                          {list.map((c) => (
                            <div key={c.obsid}>
                              {c.comment}
                              <Box component="span" sx={{ color: '#666' }}>
                                {' '}({author_label(c.obsid, props.obsid)}{c.private ? ', private' : ''})
                              </Box>
                            </div>
                          ))}
                        </TableCell>
                      </TableRow>
                    )
                  })}
                </TableBody>
              </Table>
            </Box>
          )
        })}
      </Box>
    </ThemeProvider>
  )
}

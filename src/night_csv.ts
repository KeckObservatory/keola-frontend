// The whole night as one CSV: every instrument's frames and the night log, in time order.
import dayjs from './dayjs_setup.ts'
import { HeaderRow, NightComment } from './api/types.ts'
import { FrameComments } from './comments.ts'
import { columns_for } from './instruments.ts'

interface NightData {
  /** instruments in schedule order */
  instruments: string[]
  frames: Record<string, HeaderRow[]>
  /** the comments the page can see (others' private ones never reach it) */
  comments: FrameComments
  nightComments: NightComment[]
}

type Cell = string | number | boolean | null | undefined

// RFC 4180: quote a field holding a comma, quote or line break, doubling its quotes
const csv_field = (value: Cell): string => {
  const text = value === null || value === undefined ? '' : String(value)
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

/**
 * One row per frame comment (a frame with no comment gets one row, a frame several observers
 * commented on gets one each) and per night log entry, sorted by UT date/time. Columns: record
 * ("frame" or "night log"), instrument, koaid, utdatetime, then every keyword any of the
 * night's tables shows (FITS names, raw values; a keyword another instrument's table doesn't
 * show is blank, and units can differ between instruments, e.g. ITIME), then comment, author,
 * author_obsid and private. A frame comment's author is "Last, First" (blank on comments
 * saved before names were stored), as is a night log entry's (older entries may be "First Last").
 */
export const night_csv = ({ instruments, frames, comments, nightComments }: NightData): string => {
  const withFrames = instruments.filter((inst) => (frames[inst]?.length ?? 0) > 0)
  // each keyword once, in the order the tables first show it, headed by its FITS name
  const fitsNames = new Map<string, string>()
  withFrames.forEach((inst) => columns_for(inst).forEach((kw) => {
    if (!fitsNames.has(kw.keyword)) fitsNames.set(kw.keyword, kw.fits ?? kw.keyword.toUpperCase())
  }))
  const keywords = [...fitsNames.keys()]
  const header = ['record', 'instrument', 'koaid', 'utdatetime', ...fitsNames.values(), 'comment', 'author', 'author_obsid', 'private']

  const rows: { sortKey: string, cells: Cell[] }[] = []
  withFrames.forEach((instrument) => {
    const shown = new Set(columns_for(instrument).map((kw) => kw.keyword))
    frames[instrument].forEach((row) => {
      const frameCells: Cell[] = ['frame', instrument, row.koaid, row.utdatetime, ...keywords.map((k) => (shown.has(k) ? row[k] : ''))]
      const list = (comments[row.koaid] ?? []).filter((c) => c.comment).sort((a, b) => a.obsid - b.obsid)
      const sortKey = `${row.utdatetime ?? ''} ${row.koaid}`
      if (!list.length) rows.push({ sortKey, cells: [...frameCells, '', '', '', ''] })
      list.forEach((c) => rows.push({ sortKey, cells: [...frameCells, c.comment, c.author_name ?? '', c.obsid, !!c.private] }))
    })
  })
  nightComments.forEach((entry) => {
    const created = dayjs.utc(entry.created).format('YYYY-MM-DD HH:mm:ss')
    rows.push({
      sortKey: `${created} ~`, // after a frame taken the same second
      cells: ['night log', '', '', created, ...keywords.map(() => ''), entry.comment, entry.author, entry.obsid, !!entry.private],
    })
  })
  rows.sort((a, b) => a.sortKey.localeCompare(b.sortKey))

  // Excel needs the byte order mark to read UTF-8 (″, λ, accented names)
  return '\uFEFF' + [header, ...rows.map((r) => r.cells)].map((cells) => cells.map(csv_field).join(',')).join('\r\n') + '\r\n'
}

/** Saves text as a file through the browser's download. */
export const download_text = (text: string, fileName: string, type = 'text/csv;charset=utf-8') => {
  const url = URL.createObjectURL(new Blob([text], { type }))
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  document.body.appendChild(link)
  link.click()
  link.remove()
  // give the download a moment to start before the URL goes away
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

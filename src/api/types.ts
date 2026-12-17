// Shapes of the observing/koa API (OperationAPIs/observing/koa_blueprint.py).

import dayjs from '../dayjs_setup.ts'

export type HeaderValue = string | number | boolean | null

/** One FITS card as koa.headers stores it: {"value": 67.379, "comment": "..."} */
export interface KoaHeaderCard {
  value: HeaderValue
  comment?: string
}

/**
 * One row of koa.headers as the backend returns it. The table has a koaid column (no
 * ".fits": DE.20250827.60475.11) and a JSON header column mapping each FITS keyword,
 * uppercase as it appears in the file (RA, DATE-OBS, MJD-OBS, ...), to its card. When
 * getFrames is asked for keywords, header maps only those to their values instead
 * ({"UT": "04:16:43.4"}). pymysql may hand the JSON column back as a string, so both
 * forms are accepted.
 */
export interface KoaHeadersRow {
  koaid: string
  header: string | Record<string, KoaHeaderCard | HeaderValue>
  [column: string]: unknown
}

/**
 * A frame as the UI uses it: koaid plus every header value, keyed by the FITS keyword
 * lowercased with "-" as "_" (DATE-OBS is date_obs). See normalize_header_row.
 */
export interface HeaderRow {
  koaid: string
  utdatetime?: string // YYYY-MM-DD HH:mm:ss, derived from DATE-OBS and UT for sorting
  [keyword: string]: HeaderValue | undefined
}

/**
 * One row of koa.comments (koa_comments.sql). Each observer has their own comment on a
 * frame (unique on koaid + obsid). getComments sends the public ones and the observer's own
 * private ones; an admin gets all of them.
 */
export interface KoaComment {
  koaid: string
  semid: string
  utdate: string
  instrument: string
  comment: string
  /** the author's observer id */
  obsid: number
  /** the author's name, "Last, First", stored when they last saved it; blank on older comments */
  author_name?: string
  /** only the author and admins see it */
  private?: boolean
  created?: string
  last_mod?: string
}

/**
 * One entry in a program-night's log (koa.night_comments, OperationAPIs observing/koa_night_comments.sql).
 * A night has any number of entries. The backend fills obsid and author from the session.
 */
export interface NightComment {
  id: number
  semid: string
  utdate: string     // UT date YYYYMMDD
  obsid: number      // author's observer id
  author: string     // author's name, as it was when written
  comment: string
  private?: boolean  // only the author and admins see it
  created: string    // ISO 8601 UTC
  last_mod: string   // ISO 8601 UTC; differs from created once edited
}

export interface NightCommentsResponse extends StatusResponse {
  night_comments: NightComment[]
}

export interface NightCommentResponse extends StatusResponse {
  night_comment: NightComment
}

/**
 * Body of POST /setComment: the observer's own comment, written to every koaid. An empty
 * comment deletes theirs.
 */
export interface SetCommentRequest {
  comment: string
  /** only the author and admins see it */
  private: boolean
  /** author's observer id. The backend should check it is the session's observer. */
  obsid: number
  koaids: string[]
  instrument: string
  semid: string
  utdate: string // UT date YYYYMMDD
}

/**
 * What the request_session_data Socket.IO event answers for a UT night: (name, semids,
 * date, insts) for the night's programs the observer may open (as a PI, COI or scheduled
 * observer, plus ENG and their ToOs). date is the night's HST date YYYY-MM-DD.
 */
/** A program on the night's schedule and the instruments it uses. */
export interface ScheduledProgram {
  semid: string
  instruments: string[]
}

export interface SessionData {
  name: string
  /** semids with their instruments, when the backend sends them; labels the program pulldown */
  programs?: ScheduledProgram[]
  /** The observer's id: the Id from /userinfo (request_session_data is called with it). */
  obsid?: number
  semids: string[]
  date: string
  instruments: string[]
}

/**
 * Payload of the receive_metadata_event Socket.IO event: the watchdog's koa_status row,
 * with headers filled in by the backend (headers is [] when the lookup failed).
 */
export interface MetadataEvent {
  koaid: string
  semid: string
  utdate: string
  telnr?: number | string
  instrument?: string
  headers: KoaHeadersRow[]
}

/** POST /setComment's answer: the author name the backend stored with the comment. */
export interface SetCommentResponse extends StatusResponse {
  author_name?: string
}

export interface StatusResponse {
  status: string
}

export interface FramesResponse extends StatusResponse {
  frames: KoaHeadersRow[]
}

/**
 * One entry of the telescope schedule, as the schedule service's /schedule/getSchedule
 * returns it: a classical night, a ToO or a twilight program. Only the fields KeOLA uses.
 */
export interface TelScheduleEntry {
  Date: string        // HST date YYYY-MM-DD
  TelNr: number | string
  Semester: string    // 2026B
  ProjCode: string    // K123
  Instrument: string  // scheduled name: HIRESr, LRISp-ADC, NIRC2-NGS
  ObsType?: string    // Classical, ToO, ...
  [field: string]: unknown
}

export interface CommentsResponse extends StatusResponse {
  comments: KoaComment[]
}

export class ApiError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

const parse_header = (header: KoaHeadersRow['header']): Record<string, KoaHeaderCard | HeaderValue> => {
  if (typeof header !== 'string') return header ?? {}
  try {
    return JSON.parse(header)
  } catch (e) {
    console.error('could not parse a koa.headers header column', e)
    return {}
  }
}

const keyword_key = (keyword: string) => keyword.toLowerCase().replace(/-/g, '_')

/** The FITS keywords derive_utdatetime reads: getFrames must send them along with a table's columns. */
export const UTDATETIME_KEYWORDS = ['DATE-OBS', 'UT', 'MJD-OBS', 'MJD']

const derive_utdatetime = (row: HeaderRow): string | undefined => {
  if (typeof row.date_obs === 'string' && typeof row.ut === 'string') {
    // UT can carry fractional seconds (16:47:55.11); keep it to whole seconds
    const t = dayjs.utc(`${row.date_obs.slice(0, 10)} ${row.ut.slice(0, 8)}`, 'YYYY-MM-DD HH:mm:ss', true)
    if (t.isValid()) return t.format('YYYY-MM-DD HH:mm:ss')
  }
  const mjd = Number(row.mjd_obs ?? row.mjd)
  if (Number.isFinite(mjd) && mjd > 0) {
    // MJD 40587 is 1970-01-01
    return dayjs.utc((mjd - 40587) * 86400000).format('YYYY-MM-DD HH:mm:ss')
  }
  return undefined
}

/** Flattens a koa.headers row into a HeaderRow: {koaid, ra: '04:29:31.10', date_obs: ..., ...}. */
export const normalize_header_row = (raw: KoaHeadersRow): HeaderRow => {
  const out: HeaderRow = { koaid: raw.koaid }
  Object.entries(parse_header(raw.header)).forEach(([keyword, card]) => {
    const isCard = card !== null && typeof card === 'object' && 'value' in card
    out[keyword_key(keyword)] = isCard ? card.value : (card as unknown as HeaderValue)
  })
  // the table's koaid column is the id; fall back to the KOAID card without ".fits"
  out.koaid = raw.koaid || String(out.koaid ?? '').replace(/\.fits$/, '')
  out.utdatetime = derive_utdatetime(out)
  return out
}

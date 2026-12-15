// Shapes of the observing/koa API (OperationAPIs/observing/koa_blueprint.py).

export type HeaderValue = string | number | null

/**
 * One row of koa.headers. The table's column names are the DBKeyword column of the
 * KOA keyword tables (KOAID, DATE_OBS, CRA, ...). The client lowercases every key on
 * receipt (see normalize_header_row) so the code never depends on the column case.
 */
export interface HeaderRow {
  koaid: string
  [keyword: string]: HeaderValue
}

/** One row of koa.comments (koa_comments.sql). One comment per koaid. */
export interface KoaComment {
  koaid: string
  semid: string
  utdate: string
  instrument: string
  comment: string
  created?: string
  last_mod?: string
}

/** Body of POST /setComment. The same comment is written for every koaid. */
export interface SetCommentRequest {
  comment: string
  koaids: string[]
  instrument: string
  semid: string
  utdate: string // UT date YYYYMMDD
}

/**
 * What the request_session_data Socket.IO event answers: (name, semids, date, insts).
 * date is the HST date YYYY-MM-DD.
 */
export interface SessionData {
  name: string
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
  headers: HeaderRow[]
}

export interface StatusResponse {
  status: string
}

export interface CurrentFramesResponse extends StatusResponse {
  current_frames: HeaderRow[]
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

export const normalize_header_row = (row: Record<string, unknown>): HeaderRow => {
  const out: Record<string, HeaderValue> = {}
  Object.entries(row).forEach(([key, value]) => {
    out[key.toLowerCase().replace(/-/g, '_')] = value as HeaderValue
  })
  return out as HeaderRow
}

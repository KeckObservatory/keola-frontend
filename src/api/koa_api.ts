// Client for the observing/koa routes. Components import `koa_api`; whether it talks to
// the backend or to the mock is decided once, by VITE_USE_MOCK (config.use_mock).
import { config } from '../config.ts'
import dayjs from '../dayjs_setup.ts'
import { INSTRUMENTS, base_instrument } from '../instruments.ts'
import { get, post } from './http.ts'
import { mock_api } from './mock/mock_api.ts'
import {
  ApiError, CommentsResponse, FramesResponse, HeaderRow, KoaComment, KoaHeadersRow, MetadataEvent,
  NightComment, NightCommentResponse, NightCommentsResponse,
  SessionData, SetCommentRequest, SetCommentResponse, StatusResponse, TelScheduleEntry, normalize_header_row,
} from './types.ts'

/** A frame-carrying event after its koa.headers rows have been flattened. */
export interface FramesEvent extends Omit<MetadataEvent, 'headers'> {
  headers: HeaderRow[]
}

export interface KoaApi {
  /** true when subscribe_night actually delivers new frames */
  live_updates: boolean
  /**
   * request_session_data (Socket.IO): the observer's name, and the programs (semids) they
   * may open on a UT night, with their instruments and the night's HST date. utdate
   * (YYYYMMDD) defaults to tonight.
   */
  get_session_data(utdate?: string): Promise<SessionData>
  /**
   * GET /getFrames: koa.headers rows for a program's UT night on one instrument, tonight or any past night.
   * With keywords (FITS keywords, e.g. keywords_for(instrument)), each row holds only those.
   */
  get_frames(semid: string, utdate: string, instrument: string, keywords?: string[]): Promise<HeaderRow[]>
  /**
   * The instruments a program used on a UT night, from the telescope schedule
   * (/schedule/getSchedule for the HST night and the semid's project code), as base names.
   * Empty when the program wasn't on the schedule that night.
   */
  get_night_instruments(semid: string, utdate: string): Promise<string[]>
  /** GET /getComments */
  get_comments(semid: string, utdate: string, instrument: string): Promise<KoaComment[]>
  /** POST /setComment: insert or replace the comment on each koaid */
  /** Resolves to the author name stored with the comment ('' if the backend sent none). */
  set_comment(req: SetCommentRequest): Promise<string>
  /** join_semid_room + receive_metadata_event (Socket.IO). Returns the unsubscribe function. */
  subscribe_night(semid: string, utdate: string, on_event: (event: FramesEvent) => void): () => void
  // The night log calls take an instrument only to pick the telescope's KOA database
  // (koak1 or koak2) that koa.night_comments lives in: any of the night's instruments works.
  /** GET /getNightComments: the night's log entries, oldest first */
  get_night_comments(semid: string, utdate: string, instrument: string): Promise<NightComment[]>
  /** POST /addNightComment. A private entry is seen only by its author and admins. */
  add_night_comment(semid: string, utdate: string, instrument: string, comment: string, isPrivate: boolean): Promise<NightComment>
  /** POST /updateNightComment: only the author may edit. isPrivate undefined leaves it as it was. */
  update_night_comment(id: number, instrument: string, comment: string, isPrivate?: boolean): Promise<NightComment>
  /** POST /deleteNightComment: only the author may delete */
  delete_night_comment(id: number, instrument: string): Promise<void>
}

/** What the HTTP client and the mock implement: koa.headers rows exactly as the backend sends them. */
export interface KoaBackend extends Omit<KoaApi, 'get_frames' | 'subscribe_night' | 'get_night_instruments'> {
  get_frames(semid: string, utdate: string, instrument: string, keywords?: string[]): Promise<KoaHeadersRow[]>
  /** /schedule/getSchedule?date=<HST date>&projcode=<project code> */
  get_schedule(hstdate: string, projcode: string): Promise<TelScheduleEntry[]>
  subscribe_night(semid: string, utdate: string, on_event: (event: MetadataEvent) => void): () => void
}

const http_api: KoaBackend = {
  // TODO: needs socket.io-client against path "observing/koa/socket.io": emit
  // join_semid_room(semid, utdate), listen for receive_metadata_event, and
  // leave_semid_room on unsubscribe. Until then the page refreshes by hand.
  live_updates: false,

  async get_session_data(): Promise<SessionData> {
    // TODO: request_session_data is a Socket.IO event with no HTTP route yet. Once wired,
    // emit it with {utdate}. Until then the semid has to come from the URL (?semid=...) or be typed in.
    return { name: '', semids: [], date: '', instruments: Object.keys(INSTRUMENTS) }
  },

  async get_frames(semid, utdate, instrument, keywords) {
    const params: Record<string, string> = { semid, utdate, instrument }
    if (keywords?.length) params.keywords = keywords.join(',')
    const resp = await get<FramesResponse>('/getFrames', params)
    return resp.frames ?? []
  },

  async get_schedule(hstdate, projcode) {
    const rows = await get<unknown>('/getSchedule', { date: hstdate, projcode }, config.schedule_api_base)
    // The schedule service answers errors with 200 and [{"status": "ERROR", "message": ...}]
    const list = Array.isArray(rows) ? rows : [rows]
    const failed = list.find((r) => r && typeof r === 'object' && (r as Record<string, unknown>).status === 'ERROR') as
      Record<string, unknown> | undefined
    if (failed) throw new ApiError(502, `telescope schedule: ${failed.message ?? 'error'}`)
    return list as TelScheduleEntry[]
  },

  async get_comments(semid, utdate, instrument) {
    const resp = await get<CommentsResponse>('/getComments', { semid, utdate, instrument })
    return resp.comments ?? []
  },

  async set_comment(req) {
    return (await post<SetCommentResponse>('/setComment', req)).author_name ?? ''
  },

  subscribe_night() {
    return () => { }
  },

  async get_night_comments(semid, utdate, instrument) {
    const resp = await get<NightCommentsResponse>('/getNightComments', { semid, utdate, instrument })
    return resp.night_comments ?? []
  },

  async add_night_comment(semid, utdate, instrument, comment, isPrivate) {
    return (await post<NightCommentResponse>('/addNightComment', { semid, utdate, instrument, comment, private: isPrivate })).night_comment
  },

  async update_night_comment(id, instrument, comment, isPrivate) {
    return (await post<NightCommentResponse>('/updateNightComment', { id, instrument, comment, private: isPrivate })).night_comment
  },

  async delete_night_comment(id, instrument) {
    await post<StatusResponse>('/deleteNightComment', { id, instrument })
  },
}

const backend: KoaBackend = config.use_mock ? mock_api : http_api

export const koa_api: KoaApi = {
  live_updates: backend.live_updates,
  get_session_data: (utdate) => backend.get_session_data(utdate),
  get_comments: (semid, utdate, instrument) => backend.get_comments(semid, utdate, instrument),
  set_comment: (req) => backend.set_comment(req),
  get_night_comments: (semid, utdate, instrument) => backend.get_night_comments(semid, utdate, instrument),
  add_night_comment: (semid, utdate, instrument, comment, isPrivate) => backend.add_night_comment(semid, utdate, instrument, comment, isPrivate),
  update_night_comment: (id, instrument, comment, isPrivate) => backend.update_night_comment(id, instrument, comment, isPrivate),
  delete_night_comment: (id, instrument) => backend.delete_night_comment(id, instrument),
  get_frames: async (semid, utdate, instrument, keywords) =>
    (await backend.get_frames(semid, utdate, instrument, keywords)).map(normalize_header_row),
  get_night_instruments: async (semid, utdate) => {
    // semid is <semester>_<project code>; the project code may itself hold '_'
    const [semester, ...rest] = semid.split('_')
    const projcode = rest.join('_')
    const night = dayjs.utc(utdate, config.utdate_format, true)
    if (!semester || !projcode || !night.isValid()) return []
    // a UT date belongs to the HST night before it (utdate_to_hstdate in koa_blueprint.py)
    const entries = await backend.get_schedule(night.subtract(1, 'day').format('YYYY-MM-DD'), projcode)
    const names = entries
      .filter((e) => e.Semester === semester)
      .flatMap((e) => String(e.Instrument ?? '').split(/[\s,]+/)) // a ToO can list several
      .map(base_instrument)
      .filter(Boolean)
    return [...new Set(names)]
  },
  subscribe_night: (semid, utdate, on_event) =>
    backend.subscribe_night(semid, utdate, (event) => on_event({ ...event, headers: (event.headers ?? []).map(normalize_header_row) })),
}

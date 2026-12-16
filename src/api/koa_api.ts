// Client for the observing/koa routes. Components import `koa_api`; whether it talks to
// the backend or to the mock is decided once, by VITE_USE_MOCK (config.use_mock).
import { config } from '../config.ts'
import { INSTRUMENTS } from '../instruments.ts'
import { get, post } from './http.ts'
import { mock_api } from './mock/mock_api.ts'
import {
  CommentsResponse, CurrentFramesResponse, HeaderRow, KoaComment, KoaHeadersRow, MetadataEvent,
  NightComment, NightCommentResponse, NightCommentsResponse,
  SessionData, SetCommentRequest, StatusResponse, normalize_header_row,
} from './types.ts'

/** A frame-carrying event after its koa.headers rows have been flattened. */
export interface FramesEvent extends Omit<MetadataEvent, 'headers'> {
  headers: HeaderRow[]
}

export interface KoaApi {
  /** true when subscribe_night actually delivers new frames */
  live_updates: boolean
  /** request_session_data (Socket.IO): observer name, their semids and instruments, tonight's HST date */
  get_session_data(): Promise<SessionData>
  /**
   * GET /getCurrentFrames: koa.headers rows for a program's UT night on one instrument.
   * With keywords (FITS keywords, e.g. keywords_for(instrument)), each row holds only those.
   */
  get_current_frames(semid: string, utdate: string, instrument: string, keywords?: string[]): Promise<HeaderRow[]>
  /** GET /getComments */
  get_comments(semid: string, utdate: string, instrument: string): Promise<KoaComment[]>
  /** POST /setComment: insert or replace the comment on each koaid */
  set_comment(req: SetCommentRequest): Promise<void>
  /** join_semid_room + receive_metadata_event (Socket.IO). Returns the unsubscribe function. */
  subscribe_night(semid: string, utdate: string, on_event: (event: FramesEvent) => void): () => void
  /** GET /getNightComments: the night's log entries, oldest first */
  get_night_comments(semid: string, utdate: string): Promise<NightComment[]>
  /** POST /addNightComment */
  add_night_comment(semid: string, utdate: string, comment: string): Promise<NightComment>
  /** POST /updateNightComment: only the author may edit */
  update_night_comment(id: number, comment: string): Promise<NightComment>
  /** POST /deleteNightComment: only the author may delete */
  delete_night_comment(id: number): Promise<void>
}

/** What the HTTP client and the mock implement: koa.headers rows exactly as the backend sends them. */
export interface KoaBackend extends Omit<KoaApi, 'get_current_frames' | 'subscribe_night'> {
  get_current_frames(semid: string, utdate: string, instrument: string, keywords?: string[]): Promise<KoaHeadersRow[]>
  subscribe_night(semid: string, utdate: string, on_event: (event: MetadataEvent) => void): () => void
}

const http_api: KoaBackend = {
  // TODO: needs socket.io-client against path "observing/koa/socket.io": emit
  // join_semid_room(semid, utdate), listen for receive_metadata_event, and
  // leave_semid_room on unsubscribe. Until then the page refreshes by hand.
  live_updates: false,

  async get_session_data(): Promise<SessionData> {
    // TODO: request_session_data is a Socket.IO event with no HTTP route yet. Until it is
    // wired, the semid has to come from the URL (?semid=...) or be typed in.
    return { name: '', semids: [], date: '', instruments: Object.keys(INSTRUMENTS) }
  },

  async get_current_frames(semid, utdate, instrument, keywords) {
    const params: Record<string, string> = { semid, utdate, instrument }
    if (keywords?.length) params.keywords = keywords.join(',')
    const resp = await get<CurrentFramesResponse>('/getCurrentFrames', params)
    return resp.current_frames ?? []
  },

  async get_comments(semid, utdate, instrument) {
    const resp = await get<CommentsResponse>('/getComments', { semid, utdate, instrument })
    return resp.comments ?? []
  },

  async set_comment(req) {
    await post<StatusResponse>('/setComment', req)
  },

  subscribe_night() {
    return () => { }
  },

  async get_night_comments(semid, utdate) {
    const resp = await get<NightCommentsResponse>('/getNightComments', { semid, utdate })
    return resp.night_comments ?? []
  },

  async add_night_comment(semid, utdate, comment) {
    return (await post<NightCommentResponse>('/addNightComment', { semid, utdate, comment })).night_comment
  },

  async update_night_comment(id, comment) {
    return (await post<NightCommentResponse>('/updateNightComment', { id, comment })).night_comment
  },

  async delete_night_comment(id) {
    await post<StatusResponse>('/deleteNightComment', { id })
  },
}

const backend: KoaBackend = config.use_mock ? mock_api : http_api

export const koa_api: KoaApi = {
  live_updates: backend.live_updates,
  get_session_data: () => backend.get_session_data(),
  get_comments: (semid, utdate, instrument) => backend.get_comments(semid, utdate, instrument),
  set_comment: (req) => backend.set_comment(req),
  get_night_comments: (semid, utdate) => backend.get_night_comments(semid, utdate),
  add_night_comment: (semid, utdate, comment) => backend.add_night_comment(semid, utdate, comment),
  update_night_comment: (id, comment) => backend.update_night_comment(id, comment),
  delete_night_comment: (id) => backend.delete_night_comment(id),
  get_current_frames: async (semid, utdate, instrument, keywords) =>
    (await backend.get_current_frames(semid, utdate, instrument, keywords)).map(normalize_header_row),
  subscribe_night: (semid, utdate, on_event) =>
    backend.subscribe_night(semid, utdate, (event) => on_event({ ...event, headers: (event.headers ?? []).map(normalize_header_row) })),
}

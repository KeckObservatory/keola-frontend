// Client for the observing/koa routes. Components import `koa_api`; whether it talks to
// the backend or to the mock is decided once, by VITE_USE_MOCK (config.use_mock).
import { config } from '../config.ts'
import { INSTRUMENTS } from '../instruments.ts'
import { get, post } from './http.ts'
import { mock_api } from './mock/mock_api.ts'
import {
  CommentsResponse, CurrentFramesResponse, HeaderRow, KoaComment, MetadataEvent,
  SessionData, SetCommentRequest, StatusResponse, normalize_header_row,
} from './types.ts'

export interface KoaApi {
  /** true when subscribe_night actually delivers new frames */
  live_updates: boolean
  /** request_session_data (Socket.IO): observer name, semids, HST date, instruments */
  get_session_data(): Promise<SessionData>
  /** GET /getCurrentFrames: koa.headers rows for a program's UT night on one instrument */
  get_current_frames(semid: string, utdate: string, instrument: string): Promise<HeaderRow[]>
  /** GET /getComments */
  get_comments(semid: string, utdate: string, instrument: string): Promise<KoaComment[]>
  /** POST /setComment: insert or replace the comment on each koaid */
  set_comment(req: SetCommentRequest): Promise<void>
  /** join_semid_room + receive_metadata_event (Socket.IO). Returns the unsubscribe function. */
  subscribe_night(semid: string, utdate: string, on_event: (event: MetadataEvent) => void): () => void
}

const http_api: KoaApi = {
  // TODO: needs socket.io-client against path "observing/koa/socket.io": emit
  // join_semid_room(semid, utdate), listen for receive_metadata_event, and
  // leave_semid_room on unsubscribe. Until then the page refreshes by hand.
  live_updates: false,

  async get_session_data(): Promise<SessionData> {
    // TODO: request_session_data is a Socket.IO event with no HTTP route yet. Until it is
    // wired, the semid has to come from the URL (?semid=...) or be typed in.
    return { name: '', semids: [], date: '', instruments: Object.keys(INSTRUMENTS) }
  },

  async get_current_frames(semid, utdate, instrument) {
    const resp = await get<CurrentFramesResponse>('/getCurrentFrames', { semid, utdate, instrument })
    return (resp.current_frames ?? []).map(normalize_header_row)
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
}

export const koa_api: KoaApi = config.use_mock ? mock_api : http_api

// Mock of the observing/koa backend. Frames are generated (mock_frames.ts), comments
// live in localStorage (mock_store.ts), and a timer plays the KOA watchdog, sending
// receive_metadata_event for tonight's frames as they are "taken".
import dayjs from '../../dayjs_setup.ts'
import { config } from '../../config.ts'
import { INSTRUMENTS } from '../../instruments.ts'
import { KoaHeadersRow, KoaComment, MetadataEvent, NightComment, SessionData, SetCommentRequest, ApiError } from '../types.ts'
import type { KoaBackend } from '../koa_api.ts'
import { generate_night } from './mock_frames.ts'
import {
  claim_night_seed, delete_night_comment_row, find_night_comment, get_cursor, insert_night_comment,
  select_comments, select_night_comments, set_cursor, update_night_comment_row, upsert_comments,
} from './mock_store.ts'

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))
const latency = () => sleep(150 + Math.random() * 250)

/** Semester id prefix for a date: A is Feb-Jul, B is Aug-Jan (January belongs to the previous year's B). */
export const semester_for = (date: dayjs.Dayjs): string => {
  const month = date.month() + 1
  if (month >= 2 && month <= 7) return `${date.year()}A`
  return `${month === 1 ? date.year() - 1 : date.year()}B`
}

// The fake programs and their instruments. Every night has all of them.
const mock_schedule = (): Record<string, string[]> => {
  const sem = semester_for(dayjs.utc())
  return {
    [`${sem}_K123`]: ['HIRES', 'MOSFIRE'],
    [`${sem}_U045`]: ['NIRES', 'KCWI'],
    [`${sem}_ENG`]: ['NIRC2'],
  }
}

const today_utdate = () => dayjs.utc().format('YYYYMMDD')

// The mock's logged-in observer, and someone else whose entries can't be edited
const MOCK_OBSERVER = { obsid: 4242, name: 'Mock Observer' }
const MOCK_OA = { obsid: 1001, name: 'Night Assistant (OA)' }

/** Gives a night that has started an opening entry from the OA, once. */
const seed_night_log = (semid: string, utdate: string) => {
  if (utdate > today_utdate() || !claim_night_seed(semid, utdate)) return
  const opened = dayjs.utc(utdate, 'YYYYMMDD').add(4, 'hour').add(50, 'minute') // 18:50 HST
  insert_night_comment({
    semid, utdate, obsid: MOCK_OA.obsid, author: MOCK_OA.name,
    comment: 'Dome open 18:50 HST. Clear, seeing ~0.7" on the guider, humidity 15%.',
    created: opened.toISOString(),
  })
}

const own_night_comment = (id: number): NightComment => {
  const row = find_night_comment(id)
  if (!row) throw new ApiError(404, `night comment ${id} not found`)
  if (row.obsid !== MOCK_OBSERVER.obsid) throw new ApiError(403, 'only the author may change a night comment')
  return row
}

const nights = new Map<string, KoaHeadersRow[]>()
const night_frames = (semid: string, utdate: string, instrument: string): KoaHeadersRow[] => {
  const key = `${semid}|${utdate}|${instrument}`
  if (!nights.has(key)) nights.set(key, generate_night(semid, utdate, instrument))
  return nights.get(key)!
}

const is_scheduled = (semid: string, instrument: string) =>
  (mock_schedule()[semid] ?? []).includes(instrument)

/** How many of the night's frames exist so far: all of a past night, none of a future one. */
/** What the backend sends when asked for keywords: {KEYWORD: value}, null when the frame lacks it. */
const only_keywords = (row: KoaHeadersRow, keywords: string[]): KoaHeadersRow => {
  const cards = (typeof row.header === 'string' ? JSON.parse(row.header) : row.header) as Record<string, { value?: unknown }>
  const header = Object.fromEntries(keywords.map((k) => [k.toUpperCase(), cards[k.toUpperCase()]?.value ?? null]))
  return { ...row, header: JSON.stringify(header) }
}

const released_count = (semid: string, utdate: string, instrument: string): number => {
  const all = night_frames(semid, utdate, instrument)
  const today = today_utdate()
  if (utdate < today) return all.length
  if (utdate > today) return 0
  let cursor = get_cursor(semid, utdate, instrument)
  if (cursor === undefined) {
    cursor = Math.floor(all.length * config.mock_initial_fraction)
    set_cursor(semid, utdate, instrument, cursor)
  }
  return Math.min(cursor, all.length)
}

const require_fields = (fields: Record<string, unknown>) => {
  const missing = Object.entries(fields).filter(([, v]) => v === undefined || v === null || v === '').map(([k]) => k)
  if (missing.length) throw new ApiError(400, `missing field(s): ${missing.join(', ')}`)
  const utdate = fields.utdate
  if (typeof utdate === 'string' && !/^\d{8}$/.test(utdate)) {
    throw new ApiError(400, `date '${utdate}' must be a UT date in YYYYMMDD format`)
  }
}

export const mock_api: KoaBackend = {
  live_updates: true,

  async get_session_data(): Promise<SessionData> {
    await latency()
    const schedule = mock_schedule()
    return {
      name: MOCK_OBSERVER.name,
      obsid: MOCK_OBSERVER.obsid,
      semids: Object.keys(schedule),
      programs: Object.entries(schedule).map(([semid, instruments]) => ({ semid, instruments })),
      date: dayjs.utc().subtract(1, 'day').format('YYYY-MM-DD'),
      instruments: [...new Set(Object.values(schedule).flat())],
    }
  },

  async get_current_frames(semid, utdate, instrument, keywords): Promise<KoaHeadersRow[]> {
    require_fields({ semid, utdate, instrument })
    await latency()
    if (!INSTRUMENTS[instrument]) throw new ApiError(400, `unknown instrument '${instrument}'`)
    if (!is_scheduled(semid, instrument)) return []
    const rows = night_frames(semid, utdate, instrument).slice(0, released_count(semid, utdate, instrument))
    return keywords?.length ? rows.map((row) => only_keywords(row, keywords)) : rows
  },

  async get_comments(semid, utdate, instrument): Promise<KoaComment[]> {
    require_fields({ semid, utdate, instrument })
    await latency()
    return select_comments(semid, utdate, instrument)
  },

  async set_comment(req: SetCommentRequest): Promise<void> {
    // The backend only checks that comment is present: an empty string clears a comment.
    if (typeof req.comment !== 'string') throw new ApiError(400, 'missing field(s): comment')
    if (!req.koaids?.length) throw new ApiError(400, 'missing field(s): koaids')
    if (typeof req.obsid !== 'number') throw new ApiError(400, 'missing field(s): obsid')
    // what the backend should do: the author must be the logged-in observer
    if (req.obsid !== MOCK_OBSERVER.obsid) throw new ApiError(403, `obsid ${req.obsid} is not the session's observer`)
    require_fields({ instrument: req.instrument, semid: req.semid, utdate: req.utdate })
    await latency()
    upsert_comments(req)
  },

  subscribe_night(semid, utdate, on_event) {
    // The watchdog only sends frames for tonight.
    const timer = setInterval(() => {
      if (utdate !== today_utdate()) return
      ;(mock_schedule()[semid] ?? []).forEach((instrument) => {
        if (Math.random() < 0.4) return
        const all = night_frames(semid, utdate, instrument)
        const cursor = released_count(semid, utdate, instrument)
        if (cursor >= all.length) return
        set_cursor(semid, utdate, instrument, cursor + 1)
        const row = all[cursor]
        const event: MetadataEvent = {
          koaid: row.koaid,
          semid,
          utdate,
          telnr: INSTRUMENTS[instrument]?.telnr,
          instrument,
          headers: [row],
        }
        on_event(event)
      })
    }, config.mock_live_interval_ms)
    return () => clearInterval(timer)
  },

  async get_night_comments(semid, utdate): Promise<NightComment[]> {
    require_fields({ semid, utdate })
    await latency()
    seed_night_log(semid, utdate)
    return select_night_comments(semid, utdate)
  },

  async add_night_comment(semid, utdate, comment): Promise<NightComment> {
    require_fields({ semid, utdate, comment: comment?.trim() })
    await latency()
    return insert_night_comment({
      semid, utdate, obsid: MOCK_OBSERVER.obsid, author: MOCK_OBSERVER.name,
      comment: comment.trim(), created: new Date().toISOString(),
    })
  },

  async update_night_comment(id, comment): Promise<NightComment> {
    require_fields({ id, comment: comment?.trim() })
    await latency()
    own_night_comment(id)
    return update_night_comment_row(id, comment.trim())!
  },

  async delete_night_comment(id): Promise<void> {
    require_fields({ id })
    await latency()
    own_night_comment(id)
    delete_night_comment_row(id)
  },
}

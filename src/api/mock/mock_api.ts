// Mock of the observing/koa backend. Frames are generated (mock_frames.ts), comments
// live in localStorage (mock_store.ts), and a timer plays the KOA watchdog, sending
// receive_metadata_event for tonight's frames as they are "taken".
import dayjs from '../../dayjs_setup.ts'
import { config } from '../../config.ts'
import { INSTRUMENTS } from '../../instruments.ts'
import { KoaHeadersRow, KoaComment, MetadataEvent, SessionData, SetCommentRequest, ApiError } from '../types.ts'
import type { KoaBackend } from '../koa_api.ts'
import { generate_night, MOCK_INSTRUMENTS } from './mock_frames.ts'
import { get_cursor, select_comments, set_cursor, upsert_comments } from './mock_store.ts'

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))
const latency = () => sleep(150 + Math.random() * 250)

/** Semester id prefix for a date: A is Feb-Jul, B is Aug-Jan (January belongs to the previous year's B). */
export const semester_for = (date: dayjs.Dayjs): string => {
  const month = date.month() + 1
  if (month >= 2 && month <= 7) return `${date.year()}A`
  return `${month === 1 ? date.year() - 1 : date.year()}B`
}

// Which fake program uses which instruments. Every night uses the same schedule.
const mock_schedule = (): Record<string, string[]> => {
  const sem = semester_for(dayjs.utc())
  return {
    [`${sem}_K123`]: ['HIRES', 'MOSFIRE'],
    [`${sem}_U045`]: ['NIRES', 'KCWI'],
    [`${sem}_ENG`]: ['NIRC2'],
  }
}

const today_utdate = () => dayjs.utc().format('YYYYMMDD')

const nights = new Map<string, KoaHeadersRow[]>()
const night_frames = (semid: string, utdate: string, instrument: string): KoaHeadersRow[] => {
  const key = `${semid}|${utdate}|${instrument}`
  if (!nights.has(key)) nights.set(key, generate_night(semid, utdate, instrument))
  return nights.get(key)!
}

const is_scheduled = (semid: string, instrument: string) =>
  (mock_schedule()[semid] ?? []).includes(instrument)

/** How many of the night's frames exist so far: all of a past night, none of a future one. */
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
      name: 'Mock Observer',
      semids: Object.keys(schedule),
      date: dayjs.utc().subtract(1, 'day').format('YYYY-MM-DD'),
      instruments: MOCK_INSTRUMENTS,
    }
  },

  async get_current_frames(semid, utdate, instrument): Promise<KoaHeadersRow[]> {
    require_fields({ semid, utdate, instrument })
    await latency()
    if (!INSTRUMENTS[instrument]) throw new ApiError(400, `unknown instrument '${instrument}'`)
    if (!is_scheduled(semid, instrument)) return []
    return night_frames(semid, utdate, instrument).slice(0, released_count(semid, utdate, instrument))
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
}

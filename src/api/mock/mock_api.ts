// Mock of the observing/koa backend. Frames are generated (mock_frames.ts), comments
// live in localStorage (mock_store.ts), and a timer plays the KOA watchdog, sending
// receive_metadata_event for tonight's frames as they are "taken".
import dayjs from '../../dayjs_setup.ts'
import { config } from '../../config.ts'
import { INSTRUMENTS, base_instrument } from '../../instruments.ts'
import {
  KoaHeadersRow, KoaComment, MetadataEvent, NightComment, SessionData, SetCommentRequest, TelScheduleEntry, ApiError,
} from '../types.ts'
import type { KoaBackend } from '../koa_api.ts'
import { generate_night } from './mock_frames.ts'
import {
  claim_comments_seed, claim_night_seed, delete_night_comment_row, find_night_comment, get_cursor,
  insert_comment_as, insert_night_comment, upgrade_mock_data,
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

const today_utdate = () => dayjs.utc().format('YYYYMMDD')

// The fake programs, one instrument each, by telescope. Each night has one from each list,
// taken in turn, so neighbouring nights have different programs and each comes back every
// third night.
const KECK1_PROGRAMS: [string, string][] = [['K123', 'HIRESr'], ['C210', 'MOSFIRE'], ['Y301', 'HIRESr']]
const KECK2_PROGRAMS: [string, string][] = [['U045', 'KCWI'], ['N087', 'NIRES'], ['H155', 'KCWI']]

/**
 * The fake telescope schedule for the HST night before a UT date: semid → scheduled
 * instrument names (as telSchedule spells them). Two science programs a night, rotating
 * (see KECK1_PROGRAMS), so a past night lists other semids than tonight and an old link can
 * name a program that wasn't scheduled. ENG is on every night, with two instruments, as
 * engineering programs often have.
 */
const mock_night_schedule = (utdate: string): Record<string, string[]> => {
  const night = dayjs.utc(utdate, 'YYYYMMDD').subtract(1, 'day')
  const sem = semester_for(night)
  const n = Math.floor(night.valueOf() / 86_400_000) // days since 1970: the same night always gets the same programs
  const [k1, k1Inst] = KECK1_PROGRAMS[n % 3]
  const [k2, k2Inst] = KECK2_PROGRAMS[(n + 1) % 3]
  return {
    [`${sem}_${k1}`]: [k1Inst],
    [`${sem}_${k2}`]: [k2Inst],
    [`${sem}_ENG`]: ['NIRC2-NGS', 'KCWI'],
  }
}

/** A program's instruments on a night, as base names. */
const mock_instruments = (semid: string, utdate: string): string[] =>
  (mock_night_schedule(utdate)[semid] ?? []).map(base_instrument)

// The mock's logged-in observer, and someone else whose entries can't be edited
// name: the session's (the page header); last_first: stored with frame comments and night log entries
const MOCK_OBSERVER = { obsid: 4242, name: 'Mock Observer', last_first: 'Observer, Mock' }
const MOCK_OA = { obsid: 1001, name: 'Leilani Kahananui', last_first: 'Kahananui, Leilani' }

// The mock observer isn't an admin, so others' private comments never reach the page.
// (Pass undefined as the viewer to see what an admin would.)
const VIEWER = MOCK_OBSERVER.obsid

/**
 * Gives a night that has started an opening entry from the OA, once, and a private OA note
 * the mock observer must never see.
 */
const seed_night_log = (semid: string, utdate: string) => {
  if (utdate > today_utdate() || !claim_night_seed(semid, utdate)) return
  const opened = dayjs.utc(utdate, 'YYYYMMDD').add(4, 'hour').add(50, 'minute') // 18:50 HST
  insert_night_comment({
    semid, utdate, obsid: MOCK_OA.obsid, author: MOCK_OA.last_first,
    comment: 'Dome open 18:50 HST. Clear, seeing ~0.7" on the guider, humidity 15%.',
    private: false, created: opened.toISOString(),
  })
  insert_night_comment({
    semid, utdate, obsid: MOCK_OA.obsid, author: MOCK_OA.last_first,
    comment: 'PRIVATE OA NOTE: should never show for the mock observer.',
    private: true, created: opened.add(5, 'minute').toISOString(),
  })
}

/** Gives a program-night-instrument's frames a public and a private comment by the OA, once. */
const seed_frame_comments = (semid: string, utdate: string, instrument: string) => {
  const taken = night_frames(semid, utdate, instrument).slice(0, released_count(semid, utdate, instrument))
  if (taken.length < 3 || !claim_comments_seed(semid, utdate, instrument)) return
  const base = { semid, utdate, instrument, obsid: MOCK_OA.obsid, author_name: MOCK_OA.last_first }
  insert_comment_as({ ...base, koaid: taken[1].koaid, comment: 'Guider lost lock mid-exposure.', private: false })
  insert_comment_as({ ...base, koaid: taken[2].koaid, comment: 'PRIVATE OA NOTE: should never show.', private: true })
}

/** Like the backend's require_live_night: only today's UT date can be commented on. */
const require_live_night = (utdate: string) => {
  if (utdate !== today_utdate()) throw new ApiError(403, `UT ${utdate} is not the live night`)
}

const require_boolean = (value: unknown, name: string) => {
  if (value !== undefined && typeof value !== 'boolean') throw new ApiError(400, `${name} must be true or false`)
}

const own_night_comment = (id: number): NightComment => {
  const row = find_night_comment(id)
  if (!row) throw new ApiError(404, `night comment ${id} not found`)
  if (row.obsid !== MOCK_OBSERVER.obsid) {
    // like the backend: someone else's private entry doesn't exist, as far as you know
    if (row.private) throw new ApiError(404, `night comment ${id} not found`)
    throw new ApiError(403, 'only the author may change a night comment')
  }
  return row
}

// mock data stored by an older version of this file is cleared, so the seeds match the code
if (upgrade_mock_data()) console.info('KeOLA mock: cleared mock data from an older version')

const nights = new Map<string, KoaHeadersRow[]>()
const night_frames = (semid: string, utdate: string, instrument: string): KoaHeadersRow[] => {
  const key = `${semid}|${utdate}|${instrument}`
  if (!nights.has(key)) nights.set(key, generate_night(semid, utdate, instrument))
  return nights.get(key)!
}

const is_scheduled = (semid: string, utdate: string, instrument: string) =>
  mock_instruments(semid, utdate).includes(instrument)

/** What the backend sends when asked for keywords: {KEYWORD: value}, null when the frame lacks it. */
const only_keywords = (row: KoaHeadersRow, keywords: string[]): KoaHeadersRow => {
  const cards = (typeof row.header === 'string' ? JSON.parse(row.header) : row.header) as Record<string, { value?: unknown }>
  const header = Object.fromEntries(keywords.map((k) => [k.toUpperCase(), cards[k.toUpperCase()]?.value ?? null]))
  return { ...row, header: JSON.stringify(header) }
}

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

/** Like the backend (instrument_telnr): an instrument on neither telescope is a 400. */
const require_known_instrument = (instrument: string) => {
  if (!INSTRUMENTS[instrument]) throw new ApiError(400, `unknown instrument '${instrument}'`)
}

export const mock_api: KoaBackend = {
  live_updates: true,

  // The mock observer may open every program on the fake schedule.
  async get_session_data(utdate = today_utdate()): Promise<SessionData> {
    require_fields({ utdate })
    await latency()
    const semids = Object.keys(mock_night_schedule(utdate))
    const programs = semids.map((semid) => ({ semid, instruments: mock_instruments(semid, utdate) }))
    return {
      name: MOCK_OBSERVER.name,
      obsid: MOCK_OBSERVER.obsid,
      semids,
      programs,
      date: dayjs.utc(utdate, 'YYYYMMDD').subtract(1, 'day').format('YYYY-MM-DD'),
      instruments: [...new Set(programs.flatMap((p) => p.instruments))],
    }
  },

  async get_frames(semid, utdate, instrument, keywords): Promise<KoaHeadersRow[]> {
    require_fields({ semid, utdate, instrument })
    await latency()
    if (!INSTRUMENTS[instrument]) throw new ApiError(400, `unknown instrument '${instrument}'`)
    if (!is_scheduled(semid, utdate, instrument)) return []
    const rows = night_frames(semid, utdate, instrument).slice(0, released_count(semid, utdate, instrument))
    return keywords?.length ? rows.map((row) => only_keywords(row, keywords)) : rows
  },

  async get_comments(semid, utdate, instrument): Promise<KoaComment[]> {
    require_fields({ semid, utdate, instrument })
    await latency()
    seed_frame_comments(semid, utdate, instrument)
    return select_comments(semid, utdate, instrument, VIEWER)
  },

  async set_comment(req: SetCommentRequest): Promise<string> {
    // The backend only checks that comment is present: an empty string clears a comment.
    if (typeof req.comment !== 'string') throw new ApiError(400, 'missing field(s): comment')
    if (!req.koaids?.length) throw new ApiError(400, 'missing field(s): koaids')
    if (typeof req.obsid !== 'number') throw new ApiError(400, 'missing field(s): obsid')
    // what the backend should do: the author must be the logged-in observer
    if (req.obsid !== MOCK_OBSERVER.obsid) throw new ApiError(403, `obsid ${req.obsid} is not the session's observer`)
    require_fields({ instrument: req.instrument, semid: req.semid, utdate: req.utdate })
    require_boolean(req.private, 'private')
    require_live_night(req.utdate)
    await latency()
    const author_name = req.comment.trim() ? MOCK_OBSERVER.last_first : ''
    upsert_comments({ ...req, private: req.private ?? false }, author_name)
    return author_name
  },

  async get_schedule(hstdate, projcode): Promise<TelScheduleEntry[]> {
    await latency()
    const utdate = dayjs.utc(hstdate, 'YYYY-MM-DD').add(1, 'day').format('YYYYMMDD')
    return Object.entries(mock_night_schedule(utdate))
      .filter(([semid]) => semid.split('_').slice(1).join('_') === projcode)
      .flatMap(([semid, instruments]) => instruments.map((Instrument) => ({
        Date: hstdate,
        TelNr: INSTRUMENTS[base_instrument(Instrument)]?.telnr ?? 1,
        Semester: semid.split('_')[0],
        ProjCode: projcode,
        Instrument,
        ObsType: 'Classical',
      })))
  },

  subscribe_night(semid, utdate, on_event) {
    // The watchdog only sends frames for tonight.
    const timer = setInterval(() => {
      if (utdate !== today_utdate()) return
      mock_instruments(semid, utdate).forEach((instrument) => {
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

  async get_night_comments(semid, utdate, instrument): Promise<NightComment[]> {
    require_fields({ semid, utdate, instrument })
    require_known_instrument(instrument)
    await latency()
    seed_night_log(semid, utdate)
    return select_night_comments(semid, utdate, VIEWER)
  },

  async add_night_comment(semid, utdate, instrument, comment, isPrivate): Promise<NightComment> {
    require_fields({ semid, utdate, instrument, comment: comment?.trim() })
    require_known_instrument(instrument)
    require_boolean(isPrivate, 'private')
    require_live_night(utdate)
    await latency()
    return insert_night_comment({
      semid, utdate, obsid: MOCK_OBSERVER.obsid, author: MOCK_OBSERVER.last_first,
      comment: comment.trim(), private: isPrivate ?? false, created: new Date().toISOString(),
    })
  },

  async update_night_comment(id, instrument, comment, isPrivate): Promise<NightComment> {
    require_fields({ id, instrument, comment: comment?.trim() })
    require_known_instrument(instrument)
    require_boolean(isPrivate, 'private')
    await latency()
    require_live_night(own_night_comment(id).utdate)
    return update_night_comment_row(id, comment.trim(), isPrivate)!
  },

  async delete_night_comment(id, instrument): Promise<void> {
    require_fields({ id, instrument })
    require_known_instrument(instrument)
    await latency()
    require_live_night(own_night_comment(id).utdate)
    delete_night_comment_row(id)
  },
}

// localStorage stand-ins for the koa.comments table and for the mock watchdog's progress.
import { KoaComment, NightComment, SetCommentRequest } from '../types.ts'

const COMMENTS_KEY = 'keola_mock_comments'   // { [koaid]: KoaComment }, mirrors koa.comments
const CURSOR_KEY = 'keola_mock_cursors'      // { ["semid|utdate|instrument"]: frames released so far }

const read_json = <T>(key: string, fallback: T): T => {
  try {
    const raw = localStorage.getItem(key)
    return raw ? JSON.parse(raw) as T : fallback
  } catch (e) {
    console.error(`could not read ${key} from localStorage`, e)
    return fallback
  }
}

// Lets setItem errors (quota exceeded) propagate: a failed save must show as a failed comment.
const write_json = (key: string, value: unknown) => localStorage.setItem(key, JSON.stringify(value))

/** SELECT * FROM koa.comments WHERE semid=%s AND utdate=%s AND instrument=%s */
export const select_comments = (semid: string, utdate: string, instrument: string): KoaComment[] =>
  Object.values(read_json<Record<string, KoaComment>>(COMMENTS_KEY, {}))
    .filter((c) => c.semid === semid && c.utdate === utdate && c.instrument === instrument)

/** INSERT ... ON DUPLICATE KEY UPDATE comment=%s, once per koaid (unique key on koaid) */
export const upsert_comments = (req: SetCommentRequest) => {
  const all = read_json<Record<string, KoaComment>>(COMMENTS_KEY, {})
  const now = new Date().toISOString()
  req.koaids.forEach((koaid) => {
    const existing = all[koaid]
    all[koaid] = existing
      ? { ...existing, comment: req.comment, obsid: req.obsid, last_mod: now }
      : { koaid, semid: req.semid, utdate: req.utdate, instrument: req.instrument, comment: req.comment, obsid: req.obsid, created: now, last_mod: now }
  })
  write_json(COMMENTS_KEY, all)
}

const cursor_key = (semid: string, utdate: string, instrument: string) => `${semid}|${utdate}|${instrument}`

export const get_cursor = (semid: string, utdate: string, instrument: string): number | undefined =>
  read_json<Record<string, number>>(CURSOR_KEY, {})[cursor_key(semid, utdate, instrument)]

export const set_cursor = (semid: string, utdate: string, instrument: string, value: number) => {
  const all = read_json<Record<string, number>>(CURSOR_KEY, {})
  all[cursor_key(semid, utdate, instrument)] = value
  write_json(CURSOR_KEY, all)
}

export const clear_mock_data = () => {
  localStorage.removeItem(COMMENTS_KEY)
  localStorage.removeItem(CURSOR_KEY)
  localStorage.removeItem(NIGHT_COMMENTS_KEY)
  localStorage.removeItem(NIGHT_SEEDED_KEY)
}

// ---- koa.night_comments ----
const NIGHT_COMMENTS_KEY = 'keola_mock_night_comments'   // NightComment[], mirrors koa.night_comments
const NIGHT_SEEDED_KEY = 'keola_mock_night_seeded'       // ["semid|utdate"] nights already given a seed entry

export const select_night_comments = (semid: string, utdate: string): NightComment[] =>
  read_json<NightComment[]>(NIGHT_COMMENTS_KEY, [])
    .filter((c) => c.semid === semid && c.utdate === utdate)
    .sort((a, b) => a.created.localeCompare(b.created) || a.id - b.id)

export const find_night_comment = (id: number): NightComment | undefined =>
  read_json<NightComment[]>(NIGHT_COMMENTS_KEY, []).find((c) => c.id === id)

export const insert_night_comment = (row: Omit<NightComment, 'id' | 'last_mod'> & { last_mod?: string }): NightComment => {
  const all = read_json<NightComment[]>(NIGHT_COMMENTS_KEY, [])
  const id = all.reduce((max, c) => Math.max(max, c.id), 0) + 1
  const inserted: NightComment = { ...row, id, last_mod: row.last_mod ?? row.created }
  write_json(NIGHT_COMMENTS_KEY, [...all, inserted])
  return inserted
}

export const update_night_comment_row = (id: number, comment: string): NightComment | undefined => {
  const all = read_json<NightComment[]>(NIGHT_COMMENTS_KEY, [])
  const idx = all.findIndex((c) => c.id === id)
  if (idx < 0) return undefined
  all[idx] = { ...all[idx], comment, last_mod: new Date().toISOString() }
  write_json(NIGHT_COMMENTS_KEY, all)
  return all[idx]
}

export const delete_night_comment_row = (id: number) =>
  write_json(NIGHT_COMMENTS_KEY, read_json<NightComment[]>(NIGHT_COMMENTS_KEY, []).filter((c) => c.id !== id))

/** True the first time it is asked about a night, so the mock seeds each night once. */
export const claim_night_seed = (semid: string, utdate: string): boolean => {
  const seeded = read_json<string[]>(NIGHT_SEEDED_KEY, [])
  const key = `${semid}|${utdate}`
  if (seeded.includes(key)) return false
  write_json(NIGHT_SEEDED_KEY, [...seeded, key])
  return true
}

// localStorage stand-ins for the koa.comments table and for the mock watchdog's progress.
import { KoaComment, SetCommentRequest } from '../types.ts'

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
      ? { ...existing, comment: req.comment, last_mod: now }
      : { koaid, semid: req.semid, utdate: req.utdate, instrument: req.instrument, comment: req.comment, created: now, last_mod: now }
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
}

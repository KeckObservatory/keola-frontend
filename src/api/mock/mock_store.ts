// localStorage stand-ins for the koa.comments table and for the mock watchdog's progress.
import { KoaComment, NightComment, SetCommentRequest } from '../types.ts'

// { ["koaid|obsid"]: KoaComment }, mirrors koa.comments (one comment per observer per frame).
// v2: comments were keyed by koaid alone before private comments.
const COMMENTS_KEY = 'keola_mock_comments_v2'
const COMMENTS_SEEDED_KEY = 'keola_mock_comments_seeded' // ["semid|utdate|instrument"] given others' comments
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

/**
 * SELECT * FROM koa.comments WHERE semid=%s AND utdate=%s AND instrument=%s
 * AND (private=0 OR obsid=<viewer>); viewer undefined (an admin) sees them all.
 */
export const select_comments = (semid: string, utdate: string, instrument: string, viewer?: number): KoaComment[] =>
  Object.values(read_json<Record<string, KoaComment>>(COMMENTS_KEY, {}))
    .filter((c) => c.semid === semid && c.utdate === utdate && c.instrument === instrument)
    .filter((c) => viewer === undefined || !c.private || c.obsid === viewer)

/**
 * INSERT ... ON DUPLICATE KEY UPDATE comment=%s, private=%s (unique on koaid + obsid), or
 * DELETE the author's comment when the text is empty.
 */
export const upsert_comments = (req: SetCommentRequest, author_name: string) => {
  const all = read_json<Record<string, KoaComment>>(COMMENTS_KEY, {})
  const now = new Date().toISOString()
  req.koaids.forEach((koaid) => {
    const key = `${koaid}|${req.obsid}`
    if (!req.comment.trim()) {
      delete all[key]
      return
    }
    const existing = all[key]
    all[key] = existing
      ? { ...existing, comment: req.comment, author_name, private: req.private, last_mod: now }
      : {
        koaid, semid: req.semid, utdate: req.utdate, instrument: req.instrument,
        comment: req.comment, obsid: req.obsid, author_name, private: req.private, created: now, last_mod: now,
      }
  })
  write_json(COMMENTS_KEY, all)
}

/** Stores a comment as another observer would have written it (the mock's seed data). */
export const insert_comment_as = (comment: KoaComment) => {
  const all = read_json<Record<string, KoaComment>>(COMMENTS_KEY, {})
  all[`${comment.koaid}|${comment.obsid}`] = comment
  write_json(COMMENTS_KEY, all)
}

/** True the first time it is asked about a program-night-instrument, so the mock seeds each once. */
export const claim_comments_seed = (semid: string, utdate: string, instrument: string): boolean => {
  const seeded = read_json<string[]>(COMMENTS_SEEDED_KEY, [])
  const key = `${semid}|${utdate}|${instrument}`
  if (seeded.includes(key)) return false
  write_json(COMMENTS_SEEDED_KEY, [...seeded, key])
  return true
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
  localStorage.removeItem(COMMENTS_SEEDED_KEY)
  localStorage.removeItem(CURSOR_KEY)
  localStorage.removeItem(NIGHT_COMMENTS_KEY)
  localStorage.removeItem(NIGHT_SEEDED_KEY)
}

// Raise this when the mock's stored or seeded data changes shape (a new field, a new name
// format): a browser holding an older version has its mock data cleared and re-seeded.
//   2: author_name on frame comments, "Last, First" night log authors
const MOCK_DATA_VERSION = 2
const VERSION_KEY = 'keola_mock_data_version'

/** Clears mock data stored by an older version of the mock. Returns true if it did. */
export const upgrade_mock_data = (): boolean => {
  if (read_json<number>(VERSION_KEY, 0) === MOCK_DATA_VERSION) return false
  clear_mock_data()
  localStorage.removeItem('keola_mock_comments') // before private comments
  write_json(VERSION_KEY, MOCK_DATA_VERSION)
  return true
}

// ---- koa.night_comments ----
const NIGHT_COMMENTS_KEY = 'keola_mock_night_comments'   // NightComment[], mirrors koa.night_comments
const NIGHT_SEEDED_KEY = 'keola_mock_night_seeded'       // ["semid|utdate"] nights already given a seed entry

/** Like select_comments: viewer undefined (an admin) also sees everyone's private entries. */
export const select_night_comments = (semid: string, utdate: string, viewer?: number): NightComment[] =>
  read_json<NightComment[]>(NIGHT_COMMENTS_KEY, [])
    .filter((c) => c.semid === semid && c.utdate === utdate)
    .filter((c) => viewer === undefined || !c.private || c.obsid === viewer)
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

/** private undefined leaves it as it was, like the backend */
export const update_night_comment_row = (id: number, comment: string, isPrivate?: boolean): NightComment | undefined => {
  const all = read_json<NightComment[]>(NIGHT_COMMENTS_KEY, [])
  const idx = all.findIndex((c) => c.id === id)
  if (idx < 0) return undefined
  all[idx] = { ...all[idx], comment, private: isPrivate ?? all[idx].private ?? false, last_mod: new Date().toISOString() }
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

import React from 'react'
import { koa_api } from '../api/koa_api.ts'
import { NightComment } from '../api/types.ts'
import { config } from '../config.ts'
import dayjs from '../dayjs_setup.ts'

export interface NightComments {
  entries: NightComment[]   // oldest first
  loading: boolean
  error?: string
  reload: () => void
  /** a private entry is seen only by its author and admins */
  add: (comment: string, isPrivate: boolean) => Promise<void>
  update: (id: number, comment: string, isPrivate: boolean) => Promise<void>
  remove: (id: number) => Promise<void>
}

const by_created = (a: NightComment, b: NightComment) => a.created.localeCompare(b.created) || a.id - b.id

// The page only lets tonight's log change; this keeps any other caller to that too.
const require_tonight = (utdate: string) => {
  if (utdate !== dayjs.utc().format(config.utdate_format)) throw new Error("only tonight's log can be changed")
}

const require_instrument = (instrument: string | undefined): string => {
  if (!instrument) throw new Error('the program has no instrument on the schedule this night')
  return instrument
}

/**
 * The log entries for one program-night (koa.night_comments). Rejected saves throw to the
 * caller. instrument is one of the night's instruments: the backend uses it to pick the
 * telescope's KOA database, so without one nothing is loaded.
 */
export const useNightComments = (semid: string | undefined, utdate: string, instrument: string | undefined, reloadKey = 0): NightComments => {
  const [entries, setEntries] = React.useState<NightComment[]>([])
  const [loading, setLoading] = React.useState(false)
  const [error, setError] = React.useState<string>()
  const [reloadCount, setReloadCount] = React.useState(0)

  React.useEffect(() => {
    setEntries([])
    setError(undefined)
    if (!semid || !instrument) return
    let cancelled = false
    setLoading(true)
    koa_api.get_night_comments(semid, utdate, instrument)
      .then((rows) => { if (!cancelled) setEntries([...rows].sort(by_created)) })
      .catch((e) => { if (!cancelled) setError(e instanceof Error ? e.message : String(e)) })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [semid, utdate, instrument, reloadKey, reloadCount])

  const add = React.useCallback(async (comment: string, isPrivate: boolean) => {
    if (!semid) throw new Error('no program selected')
    require_tonight(utdate)
    const row = await koa_api.add_night_comment(semid, utdate, require_instrument(instrument), comment, isPrivate)
    setEntries((prev) => [...prev, row].sort(by_created))
  }, [semid, utdate, instrument])

  const update = React.useCallback(async (id: number, comment: string, isPrivate: boolean) => {
    require_tonight(utdate)
    const row = await koa_api.update_night_comment(id, require_instrument(instrument), comment, isPrivate)
    setEntries((prev) => prev.map((e) => (e.id === id ? row : e)))
  }, [utdate, instrument])

  const remove = React.useCallback(async (id: number) => {
    require_tonight(utdate)
    await koa_api.delete_night_comment(id, require_instrument(instrument))
    setEntries((prev) => prev.filter((e) => e.id !== id))
  }, [utdate, instrument])

  const reload = React.useCallback(() => setReloadCount((n) => n + 1), [])

  return { entries, loading, error, reload, add, update, remove }
}

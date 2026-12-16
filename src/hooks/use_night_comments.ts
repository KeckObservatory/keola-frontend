import React from 'react'
import { koa_api } from '../api/koa_api.ts'
import { NightComment } from '../api/types.ts'

export interface NightComments {
  entries: NightComment[]   // oldest first
  loading: boolean
  error?: string
  reload: () => void
  add: (comment: string) => Promise<void>
  update: (id: number, comment: string) => Promise<void>
  remove: (id: number) => Promise<void>
}

const by_created = (a: NightComment, b: NightComment) => a.created.localeCompare(b.created) || a.id - b.id

/** The log entries for one program-night (koa.night_comments). Rejected saves throw to the caller. */
export const useNightComments = (semid: string | undefined, utdate: string, reloadKey = 0): NightComments => {
  const [entries, setEntries] = React.useState<NightComment[]>([])
  const [loading, setLoading] = React.useState(false)
  const [error, setError] = React.useState<string>()
  const [reloadCount, setReloadCount] = React.useState(0)

  React.useEffect(() => {
    setEntries([])
    if (!semid) return
    let cancelled = false
    setLoading(true)
    setError(undefined)
    koa_api.get_night_comments(semid, utdate)
      .then((rows) => { if (!cancelled) setEntries([...rows].sort(by_created)) })
      .catch((e) => { if (!cancelled) setError(e instanceof Error ? e.message : String(e)) })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [semid, utdate, reloadKey, reloadCount])

  const add = React.useCallback(async (comment: string) => {
    if (!semid) throw new Error('no program selected')
    const row = await koa_api.add_night_comment(semid, utdate, comment)
    setEntries((prev) => [...prev, row].sort(by_created))
  }, [semid, utdate])

  const update = React.useCallback(async (id: number, comment: string) => {
    const row = await koa_api.update_night_comment(id, comment)
    setEntries((prev) => prev.map((e) => (e.id === id ? row : e)))
  }, [])

  const remove = React.useCallback(async (id: number) => {
    await koa_api.delete_night_comment(id)
    setEntries((prev) => prev.filter((e) => e.id !== id))
  }, [])

  const reload = React.useCallback(() => setReloadCount((n) => n + 1), [])

  return { entries, loading, error, reload, add, update, remove }
}

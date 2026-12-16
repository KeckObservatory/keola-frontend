import React from 'react'
import { FramesEvent, koa_api } from '../api/koa_api.ts'
import { HeaderRow, KoaComment } from '../api/types.ts'
import { keywords_for } from '../instruments.ts'
import { config } from '../config.ts'
import dayjs from '../dayjs_setup.ts'

export interface NightLog {
  /** frames per instrument, in the order the backend returned them */
  frames: Record<string, HeaderRow[]>
  /** comments keyed by koaid */
  comments: Record<string, KoaComment>
  loading: boolean
  error?: string
  /** koaids that arrived through a live event since the night was loaded */
  newKoaids: Set<string>
  reload: () => void
  /** setComment, then update the local copy so every table shows it */
  saveComment: (instrument: string, koaids: string[], comment: string) => Promise<void>
}

const instrument_of_event = (event: FramesEvent, known: string[]): string | undefined => {
  if (event.instrument) return event.instrument
  const fromHeader = event.headers[0]?.instrume
  if (typeof fromHeader === 'string') {
    return known.find((inst) => fromHeader.toUpperCase().startsWith(inst)) ?? fromHeader.toUpperCase()
  }
  return undefined
}

/** Loads every instrument's frames and comments for one program on one UT night,
 *  and keeps them current from the live metadata events. */
export const useNightLog = (semid: string | undefined, utdate: string, instruments: string[], obsid?: number): NightLog => {
  const [frames, setFrames] = React.useState<Record<string, HeaderRow[]>>({})
  const [comments, setComments] = React.useState<Record<string, KoaComment>>({})
  const [loading, setLoading] = React.useState(false)
  const [error, setError] = React.useState<string>()
  const [newKoaids, setNewKoaids] = React.useState<Set<string>>(new Set())
  const [reloadCount, setReloadCount] = React.useState(0)
  const instrumentsKey = instruments.join(',')

  React.useEffect(() => {
    if (!semid || !instruments.length) {
      setFrames({})
      setComments({})
      return
    }
    let cancelled = false
    setLoading(true)
    setError(undefined)
    setNewKoaids(new Set())

    const load = async () => {
      const results = await Promise.allSettled(instruments.map(async (instrument) => {
        const [rows, cmts] = await Promise.all([
          koa_api.get_frames(semid, utdate, instrument, keywords_for(instrument)),
          koa_api.get_comments(semid, utdate, instrument),
        ])
        return { instrument, rows, cmts }
      }))
      if (cancelled) return
      const nextFrames: Record<string, HeaderRow[]> = {}
      const nextComments: Record<string, KoaComment> = {}
      const errors: string[] = []
      results.forEach((result, idx) => {
        if (result.status === 'rejected') {
          errors.push(`${instruments[idx]}: ${result.reason?.message ?? result.reason}`)
          return
        }
        nextFrames[result.value.instrument] = result.value.rows
        result.value.cmts.forEach((c) => { nextComments[c.koaid] = c })
      })
      setFrames(nextFrames)
      setComments(nextComments)
      setError(errors.length ? errors.join('\n') : undefined)
      setLoading(false)
    }
    load()
    return () => { cancelled = true }
    // instruments is tracked through instrumentsKey, so a new array with the same names doesn't reload
  }, [semid, utdate, instrumentsKey, reloadCount])

  React.useEffect(() => {
    if (!semid) return
    return koa_api.subscribe_night(semid, utdate, (event) => {
      if (event.semid !== semid || event.utdate !== utdate || !event.headers.length) return
      const instrument = instrument_of_event(event, instruments)
      if (!instrument) return
      setFrames((prev) => {
        const current = prev[instrument] ?? []
        const known = new Set(current.map((row) => row.koaid))
        const added = event.headers.filter((row) => !known.has(row.koaid))
        return added.length ? { ...prev, [instrument]: [...current, ...added] } : prev
      })
      setNewKoaids((prev) => new Set([...prev, ...event.headers.map((row) => row.koaid)]))
    })
  }, [semid, utdate, instrumentsKey])

  const saveComment = React.useCallback(async (instrument: string, koaids: string[], comment: string) => {
    if (!semid) throw new Error('no program selected')
    // the page only shows comment fields tonight; this keeps any other caller to that too
    if (utdate !== dayjs.utc().format(config.utdate_format)) throw new Error('only tonight\'s frames can be commented on')
    if (obsid === undefined) throw new Error('your observer id is not known yet (the session has not loaded)')
    await koa_api.set_comment({ comment, obsid, koaids, instrument, semid, utdate })
    setComments((prev) => {
      const next = { ...prev }
      koaids.forEach((koaid) => {
        next[koaid] = { ...(prev[koaid] ?? { koaid, semid, utdate, instrument }), comment, obsid }
      })
      return next
    })
  }, [semid, utdate, obsid])

  const reload = React.useCallback(() => setReloadCount((n) => n + 1), [])

  return { frames, comments, loading, error, newKoaids, reload, saveComment }
}

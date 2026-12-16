import React from 'react'
import { koa_api } from '../api/koa_api.ts'

export interface NightInstruments {
  /** base instrument names, in schedule order; empty until loaded or when not scheduled */
  instruments: string[]
  /** false until the schedule has answered for this semid and night */
  ready: boolean
  error?: string
}

/**
 * The instruments a program used on a UT night, from the telescope schedule. When the
 * schedule lists none (or can't be reached), fallback is used instead: tonight, the
 * session already knows the observer's programs and their instruments.
 */
export const useNightInstruments = (semid: string | undefined, utdate: string, fallback: string[] = []): NightInstruments => {
  const [scheduled, setScheduled] = React.useState<string[]>([])
  const [ready, setReady] = React.useState(false)
  const [error, setError] = React.useState<string>()

  React.useEffect(() => {
    setScheduled([])
    setReady(false)
    setError(undefined)
    if (!semid) return
    let cancelled = false
    koa_api.get_night_instruments(semid, utdate)
      .then((names) => { if (!cancelled) setScheduled(names) })
      .catch((e) => { if (!cancelled) setError(e instanceof Error ? e.message : String(e)) })
      .finally(() => { if (!cancelled) setReady(true) })
    return () => { cancelled = true }
  }, [semid, utdate])

  const fallbackKey = fallback.join(',')
  const instruments = React.useMemo(
    () => (scheduled.length ? scheduled : fallback),
    // fallback is tracked through fallbackKey, so a new array with the same names is the same list
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [scheduled, fallbackKey],
  )
  return { instruments, ready, error }
}

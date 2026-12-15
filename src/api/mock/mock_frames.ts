// Fake koa.headers rows, shaped like the real table: a koaid column (no ".fits") and a
// header column holding {FITS keyword: {value, comment}} as JSON. A night is generated from a seed made of semid, UT date and
// instrument, so the same night always gives the same frames (and comments saved
// against their koaids keep matching up after a reload).
import dayjs from '../../dayjs_setup.ts'
import { HeaderValue, KoaHeaderCard, KoaHeadersRow } from '../types.ts'

type Rng = () => number

const hash_string = (s: string): number => {
  let h = 1779033703 ^ s.length
  for (let i = 0; i < s.length; i++) {
    h = Math.imul(h ^ s.charCodeAt(i), 3432918353)
    h = (h << 13) | (h >>> 19)
  }
  return h >>> 0
}

// mulberry32
const make_rng = (seed: number): Rng => () => {
  seed = (seed + 0x6d2b79f5) | 0
  let t = seed
  t = Math.imul(t ^ (t >>> 15), t | 1)
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}

const pick = <T>(rng: Rng, items: readonly T[]): T => items[Math.floor(rng() * items.length)]
const int_between = (rng: Rng, lo: number, hi: number) => lo + Math.floor(rng() * (hi - lo + 1))
const round = (x: number, decimals: number) => Number(x.toFixed(decimals))

interface Target { name: string, ra_deg: number, dec_deg: number }

const TARGETS: Target[] = [
  { name: 'NGC 1068', ra_deg: 40.6696, dec_deg: -0.0133 },
  { name: 'M87', ra_deg: 187.7059, dec_deg: 12.3911 },
  { name: 'HD 189733', ra_deg: 300.1821, dec_deg: 22.7098 },
  { name: 'GJ 1214', ra_deg: 258.8289, dec_deg: 4.9639 },
  { name: 'HR 8799', ra_deg: 346.8696, dec_deg: 21.1343 },
  { name: 'TOI-700', ra_deg: 97.0961, dec_deg: -65.5786 },
  { name: 'Kepler-62', ra_deg: 283.2125, dec_deg: 45.3497 },
  { name: 'SN 2026abc', ra_deg: 152.4417, dec_deg: 33.0711 },
  { name: 'J1342+0928', ra_deg: 205.5333, dec_deg: 9.4775 },
  { name: 'IC 342', ra_deg: 56.7021, dec_deg: 68.0961 },
  { name: 'Orion KL', ra_deg: 83.8092, dec_deg: -5.3725 },
  { name: 'Abell 2218', ra_deg: 248.9542, dec_deg: 66.2125 },
  { name: 'COSMOS-12807', ra_deg: 150.1208, dec_deg: 2.2058 },
  { name: 'GD 71', ra_deg: 88.1150, dec_deg: 15.8861 },
]
const STANDARDS = ['HD 19445', 'BD+28 4211', 'Feige 34', 'HIP 98640', 'FS 23']

const KECK_LAT = 19.8283

const airmass_for = (dec_deg: number, hour_angle_hr: number): number => {
  const rad = Math.PI / 180
  const sinAlt = Math.sin(KECK_LAT * rad) * Math.sin(dec_deg * rad)
    + Math.cos(KECK_LAT * rad) * Math.cos(dec_deg * rad) * Math.cos(hour_angle_hr * 15 * rad)
  const alt = Math.asin(Math.min(1, Math.max(-1, sinAlt)))
  return round(Math.min(3.5, 1 / Math.max(Math.sin(alt), 0.29)), 3)
}

const sexagesimal = (deg: number, hours: boolean): string => {
  const sign = deg < 0 ? '-' : (hours ? '' : '+')
  let v = Math.abs(hours ? deg / 15 : deg)
  const d = Math.floor(v); v = (v - d) * 60
  const m = Math.floor(v); const s = (v - m) * 60
  const pad = (n: number, w = 2) => String(n).padStart(w, '0')
  return `${sign}${pad(d)}:${pad(m)}:${s.toFixed(hours ? 2 : 1).padStart(hours ? 5 : 4, '0')}`
}

type FrameKind = 'bias' | 'dark' | 'flatlamp' | 'arclamp' | 'object' | 'standard'

interface Exposure {
  kind: FrameKind
  target?: Target | string
  exptime: number          // seconds, used to advance the clock
  settings: Record<string, string | number>
}

interface InstrumentPlan {
  prefix: string           // koaid prefix
  ofname: (frameno: number, yymmdd: string, settings: Record<string, string | number>) => string
  calibrations: (rng: Rng) => Exposure[]
  science: (rng: Rng, target: Target | string, isStandard: boolean) => Exposure[]
  overhead_s: number       // readout etc. between exposures
}

const repeat = (n: number, make: (i: number) => Exposure): Exposure[] => Array.from({ length: n }, (_, i) => make(i))

const PLANS: Record<string, InstrumentPlan> = {
  HIRES: {
    prefix: 'HI',
    overhead_s: 45,
    ofname: (n) => `hires${String(n).padStart(4, '0')}.fits`,
    calibrations: (rng) => {
      const base = {
        deckname: 'B5', fil1name: 'clear', xdispers: pick(rng, ['RED', 'UV']),
        echangl: round(rng() * 0.02 - 0.01, 4), xdangl: round(0.4 + rng() * 0.6, 4), binning: pick(rng, ['3,1', '2,1']),
      }
      return [
        ...repeat(5, () => ({ kind: 'bias', exptime: 0, settings: { ...base } })),
        ...repeat(10, () => ({ kind: 'flatlamp', exptime: 2, settings: { ...base, deckname: 'C2', fil1name: 'kv380' } })),
        ...repeat(3, () => ({ kind: 'arclamp', exptime: 3, settings: { ...base, deckname: 'B2' } })),
      ]
    },
    science: (rng, target, isStandard) => {
      const settings = { deckname: pick(rng, ['C2', 'B5', 'C5', 'E4']), fil1name: pick(rng, ['kv380', 'og530', 'clear']) }
      const exptime = isStandard ? int_between(rng, 1, 6) * 10 : pick(rng, [300, 600, 900, 1200, 1800])
      return repeat(isStandard ? 1 : int_between(rng, 1, 4), () => ({ kind: isStandard ? 'standard' : 'object', target, exptime, settings }))
    },
  },
  MOSFIRE: {
    prefix: 'MF',
    overhead_s: 20,
    ofname: (n, yymmdd) => `m${yymmdd}_${String(n).padStart(4, '0')}.fits`,
    calibrations: (rng) => {
      const filter = pick(rng, ['Y', 'J', 'H', 'K'])
      const base = { filter, obsmode: `${filter}-spectroscopy`, maskname: pick(rng, ['long2pos', 'LONGSLIT-3x0.7', 'mask_A3']), coadds: 1, sampmode: 3, numreads: 16 }
      return [
        ...repeat(11, () => ({ kind: 'flatlamp', exptime: 11, settings: { ...base, itime: 11000 } })),
        ...repeat(6, () => ({ kind: 'arclamp', exptime: 30, settings: { ...base, itime: 30000 } })),
      ]
    },
    science: (rng, target, isStandard) => {
      const filter = pick(rng, ['Y', 'J', 'H', 'K', 'Ks'])
      if (rng() < 0.3 || isStandard) {
        const itime = int_between(rng, 3, 10) * 1000
        const coadds = int_between(rng, 1, 6)
        return repeat(isStandard ? 3 : 9, () => ({
          kind: isStandard ? 'standard' : 'object', target, exptime: itime * coadds / 1000,
          settings: { filter, obsmode: `${filter}-imaging`, maskname: 'OPEN', itime, coadds, sampmode: 2, numreads: 1 },
        }))
      }
      const itime = pick(rng, [120000, 180000])
      return repeat(4 * int_between(rng, 1, 3), () => ({
        kind: 'object', target, exptime: itime / 1000,
        settings: { filter, obsmode: `${filter}-spectroscopy`, maskname: pick(rng, ['long2pos', 'mask_A3', 'mask_B1']), itime, coadds: 1, sampmode: 3, numreads: 16 },
      }))
    },
  },
  NIRES: {
    prefix: 'NR',
    overhead_s: 15,
    ofname: (n, yymmdd, s) => `${s.instr === 'imag' ? 'v' : 's'}${yymmdd}_${String(n).padStart(4, '0')}.fits`,
    calibrations: () => [
      ...repeat(10, () => ({ kind: 'flatlamp', exptime: 100, settings: { instr: 'spec', itime: 100, coadds: 1, numreads: 2, sampmode: 3, pa: 0 } })),
      ...repeat(5, () => ({ kind: 'dark', exptime: 100, settings: { instr: 'spec', itime: 100, coadds: 1, numreads: 2, sampmode: 3, pa: 0 } })),
    ],
    science: (rng, target, isStandard) => {
      const pa = round(rng() * 360, 1)
      const itime = isStandard ? pick(rng, [10, 20, 30]) : pick(rng, [180, 300])
      return [
        // slit-viewing camera acquisition image, then an ABBA sequence
        { kind: isStandard ? 'standard' : 'object', target, exptime: 2, settings: { instr: 'imag', itime: 2, coadds: 1, numreads: 1, sampmode: 2, pa } },
        ...repeat(4 * (isStandard ? 1 : int_between(rng, 1, 2)), () => ({
          kind: isStandard ? 'standard' : 'object', target, exptime: itime,
          settings: { instr: 'spec', itime, coadds: 1, numreads: 16, sampmode: 3, pa },
        })),
      ] as Exposure[]
    },
  },
  KCWI: {
    prefix: 'KB',
    overhead_s: 40,
    ofname: (n, yymmdd) => `kb${yymmdd}_${String(n).padStart(5, '0')}.fits`,
    calibrations: (rng) => {
      const base = { ifunam: pick(rng, ['Small', 'Medium', 'Large']), bgratnam: pick(rng, ['BL', 'BM', 'BH3']), bfiltnam: 'KBlue', bcwave: pick(rng, [4500, 4800, 5200]), binning: '2,2' }
      return [
        ...repeat(7, () => ({ kind: 'bias', exptime: 0, settings: { ...base, statenam: 'bias' } })),
        ...repeat(6, () => ({ kind: 'flatlamp', exptime: 6, settings: { ...base, statenam: 'cflat' } })),
        ...repeat(2, () => ({ kind: 'arclamp', exptime: 30, settings: { ...base, statenam: 'ThAr arc' } })),
        ...repeat(2, () => ({ kind: 'arclamp', exptime: 30, settings: { ...base, statenam: 'FeAr arc' } })),
      ]
    },
    science: (rng, target, isStandard) => {
      const settings = { ifunam: pick(rng, ['Small', 'Medium', 'Large']), bgratnam: pick(rng, ['BL', 'BM']), bfiltnam: 'KBlue', bcwave: pick(rng, [4500, 4800]), binning: '2,2', statenam: isStandard ? 'standard' : `${typeof target === 'string' ? target : target.name} sci` }
      const exptime = isStandard ? 60 : pick(rng, [600, 900, 1200])
      return repeat(isStandard ? 1 : int_between(rng, 2, 4), () => ({ kind: isStandard ? 'standard' : 'object', target, exptime, settings }))
    },
  },
  NIRC2: {
    prefix: 'N2',
    overhead_s: 8,
    ofname: (n) => `n${String(n).padStart(4, '0')}.fits`,
    calibrations: () => [
      ...repeat(5, () => ({ kind: 'dark', exptime: 30, settings: { camname: 'narrow', filter: 'Kp + clear', itime: 30, coadds: 1, sampmode: 3, pa: 0 } })),
      ...repeat(5, () => ({ kind: 'flatlamp', exptime: 10, settings: { camname: 'narrow', filter: 'Kp + clear', itime: 10, coadds: 1, sampmode: 3, pa: 0 } })),
    ],
    science: (rng, target, isStandard) => {
      const camname = pick(rng, ['narrow', 'narrow', 'wide'])
      const filters = isStandard ? ['Kp + clear'] : ['Kp + clear', 'H + clear', 'J + clear', 'Br_gamma + clear'].slice(0, int_between(rng, 1, 3))
      const pa = round(rng() * 360, 1)
      return filters.flatMap((filter) => {
        const itime = pick(rng, [0.5, 2, 10, 30])
        const coadds = int_between(rng, 1, 10)
        return repeat(isStandard ? 3 : 9, () => ({ kind: isStandard ? 'standard' : 'object', target, exptime: itime * coadds, settings: { camname, filter, itime, coadds, sampmode: 2, pa } }))
      })
    },
  },
}

export const MOCK_INSTRUMENTS = Object.keys(PLANS)

// Comments KOA puts on the cards it adds, as seen in koa.headers
const KOA_COMMENTS: Record<string, string> = {
  KOAID: 'KOA: Data file name',
  OFNAME: 'KOA: Original file name',
  PROGID: 'KOA: Program ID',
  UT: 'KOA: Observing time',
  KOAIMTYP: 'KOA: Image type',
  ELAPTIME: 'KOA: Total integration time',
  FILTER: 'KOA: Filter name',
  OBSMODE: 'KOA: Observing mode',
}

/** Every fake frame for one program on one UT night, in time order. */
export const generate_night = (semid: string, utdate: string, instrument: string): KoaHeadersRow[] => {
  const plan = PLANS[instrument]
  if (!plan) return []
  const rng = make_rng(hash_string(`${semid}|${utdate}|${instrument}`))
  const night = dayjs.utc(utdate, 'YYYYMMDD')
  const yymmdd = night.format('YYMMDD')

  const frames: KoaHeadersRow[] = []
  let frameno = int_between(rng, 1, 40)
  let clock = night.add(2, 'hour').add(int_between(rng, 0, 30), 'minute')  // afternoon calibrations, ~16:00 HST
  const endOfNight = night.add(15, 'hour').add(45, 'minute')               // ~05:45 HST

  const emit = (exp: Exposure) => {
    const isCal = exp.kind !== 'object' && exp.kind !== 'standard'
    const target = typeof exp.target === 'object' ? exp.target : undefined
    const targname = isCal ? 'horizon stow' : (typeof exp.target === 'string' ? exp.target : target?.name ?? '')
    // put the transit near midnight HST (10 UT) plus a per-target offset
    const hourAngle = target ? (clock.diff(night, 'minute') / 60 - 10.5 + (target.ra_deg % 3) - 1.5) : 0
    const decForAirmass = target?.dec_deg ?? KECK_LAT
    const sod = clock.hour() * 3600 + clock.minute() * 60 + clock.second()
    const ut = `${clock.format('HH:mm:ss')}.${String(Math.floor(rng() * 100)).padStart(2, '0')}`
    const koaid = `${plan.prefix}.${utdate}.${String(sod).padStart(5, '0')}.${ut.slice(-2)}`
    const values: Record<string, HeaderValue> = {
      KOAID: `${koaid}.fits`,
      INSTRUME: instrument,
      SEMID: semid,
      PROGID: semid.split('_').slice(1).join('_'),
      OFNAME: plan.ofname(frameno, yymmdd, exp.settings),
      FRAMENO: frameno,
      'DATE-OBS': clock.format('YYYY-MM-DD'),
      UT: ut,
      TARGNAME: targname,
      OBJECT: isCal ? exp.kind : targname,
      KOAIMTYP: exp.kind === 'standard' ? 'object' : exp.kind,
      AIRMASS: isCal ? 1.0 : airmass_for(decForAirmass, hourAngle),
      RA: target ? sexagesimal(target.ra_deg, true) : '00:00:00.00',
      DEC: target ? sexagesimal(target.dec_deg, false) : '+00:00:00.0',
      EXPTIME: exp.exptime,
      ELAPTIME: exp.exptime,
      ...Object.fromEntries(Object.entries(exp.settings).map(([k, v]) => [k.toUpperCase(), v])),
    }
    const header: Record<string, KoaHeaderCard> = Object.fromEntries(Object.entries(values).map(
      ([keyword, value]) => [keyword, { value, comment: KOA_COMMENTS[keyword] ?? '' }],
    ))
    // pymysql returns the JSON column as a string
    const row: KoaHeadersRow = { koaid, header: JSON.stringify(header) }
    frames.push(row)
    frameno += 1
    clock = clock.add(Math.max(1, Math.round(exp.exptime + plan.overhead_s * (0.8 + rng() * 0.4))), 'second')
  }

  plan.calibrations(rng).forEach(emit)

  // science starts after twilight, ~19:15 HST
  clock = night.add(5, 'hour').add(15 + int_between(rng, 0, 20), 'minute')
  const targets = [...TARGETS].sort(() => rng() - 0.5)
  let t = 0
  while (clock.isBefore(endOfNight)) {
    const isStandard = t % 4 === 0
    const target: Target | string = isStandard ? pick(rng, STANDARDS) : targets[t % targets.length]
    for (const exp of plan.science(rng, target, isStandard)) {
      if (!clock.isBefore(endOfNight)) break
      emit(exp)
    }
    t += 1
    clock = clock.add(int_between(rng, 4, 12), 'minute')  // slew and acquire
  }
  return frames
}

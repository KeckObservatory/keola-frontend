// Which koa.headers keywords each instrument's table shows, and in what order.
// Keywords, descriptions and units come from the KOA keyword tables
// (https://github.com/KeckObservatoryArchive/KeywordTables, KOA_<INSTR>_Keyword_Table.txt).
// A keyword here is the FITS keyword (the FITSKeyword column, which is what koa.headers'
// JSON header column is keyed by) lowercased with "-" as "_": DATE-OBS is date_obs.
// Keep each list to 12 columns or fewer; the comment column is added after them.
// The page asks the backend for only these keywords (keywords_for).

import { UTDATETIME_KEYWORDS } from './api/types.ts'

export interface KeywordColumn {
  keyword: string        // FITS keyword, lowercased, '-' as '_'
  fits?: string          // the FITS keyword, when it isn't keyword uppercased (it has a '-')
  header: string         // column heading
  description: string    // tooltip, from the keyword table
  type: 'string' | 'number'
  units?: string
  decimals?: number      // fixed decimals for numbers
  width?: number
}

export interface InstrumentConfig {
  name: string
  telnr: 1 | 2
  columns: KeywordColumn[]
}

const col = {
  ofname: (width = 170): KeywordColumn => ({ keyword: 'ofname', header: 'File', description: 'Original file name', type: 'string', width }),
  ut: { keyword: 'ut', header: 'UT', description: 'Coordinated universal time of the exposure', type: 'string', width: 110 } as KeywordColumn,
  targname: { keyword: 'targname', header: 'Target', description: 'Target name (DCS)', type: 'string', width: 150 } as KeywordColumn,
  koaimtyp: { keyword: 'koaimtyp', header: 'Image type', description: 'KOA image type: object for science files, other values are calibrations', type: 'string', width: 100 } as KeywordColumn,
  airmass: { keyword: 'airmass', header: 'Airmass', description: 'Air mass', type: 'number', decimals: 2, width: 85 } as KeywordColumn,
  pa: { keyword: 'pa', header: 'PA', description: 'Position angle of current target', type: 'number', units: 'deg', decimals: 1, width: 80 } as KeywordColumn,
  coadds: { keyword: 'coadds', header: 'Coadds', description: 'Number of coadds', type: 'number', width: 80 } as KeywordColumn,
  sampmode: { keyword: 'sampmode', header: 'Samp mode', description: 'Sampling mode (1: Single, 2: CDS, 3: MCDS, 4: UTR)', type: 'number', width: 95 } as KeywordColumn,
  numreads: { keyword: 'numreads', header: 'Reads', description: 'Number of reads', type: 'number', width: 75 } as KeywordColumn,
  binning: { keyword: 'binning', header: 'Binning', description: 'Binning: serial/axis1, parallel/axis2', type: 'string', width: 80 } as KeywordColumn,
  exptime: { keyword: 'exptime', header: 'Exp time', description: 'Exposure time; interval during which the shutter was open', type: 'number', units: 's', decimals: 1, width: 90 } as KeywordColumn,
}

export const INSTRUMENTS: Record<string, InstrumentConfig> = {
  HIRES: {
    name: 'HIRES',
    telnr: 1,
    columns: [
      col.ofname(150),
      col.ut,
      col.targname,
      col.koaimtyp,
      col.exptime,
      col.airmass,
      { keyword: 'deckname', header: 'Decker', description: 'Decker name', type: 'string', width: 80 },
      { keyword: 'fil1name', header: 'Filter 1', description: 'Filter 1 name', type: 'string', width: 85 },
      { keyword: 'xdispers', header: 'Cross disp.', description: 'Cross disperser (RED or UV)', type: 'string', width: 100 },
      { keyword: 'echangl', header: 'Echelle angle', description: 'Echelle angle', type: 'number', units: 'deg', decimals: 4, width: 115 },
      { keyword: 'xdangl', header: 'XD angle', description: 'Cross disperser angle', type: 'number', units: 'deg', decimals: 4, width: 95 },
      col.binning,
    ],
  },
  MOSFIRE: {
    name: 'MOSFIRE',
    telnr: 1,
    columns: [
      col.ofname(160),
      col.ut,
      col.targname,
      col.koaimtyp,
      { keyword: 'obsmode', header: 'Obs mode', description: 'Observing mode as filter-grating mode combination', type: 'string', width: 140 },
      { keyword: 'filter', header: 'Filter', description: 'Filter name', type: 'string', width: 70 },
      { keyword: 'maskname', header: 'Mask', description: 'Name of the current slit mask', type: 'string', width: 140 },
      { keyword: 'itime', header: 'ITIME', description: 'Integration time of each coadd', type: 'number', units: 'ms', width: 85 },
      col.coadds,
      col.sampmode,
      col.numreads,
      col.airmass,
    ],
  },
  NIRES: {
    name: 'NIRES',
    telnr: 2,
    columns: [
      col.ofname(160),
      col.ut,
      col.targname,
      col.koaimtyp,
      { keyword: 'instr', header: 'Channel', description: 'Instrument channel: spec or imag', type: 'string', width: 80 },
      { keyword: 'itime', header: 'ITIME', description: 'Integration time between reads', type: 'number', units: 's', decimals: 1, width: 80 },
      col.coadds,
      col.numreads,
      col.sampmode,
      col.airmass,
      col.pa,
    ],
  },
  KCWI: {
    name: 'KCWI',
    telnr: 2,
    columns: [
      col.ofname(170),
      col.ut,
      col.targname,
      col.koaimtyp,
      { keyword: 'statenam', header: 'State', description: 'User defined state name', type: 'string', width: 130 },
      { keyword: 'ifunam', header: 'IFU', description: 'IFU position name', type: 'string', width: 80 },
      { keyword: 'bgratnam', header: 'Grating', description: 'Blue grating name', type: 'string', width: 80 },
      { keyword: 'bfiltnam', header: 'Filter', description: 'Blue filter name', type: 'string', width: 75 },
      { keyword: 'bcwave', header: 'Central λ', description: 'Blue central wavelength', type: 'number', units: 'Å', decimals: 0, width: 95 },
      col.binning,
      col.exptime,
      col.airmass,
    ],
  },
  NIRC2: {
    name: 'NIRC2',
    telnr: 2,
    columns: [
      col.ofname(120),
      col.ut,
      col.targname,
      col.koaimtyp,
      { keyword: 'camname', header: 'Camera', description: "Camera slider's named position", type: 'string', width: 85 },
      { keyword: 'filter', header: 'Filter', description: 'Composite filter name (both wheels)', type: 'string', width: 130 },
      { keyword: 'itime', header: 'ITIME', description: 'Integration time per coadd', type: 'number', units: 's', decimals: 2, width: 80 },
      col.coadds,
      col.sampmode,
      col.pa,
      col.airmass,
    ],
  },
}

// Used for an instrument with no entry above, so its frames still show.
export const DEFAULT_COLUMNS: KeywordColumn[] = [
  col.ofname(),
  col.ut,
  col.targname,
  col.koaimtyp,
  { keyword: 'elaptime', header: 'Elapsed', description: 'Total integration time', type: 'number', units: 's', decimals: 1, width: 90 },
  col.airmass,
]

/** A header value as the tables show it: numbers to the column's decimals, missing as ''. */
export const format_value = (kw: KeywordColumn, value: unknown): string => {
  if (value === null || value === undefined || value === '') return ''
  if (kw.type === 'number' && kw.decimals !== undefined && typeof value === 'number') return value.toFixed(kw.decimals)
  return String(value)
}

/** A column's heading with its units: "Exp time (s)". */
export const column_heading = (kw: KeywordColumn): string => (kw.units ? `${kw.header} (${kw.units})` : kw.header)

export const columns_for = (instrument: string): KeywordColumn[] =>
  INSTRUMENTS[instrument]?.columns ?? DEFAULT_COLUMNS

/**
 * The base instrument name for a scheduled one, as the backend makes it
 * (koa_functions.scheduled_inst_to_inst_name): HIRESr is HIRES, LRISp-ADC is LRIS,
 * NIRC2-NGS is NIRC2.
 */
export const base_instrument = (scheduled: string): string => scheduled.split('-')[0].replace(/[a-z]/g, '')

/**
 * The FITS keywords to ask getFrames for: the instrument's columns plus what the
 * hidden UT date/time column is derived from. The backend sends only these.
 */
export const keywords_for = (instrument: string): string[] => [...new Set([
  ...columns_for(instrument).map((c) => c.fits ?? c.keyword.toUpperCase()),
  ...UTDATETIME_KEYWORDS,
])]

import React from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import CommentIcon from '@mui/icons-material/Comment'
import { alpha } from '@mui/material/styles'
import {
  DataGrid,
  GridColDef,
  GridRowSelectionModel,
  GridSortModel,
  GridToolbarColumnsButton,
  GridToolbarContainer,
  GridToolbarDensitySelector,
  GridToolbarExport,
  GridToolbarFilterButton,
  GridToolbarQuickFilter,
  GridColumnVisibilityModel,
} from '@mui/x-data-grid'
import { HeaderRow, KoaComment } from '../api/types.ts'
import { columns_for, KeywordColumn } from '../instruments.ts'
import { config } from '../config.ts'
import { CommentCell, ReadOnlyComment } from './comment_cell.tsx'
import { BulkCommentDialog } from './bulk_comment_dialog.tsx'

export type FrameRow = HeaderRow & { comment: string, comment_obsid?: number }

const PINNED_CLASS = 'keola-pinned-right'
const NEW_ROW_CLASS = 'keola-new-row'

const author_label = (author: number | undefined, me: number | undefined) =>
  author === undefined ? undefined : author === me ? 'you' : `observer ${author}`

const to_grid_column = (kw: KeywordColumn): GridColDef<FrameRow> => ({
  field: kw.keyword,
  headerName: kw.units ? `${kw.header} (${kw.units})` : kw.header,
  description: `${kw.keyword.toUpperCase()}: ${kw.description}`,
  type: kw.type,
  // room for the heading plus the sort and menu icons, so headings aren't cut off
  width: Math.max(kw.width ?? 100, (kw.units ? kw.header.length + kw.units.length + 3 : kw.header.length) * 8 + 60),
  // number columns right-align by default; keep the header with them
  headerAlign: kw.type === 'number' ? 'right' : 'left',
  valueFormatter: (value: unknown) => {
    if (value === null || value === undefined || value === '') return ''
    if (kw.type === 'number' && kw.decimals !== undefined && typeof value === 'number') {
      return value.toFixed(kw.decimals)
    }
    return String(value)
  },
})

interface ToolbarProps {
  /** no bulk comment button */
  readOnly: boolean
  selectedCount: number
  onBulkComment: () => void
  fileName: string
}

declare module '@mui/x-data-grid' {
  // eslint-disable-next-line @typescript-eslint/no-empty-interface
  interface ToolbarPropsOverrides extends ToolbarProps { }
}

function TableToolbar({ readOnly, selectedCount, onBulkComment, fileName }: ToolbarProps) {
  return (
    <GridToolbarContainer sx={{ px: 1, pt: 1 }}>
      <GridToolbarColumnsButton />
      <GridToolbarFilterButton />
      <GridToolbarDensitySelector />
      <GridToolbarExport csvOptions={{ fileName, allColumns: false }} printOptions={{ disableToolbarButton: true }} />
      {!readOnly && (
        <Button
          size="small"
          startIcon={<CommentIcon />}
          disabled={selectedCount === 0}
          onClick={onBulkComment}
        >
          Comment on selected{selectedCount ? ` (${selectedCount})` : ''}
        </Button>
      )}
      <Box sx={{ flexGrow: 1 }} />
      <GridToolbarQuickFilter />
    </GridToolbarContainer>
  )
}

interface Props {
  instrument: string
  semid: string
  utdate: string
  frames: HeaderRow[]
  comments: Record<string, KoaComment>
  newKoaids: Set<string>
  onSaveComment: (instrument: string, koaids: string[], comment: string) => Promise<void>
  onError: (message: string) => void
  /** the logged-in observer, to show "you" as a comment's author */
  obsid?: number
  /** a past night: comments are shown but can't be added or changed */
  readOnly: boolean
}

export function InstrumentTable(props: Props) {
  const { instrument, frames, comments, newKoaids, onSaveComment, onError, obsid, readOnly } = props
  const [selection, setSelection] = React.useState<GridRowSelectionModel>([])
  const [bulkOpen, setBulkOpen] = React.useState(false)
  const [sortModel, setSortModel] = React.useState<GridSortModel>([{ field: 'utdatetime', sort: 'desc' }])
  const [visibility, setVisibility] = React.useState<GridColumnVisibilityModel>({ koaid: false, utdatetime: false })

  const rows: FrameRow[] = React.useMemo(
    () => frames.map((row) => ({ ...row, comment: comments[row.koaid]?.comment ?? '', comment_obsid: comments[row.koaid]?.obsid })),
    [frames, comments],
  )

  // Drop selected koaids that are no longer in the table (night or program changed).
  React.useEffect(() => {
    const present = new Set(frames.map((row) => row.koaid))
    setSelection((prev) => {
      const kept = prev.filter((id) => present.has(String(id)))
      return kept.length === prev.length ? prev : kept
    })
  }, [frames])

  const commitOne = React.useCallback(async (koaid: string, comment: string) => {
    try {
      await onSaveComment(instrument, [koaid], comment)
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e)
      onError(`Comment on ${koaid} was not saved: ${msg}`)
      throw e
    }
  }, [instrument, onSaveComment, onError])

  const columns: GridColDef<FrameRow>[] = React.useMemo(() => [
    { field: 'koaid', headerName: 'KOAID', description: 'Unique identifier for each file', width: 230 },
    { field: 'utdatetime', headerName: 'UT date/time', description: 'Combined DATE_OBS and UT', width: 170 },
    ...columns_for(instrument).map(to_grid_column),
    {
      field: 'comment',
      headerName: 'Comment',
      description: readOnly
        ? 'Comments on this frame. Only tonight\'s frames can be commented on.'
        : 'Your comment on this frame. Saved when you leave the field or press Enter; Esc undoes.',
      flex: 1,
      minWidth: config.comment_column_min_width,
      cellClassName: PINNED_CLASS,
      headerClassName: PINNED_CLASS,
      disableColumnMenu: false,
      hideable: false,
      renderCell: (params) => {
        const author = params.row.comment ? author_label(params.row.comment_obsid, obsid) : undefined
        return readOnly
          ? <ReadOnlyComment value={params.row.comment} author={author} />
          : <CommentCell koaid={params.row.koaid} value={params.row.comment} author={author} onCommit={commitOne} />
      },
    },
  ], [instrument, commitOne, obsid, readOnly])

  // Leaving tonight for a past night drops the selection (and closes the bulk dialog).
  React.useEffect(() => {
    if (readOnly) {
      setSelection([])
      setBulkOpen(false)
    }
  }, [readOnly])

  const fileName = `keola_${props.semid}_${props.utdate}_${instrument}`

  return (
    <Box sx={{ height: 600, width: '100%' }}>
      <DataGrid
        rows={rows}
        columns={columns}
        getRowId={(row) => row.koaid}
        density="compact"
        checkboxSelection={!readOnly}
        disableRowSelectionOnClick
        // Wide enough to render every column, so the pinned comment column never gets virtualized away
        columnBufferPx={4000}
        rowSelectionModel={selection}
        onRowSelectionModelChange={setSelection}
        sortModel={sortModel}
        onSortModelChange={setSortModel}
        columnVisibilityModel={visibility}
        onColumnVisibilityModelChange={setVisibility}
        initialState={{ pagination: { paginationModel: { pageSize: config.table_page_size } } }}
        pageSizeOptions={[25, 50, 100]}
        getRowClassName={(params) => (newKoaids.has(String(params.id)) ? NEW_ROW_CLASS : '')}
        slots={{ toolbar: TableToolbar }}
        slotProps={{
          toolbar: {
            readOnly,
            selectedCount: selection.length,
            onBulkComment: () => setBulkOpen(true),
            fileName,
          },
        }}
        sx={(theme) => ({
          // DataGrid's column pinning is a Pro feature, so the comment column sticks to the
          // right edge with CSS instead, using the same z-indexes and background the Pro
          // pinned columns use (headers 40, above the column separators at 30; cells 30).
          [`& .${PINNED_CLASS}`]: {
            position: 'sticky',
            // stop at the vertical scrollbar, which overlays the rightmost pixels of the rows
            right: 'calc(var(--DataGrid-hasScrollY) * var(--DataGrid-scrollbarSize))',
            zIndex: 30,
            background: 'var(--DataGrid-pinnedBackground)',
            borderLeft: `1px solid ${theme.palette.divider}`,
            boxShadow: `-4px 0 6px -4px ${alpha(theme.palette.common.black, 0.4)}`,
          },
          [`& .MuiDataGrid-columnHeader.${PINNED_CLASS}`]: { zIndex: 40 },
          [`& .MuiDataGrid-row.Mui-selected .${PINNED_CLASS}`]: {
            backgroundImage: `linear-gradient(${alpha(theme.palette.primary.main, theme.palette.action.selectedOpacity)}, ${alpha(theme.palette.primary.main, theme.palette.action.selectedOpacity)})`,
          },
          [`& .${NEW_ROW_CLASS}`]: {
            animation: 'keola-new-frame 4s ease-out',
          },
          '@keyframes keola-new-frame': {
            from: { backgroundColor: alpha(theme.palette.secondary.main, 0.35) },
            to: { backgroundColor: 'transparent' },
          },
          '& .MuiDataGrid-cell:focus-within': { outline: 'none' },
        })}
      />
      <BulkCommentDialog
        open={bulkOpen}
        count={selection.length}
        onClose={() => setBulkOpen(false)}
        onSave={async (comment) => {
          try {
            await onSaveComment(instrument, selection.map(String), comment)
            setSelection([])
          } catch (e) {
            onError(`Comments were not saved: ${e instanceof Error ? e.message : String(e)}`)
            throw e
          }
        }}
      />
    </Box>
  )
}

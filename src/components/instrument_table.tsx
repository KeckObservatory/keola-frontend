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
import Tooltip from '@mui/material/Tooltip'
import Typography from '@mui/material/Typography'
import { HeaderRow, KoaComment } from '../api/types.ts'
import { FrameComments, author_label, others_comments, own_comment } from '../comments.ts'
import { column_heading, columns_for, format_value, KeywordColumn } from '../instruments.ts'
import { config } from '../config.ts'
import { CommentCell, PrivateMark, ReadOnlyComment } from './comment_cell.tsx'
import { BulkCommentDialog } from './bulk_comment_dialog.tsx'

/** A frame with your comment on it. (Other observers' comments are looked up by koaid.) */
export type FrameRow = HeaderRow & { comment: string, comment_private: boolean }

// The comment columns stick to the right edge: other observers' comments rightmost, yours
// just left of them. EDGE is the leftmost pinned column, which casts the shadow.
const PINNED_CLASS = 'keola-pinned-right'
const PINNED_EDGE_CLASS = 'keola-pinned-edge'
const PINNED_OTHERS_CLASS = 'keola-pinned-others'
const PINNED_COMMENT_CLASS = 'keola-pinned-comment'
const OTHERS_DEFAULT_WIDTH = 240
const NEW_ROW_CLASS = 'keola-new-row'

const to_grid_column = (kw: KeywordColumn): GridColDef<FrameRow> => ({
  field: kw.keyword,
  headerName: column_heading(kw),
  description: `${kw.keyword.toUpperCase()}: ${kw.description}`,
  type: kw.type,
  // room for the heading plus the sort and menu icons, so headings aren't cut off
  width: Math.max(kw.width ?? 100, (kw.units ? kw.header.length + kw.units.length + 3 : kw.header.length) * 8 + 60),
  // number columns right-align by default; keep the header with them
  headerAlign: kw.type === 'number' ? 'right' : 'left',
  valueFormatter: (value: unknown) => format_value(kw, value),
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
  comments: FrameComments
  newKoaids: Set<string>
  onSaveComment: (instrument: string, koaids: string[], comment: string, isPrivate: boolean) => Promise<void>
  onError: (message: string) => void
  /** the logged-in observer: their comment is the editable one */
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
  // kept here so a resized Other comments column keeps its width, and your comment column stays beside it
  const [othersWidth, setOthersWidth] = React.useState(OTHERS_DEFAULT_WIDTH)

  const rows: FrameRow[] = React.useMemo(
    () => frames.map((row) => {
      const mine = own_comment(comments[row.koaid], obsid)
      return { ...row, comment: mine?.comment ?? '', comment_private: !!mine?.private }
    }),
    [frames, comments, obsid],
  )
  // other observers' comments by koaid; their column only appears when some frame has any
  const others = React.useMemo(() => {
    const byKoaid = new Map<string, KoaComment[]>()
    frames.forEach((row) => {
      const list = others_comments(comments[row.koaid], obsid)
      if (list.length) byKoaid.set(row.koaid, list)
    })
    return byKoaid
  }, [frames, comments, obsid])
  const anyOthers = others.size > 0
  const othersShown = anyOthers && visibility.others !== false
  const pinnedClasses = (field: 'comment' | 'others') => [
    PINNED_CLASS,
    field === 'others' ? PINNED_OTHERS_CLASS : PINNED_COMMENT_CLASS,
    field === 'comment' ? PINNED_EDGE_CLASS : '',
  ].join(' ')

  // Drop selected koaids that are no longer in the table (night or program changed).
  React.useEffect(() => {
    const present = new Set(frames.map((row) => row.koaid))
    setSelection((prev) => {
      const kept = prev.filter((id) => present.has(String(id)))
      return kept.length === prev.length ? prev : kept
    })
  }, [frames])

  const commitOne = React.useCallback(async (koaid: string, comment: string, isPrivate: boolean) => {
    try {
      await onSaveComment(instrument, [koaid], comment, isPrivate)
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
      headerName: 'Your comment',
      description: readOnly
        ? 'Your comment on this frame. Only tonight\'s frames can be commented on.'
        : 'Your comment on this frame. Saved when you leave the field or press Enter; Esc undoes. The lock makes it private: only you (and admins) see it.',
      flex: 1,
      minWidth: config.comment_column_min_width,
      cellClassName: pinnedClasses('comment'),
      headerClassName: pinnedClasses('comment'),
      disableColumnMenu: false,
      hideable: false,
      renderCell: (params) => readOnly
        ? <ReadOnlyComment value={params.row.comment} isPrivate={params.row.comment_private} />
        : <CommentCell koaid={params.row.koaid} value={params.row.comment} isPrivate={params.row.comment_private} onCommit={commitOne} />,
    },
    ...(anyOthers ? [{
      field: 'others',
      headerName: 'Other comments',
      description: 'Other observers\' comments on this frame (private ones are only shown to admins)',
      width: othersWidth,
      cellClassName: pinnedClasses('others'),
      headerClassName: pinnedClasses('others'),
      sortable: false,
      filterable: false,
      // for the quick filter and CSV export
      valueGetter: (_: unknown, row: FrameRow) => (others.get(row.koaid) ?? [])
        .map((c) => `${author_label(c)}${c.private ? ' (private)' : ''}: ${c.comment}`).join('; '),
      renderCell: (params: { row: FrameRow }) => {
        const list = others.get(params.row.koaid)
        if (!list) return null
        return (
          <Tooltip
            placement="left"
            title={<>{list.map((c) => <div key={c.obsid}>{author_label(c)}{c.private ? ' (private)' : ''}: {c.comment}</div>)}</>}
          >
            <Typography variant="inherit" noWrap sx={{ color: 'text.secondary' }}>
              {list.map((c, i) => (
                <span key={c.obsid}>
                  {i > 0 && '; '}
                  {c.private && <PrivateMark />}
                  {c.comment}
                </span>
              ))}
            </Typography>
          </Tooltip>
        )
      },
    } as GridColDef<FrameRow>] : []),
  ], [instrument, commitOne, obsid, readOnly, anyOthers, others, othersWidth])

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
        onColumnWidthChange={(params) => { if (params.colDef.field === 'others') setOthersWidth(params.width) }}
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
          // DataGrid's column pinning is a Pro feature, so the comment columns stick to the
          // right edge with CSS instead, using the same z-indexes and background the Pro
          // pinned columns use (headers 40, above the column separators at 30; cells 30).
          [`& .${PINNED_CLASS}`]: {
            position: 'sticky',
            zIndex: 30,
            background: 'var(--DataGrid-pinnedBackground)',
            borderLeft: `1px solid ${theme.palette.divider}`,
          },
          // stop at the vertical scrollbar, which overlays the rightmost pixels of the rows
          [`& .${PINNED_OTHERS_CLASS}`]: {
            right: 'calc(var(--DataGrid-hasScrollY) * var(--DataGrid-scrollbarSize))',
          },
          [`& .${PINNED_COMMENT_CLASS}`]: {
            right: `calc(var(--DataGrid-hasScrollY) * var(--DataGrid-scrollbarSize) + ${othersShown ? othersWidth : 0}px)`,
          },
          [`& .${PINNED_EDGE_CLASS}`]: {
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
        onSave={async (comment, isPrivate) => {
          try {
            await onSaveComment(instrument, selection.map(String), comment, isPrivate)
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

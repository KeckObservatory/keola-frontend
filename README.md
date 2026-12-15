# KeOLA frontend

Browser app for the Keck Observing Log Archive: one live table of frames per instrument
for a program's night, with an observer comment on each frame. React + TypeScript + Vite,
MUI (Material UI and the MIT DataGrid), dayjs, and `fetch` for HTTP.

The backend is separate: the `observing/koa` blueprint in OperationAPIs
(`observing/koa_blueprint.py`), which reads `koa.koa_status`, `koa.headers` and
`koa.comments`.

## Running it

```sh
npm install
npm run dev      # http://localhost:5173
npm run build    # type-check, then build to dist/
```

`.env` sets `VITE_USE_MOCK=true`, so out of the box the app needs no backend: frames are
generated in the browser and comments are kept in `localStorage`. Put
`VITE_USE_MOCK=false` in `.env.local` to call the backend at `VITE_KOA_API_BASE`
(default `/api/observing/koa`; `npm run dev` proxies `/api` to `localhost:5000`).

URL parameters: `semid` (e.g. `2026B_K123`), `utdate` (UT date `YYYYMMDD`, default today
UT), `darkState` (0/1).

## Layout

| Path | What it is |
|---|---|
| `src/api/koa_api.ts` | The one API client the UI uses (`KoaApi`). Picks the HTTP or mock implementation. |
| `src/api/types.ts` | Request and response shapes of the koa routes and Socket.IO events, and `normalize_header_row`. |
| `src/api/http.ts` | `fetch` wrapper: session cookie, JSON, Flask `abort()` messages as `ApiError`. |
| `src/api/mock/` | Mock backend: fake frame generator, localStorage comments table, fake watchdog. |
| `src/instruments.ts` | Columns shown for each instrument (koa.headers keywords). |
| `src/hooks/use_night_log.ts` | Loads frames and comments for every instrument of a night, applies live events, saves comments. |
| `src/components/instrument_table.tsx` | One DataGrid per instrument, with the comment column pinned right. |
| `src/components/comment_cell.tsx` | The comment input. Saves on blur or Enter, Esc undoes. |

## Backend calls

| UI action | Call |
|---|---|
| Open a night | `GET /getCurrentFrames?semid&utdate&instrument` and `GET /getComments?semid&utdate&instrument`, once per instrument |
| Edit a comment, or comment on selected rows | `POST /setComment` `{comment, koaids[], instrument, semid, utdate}` |
| Program list, observer name | `request_session_data` (Socket.IO) |
| New frames | `join_semid_room(semid, utdate)` then `receive_metadata_event` (Socket.IO) |

`koa.headers` rows come back as `{koaid, header}`: `koaid` has no `.fits`
(`DE.20250827.60475.11`) and `header` is JSON mapping each uppercase FITS keyword to
`{value, comment}`. `normalize_header_row` flattens a row to `{koaid, ra, date_obs, ...}` and
adds `utdatetime` (from `DATE-OBS` + `UT`, else `MJD-OBS`) for sorting. The `koaid` column
value is the row id and the key comments are saved under.

The Socket.IO parts are only mocked so far: the HTTP client returns an empty program list
(type the semid, or pass `?semid=`) and has no live updates (use the refresh button).
Wiring them needs `socket.io-client` with path `observing/koa/socket.io`.

## Adding or changing an instrument's columns

Edit `INSTRUMENTS` in `src/instruments.ts`. Use the FITS keyword (the `FITSKeyword`
column of the instrument's
[KOA keyword table](https://github.com/KeckObservatoryArchive/KeywordTables)), lowercased
with `-` as `_`: `DATE-OBS` is `date_obs`, `RA` is `ra`. Keep it to 12 columns or fewer. An instrument without an entry gets
`DEFAULT_COLUMNS`. KOAID and UT date/time are hidden columns any table can show from
the Columns menu.

To give the mock an instrument, add a plan to `PLANS` in `src/api/mock/mock_frames.ts`
and a program for it in `mock_schedule()` in `src/api/mock/mock_api.ts`.

## Mock details

- Programs: `<semester>_K123` (HIRES, MOSFIRE), `<semester>_U045` (NIRES, KCWI), `<semester>_ENG` (NIRC2).
- Each night is generated from a seed of semid, UT date and instrument, so it is the same
  every time and comments stay attached to their koaids.
- Past nights are complete, future nights are empty. Tonight (today's UT date) starts 60%
  done, and every 15 s the fake watchdog may release the next frame, which arrives as a
  `receive_metadata_event` and flashes in the table.
- Stored keys: `keola_mock_comments` (the comments table) and `keola_mock_cursors` (how far
  tonight has got). Clear them to start over.

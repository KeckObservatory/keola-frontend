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

The page shows tonight. Choose a program from the "Your Semid" pulldown (your programs from
the session, each with its instruments); the first is opened. You can also type a semid
that isn't listed.

To look at a past night, pick its UT date (the HST night is shown under it). The semid
list then offers your programs on that night; if the program you had open isn't one of
them, the night's first program opens instead (a semid in a link is kept, so links to a
night still work). **Tonight** goes back. Past nights are read-only: their frames, frame comments and
night log are shown, but only tonight's (the live night's) can be commented on, added to,
edited or deleted.

**Private comments.** Frame comments and night log entries can be private: only their author
and admins (for now, Keck staff: an `@keck.hawaii.edu` email) see them (the backend leaves others' private comments out of `getComments` and
`getNightComments`). Each observer has their own comment on a frame. The table's **Your
comment** column is yours, with a lock button to make it private; **Other comments** shows
everyone else's you can see, and only appears when a frame has some; hover it to see who
wrote each. A frame comment stores its author's name, "Last, First" (`author_name`, looked
up by `setComment`), so the page never looks observers up; older comments without one show
"observer <obsid>". The night log and the
bulk comment dialog have a **Private** checkbox.

The PDF button saves the whole night: the night log, then every instrument's frames (all of
them, oldest first) with their comments and authors, in landscape. It opens the browser's
print dialog on that report (`src/components/night_report.tsx`); choose "Save as PDF". The
suggested file name is `keola_<semid>_<utdate>`. Printing through the browser, rather than
building the PDF in JavaScript, keeps any character observers type (″, λ, accented names).

The CSV button downloads the whole night as one file, `keola_<semid>_<utdate>.csv`
(`src/night_csv.ts`): a row per frame comment (a frame without one gets a single row, a frame
several observers commented on gets one each) and per night log entry, in UT time order. `record`
says which (`frame` or `night log`), then `instrument`, `koaid`, `utdatetime`, every
keyword any of the night's tables shows (FITS names and raw values; blank where an
instrument's table doesn't show it, and units can differ between instruments, e.g. ITIME),
`comment`, `author` (the name stored with the comment, "Last, First"), `author_obsid` and `private`. It starts with a UTF-8 byte order
mark so Excel reads it correctly.

URL parameters: `semid` (e.g. `2026B_K123`), `utdate` (UT date `YYYYMMDD` of the night,
default today UT, so a link can open a past night), `darkState` (0/1).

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
| `src/components/night_log.tsx` | The night log: entries for the whole program-night, add, edit and delete your own. |
| `src/components/comment_cell.tsx` | The comment input. Saves on blur or Enter, Esc undoes. |

## Backend calls

| UI action | Call |
|---|---|
| Which instruments a night has | `GET /schedule/getSchedule?date=<HST night>&projcode=<semid's project code>` (the schedule service, `VITE_SCHEDULE_API_BASE`). Entries from the semid's semester give the instruments, as base names (`HIRESr` → `HIRES`). Tonight, the session's instruments stand in if the schedule has none |
| Open a night | `GET /getFrames?semid&utdate&instrument&keywords` and `GET /getComments?semid&utdate&instrument`, once per instrument. `keywords` lists the table's FITS keywords (`keywords_for` in `src/instruments.ts`), so each header holds only those, as values: about 50× less data than whole headers |
| Edit a comment, or comment on selected rows | `POST /setComment` `{comment, private, obsid, koaids[], instrument, semid, utdate}` → `{status, author_name}`. Each observer has their own comment on a frame; this saves yours (an empty comment deletes it). `obsid` is the author and must be the logged-in observer (403 otherwise) |
| Program list, observer name | `request_session_data` (Socket.IO) with `{utdate}`, again whenever the date changes: the night's programs the observer may open (as a PI, COI or scheduled observer, plus ENG and their ToOs; the same check the data routes make). Ideally it also returns `obsid` and each semid's instruments. |
| New frames | `join_semid_room(semid, utdate)` then `receive_metadata_event` (Socket.IO) |
| Open a night's log | `GET /getNightComments?semid&utdate&instrument` → `{status, night_comments: [...]}` |
| Add to the night log | `POST /addNightComment` `{semid, utdate, instrument, comment, private}` → `{status, night_comment}` |
| Edit / delete your entry | `POST /updateNightComment` `{id, instrument, comment, private}`, `POST /deleteNightComment` `{id, instrument}`. In all four night log calls `instrument` only picks the telescope's KOA database (koak1 or koak2); the page sends the night's first scheduled instrument, and has no night log when the program isn't on the schedule |

The tables are in OperationAPIs: `observing/koa_comments.sql` (`koa.comments`, with an
`obsid` author column) and `observing/koa_night_comments.sql` (`koa.night_comments`). A night
has any number of night comments; the backend takes their author from the session and only
lets the author edit or delete one. Timestamps come back as UTC ISO strings.

Both kinds of comment need the observer's own id: `setComment` sends it, and the night log
compares it with each entry's `obsid` to decide where to show edit and delete. It's the `Id`
from `/userinfo`, which the page needs anyway to call `request_session_data`.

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

- Schedule: each night has two science programs, one instrument each: one on Keck I
  (`K123` HIRESr, `C210` MOSFIRE, `Y301` HIRESr) and one on Keck II (`U045` KCWI, `N087`
  NIRES, `H155` KCWI), taken in turn, so neighbouring nights have different programs and
  each comes back every third night. `<semester>_ENG` (NIRC2-NGS, KCWI) is on every night,
  with two instruments as engineering programs often have. Semids carry the night's
  semester, so the program list changes with the date, as `request_session_data` does.
- Each night is generated from a seed of semid, UT date and instrument, so it is the same
  every time and comments stay attached to their koaids.
- Past nights are complete, future nights are empty. Tonight (today's UT date) starts 60%
  done, and every 15 s the fake watchdog may release the next frame, which arrives as a
  `receive_metadata_event` and flashes in the table.
- The first time a night that has started is opened, the mock adds one night-log entry
  from the night assistant, "Kahananui, Leilani" (obsid 1001), which you can't edit, next to
  your own (you are "Observer, Mock", obsid 4242).
  The OA also leaves a private night-log entry and, on each instrument with three or more
  frames, a public and a private frame comment. The mock observer (obsid 4242) isn't an
  admin, so the private ones must never appear: a quick check that hiding works.
- The stored mock data has a version (`MOCK_DATA_VERSION` in `src/api/mock/mock_store.ts`).
  When the code's version is newer than the browser's, the mock clears its stored data and
  seeds it again, so seeds always match the code. Raise it when what the mock stores changes.
- Stored keys: `keola_mock_comments_v2` (the comments table, one per koaid and observer), `keola_mock_night_comments`
  (the night_comments table), `keola_mock_night_seeded` (nights already given an OA entry)
  and `keola_mock_cursors` (how far tonight has got). Clear them to start over.

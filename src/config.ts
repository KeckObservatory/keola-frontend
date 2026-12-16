export const config = {
  // true: fake frames from api/mock, comments in localStorage. false: call the backend.
  use_mock: import.meta.env.VITE_USE_MOCK !== 'false',
  // koa_blueprint.py registers its routes under /observing/koa.
  koa_api_base: import.meta.env.VITE_KOA_API_BASE ?? '/api/observing/koa',
  // OperationAPIs' schedule service (schedule.py: /schedule/getSchedule), for which
  // instruments a program used on a night.
  schedule_api_base: import.meta.env.VITE_SCHEDULE_API_BASE ?? '/api/schedule',
  // URL query params use the backend's UT date format.
  utdate_format: 'YYYYMMDD',
  display_date_format: 'YYYY-MM-DD',
  timezone: 'Pacific/Honolulu',
  // Mock only: how often the fake watchdog sends a new frame for tonight.
  mock_live_interval_ms: 15000,
  // Fraction of tonight's fake frames already "taken" the first time a night is opened.
  mock_initial_fraction: 0.6,
  table_page_size: 100,
  comment_column_min_width: 280,
}

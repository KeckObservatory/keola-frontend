import { config } from '../config.ts'
import { ApiError } from './types.ts'

// Thin wrapper around fetch for the observing/koa routes (and the schedule service, by
// passing its base). The session cookie identifies the observer
// (common.get_obsid_from_session), so it is always sent.
export const request = async <T>(path: string, init: RequestInit = {}, base = config.koa_api_base): Promise<T> => {
  const resp = await fetch(base + path, {
    credentials: 'include',
    ...init,
    headers: { 'Content-Type': 'application/json', ...(init.headers ?? {}) },
  })
  const text = await resp.text()
  let body: unknown = undefined
  try {
    body = text ? JSON.parse(text) : undefined
  } catch {
    body = undefined
  }
  if (!resp.ok) {
    // Flask's abort() sends the description; JSON error handlers put it in description or message.
    const detail = body && typeof body === 'object'
      ? ((body as Record<string, unknown>).description ?? (body as Record<string, unknown>).message)
      : undefined
    throw new ApiError(resp.status, String(detail ?? (text || resp.statusText)))
  }
  return body as T
}

export const get = <T>(path: string, params: Record<string, string>, base?: string) =>
  request<T>(`${path}?${new URLSearchParams(params).toString()}`, {}, base)

export const post = <T>(path: string, data: unknown) =>
  request<T>(path, { method: 'POST', body: JSON.stringify(data) })

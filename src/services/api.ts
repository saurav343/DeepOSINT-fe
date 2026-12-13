import createClient from 'openapi-fetch'
import { QueryClient } from '@tanstack/react-query'
import type { components, paths } from './schema'

export type Schema = components['schemas']
export const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: false, staleTime: 5_000 }, mutations: { retry: false } },
})

export class ApiError extends Error {
  constructor(readonly status: number, message: string, readonly requestId?: string) {
    super(message)
  }
}

let bearer: string | undefined
let sessionRequests = new AbortController()
let expiration: ReturnType<typeof setTimeout> | undefined
const listeners = new Set<() => void>()
export const session = {
  get: () => Boolean(bearer),
  subscribe(listener: () => void) {
    listeners.add(listener)
    return () => { listeners.delete(listener) }
  },
  set(token?: string, seconds?: number) {
    if (bearer === token) return
    clearTimeout(expiration)
    sessionRequests.abort()
    sessionRequests = new AbortController()
    bearer = token
    void queryClient.cancelQueries()
    queryClient.clear()
    if (token && seconds) expiration = setTimeout(() => session.set(), seconds * 1000)
    listeners.forEach(listener => listener())
  },
}

export const api = createClient<paths>({
  baseUrl: window.location.origin,
  fetch: async request => {
    const activeSession = sessionRequests.signal
    const path = new URL(request.url).pathname
    const executesDiscovery = request.method === 'POST' &&
      /^\/api\/v1\/discovery\/jobs\/[^/]+\/(?:run|resume|visual-process)$/.test(path)
    const deadline = AbortSignal.timeout(executesDiscovery ? 120_000 : 20_000)
    try {
      return await fetch(request, {
        signal: AbortSignal.any([request.signal, activeSession, deadline]),
        redirect: 'error', cache: 'no-store', credentials: 'same-origin',
      })
    } catch (error) {
      if (request.signal.aborted) throw error
      if (executesDiscovery && deadline.aborted) {
        throw new ApiError(0, 'The gateway response timed out. Check discovery status before retrying.')
      }
      throw new ApiError(0, 'The gateway could not be reached. Check the connection and try again.')
    }
  },
})

api.use({
  onRequest({ request }) {
    const url = new URL(request.url)
    if (url.origin !== window.location.origin || !url.pathname.startsWith('/api/v1/')) throw new ApiError(0, 'Invalid gateway request origin.')
    if (bearer) request.headers.set('Authorization', 'Bearer ' + bearer)
  },
  async onResponse({ request, response }) {
    if (response.status === 401 && request.headers.get('Authorization') === 'Bearer ' + bearer) session.set()
    if (!response.ok) {
      const raw: unknown = await response.json().catch(() => undefined)
      const problem = raw && typeof raw === 'object' ? raw : {}
      const id = 'request_id' in problem && typeof problem.request_id === 'string' ? problem.request_id : undefined
      const messages: Record<number, string> = {
        400: 'The gateway rejected the request.', 401: 'Sign in with a valid operator password.',
        403: 'You do not have permission for this operation.', 404: 'This resource or API operation is unavailable.',
        409: 'The operation conflicts with the current state. Refresh before trying again.',
        422: 'The gateway rejected the submitted values. Review the inputs and allowed origins.',
        429: 'The gateway is receiving too many requests. Try again shortly.',
        503: 'The gateway or engine is currently unavailable.',
      }
      throw new ApiError(response.status, messages[response.status] ?? 'The gateway could not complete the request.', id)
    }
    if (response.status !== 204 && response.headers.get('content-type')?.includes('text/html') &&
      !request.url.includes('/artifacts/')) {
      throw new ApiError(0, 'The DeepOSINT API proxy is not configured for this application.')
    }
  },
})

export function payload<T>(result: { data?: T }): T {
  if (result.data == null) throw new ApiError(502, 'The gateway returned an empty response.')
  return result.data
}

export function pagePayload<T>(result: { data?: { items: T[]; next_offset: number | null } }) {
  const value = payload(result)
  if (!Array.isArray(value.items) || (value.next_offset !== null && (!Number.isInteger(value.next_offset) || value.next_offset < 0))) {
    throw new ApiError(502, 'The gateway returned an invalid collection.')
  }
  return value
}

export function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1_000)
}

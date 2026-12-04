import { useSyncExternalStore } from 'react'
import { defaultLimits, type Limits } from './CrawlLimits'

export const modes = ['url', 'bulk', 'discovery'] as const
export type Mode = typeof modes[number]
type Draft = { mode: Mode; prompt: string; urls: string[]; file: File | null; limits: Limits }
const initial: Draft = { mode: 'url', prompt: '', urls: [], file: null, limits: defaultLimits }
let draft = initial
const listeners = new Set<() => void>()
export function updateDraft(patch: Partial<Draft>) {
  draft = { ...draft, ...patch }
  listeners.forEach(listener => listener())
}
export const clearDraft = () => updateDraft(initial)
export function useDraft() {
  return useSyncExternalStore(listener => {
    listeners.add(listener)
    return () => { listeners.delete(listener) }
  }, () => draft)
}

export function parseUrls(value: string) {
  const entries = value.trim().split(/\s+/).filter(Boolean)
  if (!entries.length) throw new Error('Enter at least one URL.')
  const normalized = entries.map(entry => {
    let url: URL
    try { url = new URL(entry) }
    catch { throw new Error('Enter a full URL starting with https:// or http://.') }
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.hash || url.href.length > 2048) {
      throw new Error('Use HTTP(S) URLs up to 2,048 characters without credentials or fragments.')
    }
    return url.href
  })
  const urls = [...new Set(normalized)]
  if (urls.length > 20) throw new Error('Attach no more than 20 distinct URLs.')
  return urls
}

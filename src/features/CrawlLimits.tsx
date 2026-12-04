import type { Schema } from '../services/api'
import { jobInputs } from '../services/jobInputs'

const fields = [
  ['max_depth', 'Crawl depth'], ['max_pages', 'Maximum pages'], ['max_duration_seconds', 'Runtime limit (seconds)'],
  ['max_retries', 'Retry limit'], ['max_pagination_pages', 'Maximum pagination pages'],
] as const

export type Limits = Pick<Schema['JobInput'], typeof fields[number][0]>
export const defaultLimits: Limits = {
  max_depth: jobInputs.max_depth.default,
  max_pages: jobInputs.max_pages.default,
  max_duration_seconds: jobInputs.max_duration_seconds.default,
  max_retries: jobInputs.max_retries.default,
  max_pagination_pages: jobInputs.max_pagination_pages.default,
}

export function CrawlLimits({ limits, change, disabled }: { limits: Limits; change: (limits: Limits) => void; disabled?: boolean }) {
  return fields.map(([key, label]) => <label key={key}>{label}<input type="number"
    min={jobInputs[key].minimum} max={jobInputs[key].maximum} step={1} required disabled={disabled}
    value={Number.isNaN(limits[key]) ? '' : limits[key]}
    onChange={event => change({ ...limits, [key]: event.target.valueAsNumber })} /></label>)
}

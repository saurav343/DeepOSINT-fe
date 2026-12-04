import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { api, pagePayload } from '../services/api'
import { Pagination } from '../shared/Pagination'
import { ErrorMessage } from '../shared/ui'

export function RunActivity({ id, state }: { id: string; state: string }) {
  const [view, setView] = useState<'tasks' | 'discoveries'>('tasks')
  const [offset, setOffset] = useState(0)
  const params = { path: { job_id: id }, query: { offset, limit: 20 } }
  const data = useQuery({
    queryKey: ['activity', id, state, view, offset],
    queryFn: async ({ signal }) => view === 'tasks'
      ? pagePayload(await api.GET('/api/v1/jobs/{job_id}/tasks', { params, signal }))
      : pagePayload(await api.GET('/api/v1/jobs/{job_id}/discoveries', { params, signal })),
  })
  return <section className="panel" aria-labelledby="activity-title">
    <h2 id="activity-title">Crawl activity</h2>
    <div className="action-row">{(['tasks', 'discoveries'] as const).map(item => <button key={item} className="outline" aria-pressed={view === item}
      onClick={() => { setView(item); setOffset(0) }}>{item === 'tasks' ? 'Tasks' : 'Discovered URLs'}</button>)}</div>
    {data.isPending && <p role="status">Loading activity…</p>}
    <ErrorMessage error={data.error} />
    {data.data && (data.data.items.length ? <ul>{data.data.items.map(item => <li key={'id' in item ? item.id : item.parent_id + item.url}>
      {item.url}{'state' in item && ' · ' + item.state}</li>)}</ul> : <p className="muted">No activity on this page.</p>)}
    <Pagination offset={offset} next={data.data?.next_offset} go={setOffset} />
  </section>
}

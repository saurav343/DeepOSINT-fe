import { ExportOptions } from './future/ExportOptions'
import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useMutation, useQuery } from '@tanstack/react-query'
import { api, download, pagePayload, payload, queryClient, type Schema } from '../services/api'
import { workspaceApi } from '../services/workspaceApi'
import { availability, useCapabilities } from '../services/capabilities'
import { Empty, ErrorMessage, Page } from '../shared/ui'
import { failureCodeLabel, formatDuration, workspaceStageLabel } from '../shared/diagnostics'
import { RequireOperator } from './Auth'
import { Results } from './Results'
import { RunActivity } from './RunActivity'
import { Pagination } from '../shared/Pagination'

export function RunIndex({ view = 'runs' }: { view?: 'runs' | 'datasets' | 'exports' }) {
  const title = { runs: 'Runs & Activity', datasets: 'Data Explorer', exports: 'Reports & Exports' }[view]
  return <Page title={title} intro={view === 'runs' ? 'Review workspace jobs and structured crawl runs.' : 'Select a run to access its result collection.'}>
    <RequireOperator>{view === 'runs' && <WorkspaceJobsSummary />}<RunList view={view} /></RequireOperator>
  </Page>
}

function WorkspaceJobsSummary() {
  const ws = useQuery({ queryKey: ['workspace-jobs'], queryFn: () => workspaceApi.listWorkspaceJobs(0, 15) })
  const items = ws.data?.items ?? []
  if (!items.length && !ws.isError) return null
  return <section className="panel">
    <h2>Unified workspace jobs ({items.length})</h2>
    <ErrorMessage error={ws.error} />
    <ul className="record-list">{items.map(job => <li key={job.id}>
      <Link to={`/chats/${job.id}`}>{job.prompt || job.id}</Link>
      <span className="badge">{job.mode}</span>
      <span className="badge">{workspaceStageLabel(job.stage)} · {job.status}</span>
      {job.elapsed_seconds != null && <span className="muted">{formatDuration(job.elapsed_seconds)}</span>}
      {job.acquisition_failure && <span className="muted">{failureCodeLabel(job.acquisition_failure.code)}</span>}
      <span className="muted">Dataset {job.dataset_id}</span>
    </li>)}</ul>
  </section>
}

function RunList({ view }: { view: 'runs' | 'datasets' | 'exports' }) {
  const [offset, setOffset] = useState(0)
  const data = useQuery({
    queryKey: ['jobs', offset],
    queryFn: async ({ signal }) => pagePayload(await api.GET('/api/v1/jobs', { signal, params: { query: { offset, limit: 20 } } })),
  })
  if (data.isPending) return <p role="status">Loading runs…</p>
  if (data.isError) return <><ErrorMessage error={data.error} /><button className="outline" onClick={() => void data.refetch()}>Refresh runs</button></>
  return <>
    {view === 'runs' && <Link className="primary" to="/planner">New manual crawl</Link>}
    {!data.data.items.length ? <Empty title="No runs on this page"><p>Validated manual crawl jobs will appear here.</p></Empty> : <ul className="record-list">
      {data.data.items.map(run => <li key={run.id}>
        <Link to={'/' + view + '/' + run.id}>{run.id}</Link>
        <span className="badge">{run.state}</span>
        <span className="muted">{run.selected_provider || run.provider}</span>
        {run.elapsed_seconds != null && <span className="muted">{formatDuration(run.elapsed_seconds)}</span>}
        {run.failure_code && <span className="badge">{failureCodeLabel(run.failure_code)}</span>}
      </li>)}
    </ul>}
    <Pagination offset={offset} next={data.data.next_offset} go={setOffset} />
  </>
}

const terminal = new Set<string>(['completed', 'partial', 'cancelled'])
const command = {
  start: '/api/v1/jobs/{job_id}/start', pause: '/api/v1/jobs/{job_id}/pause',
  resume: '/api/v1/jobs/{job_id}/resume', recover: '/api/v1/jobs/{job_id}/recover', cancel: '/api/v1/jobs/{job_id}/cancel',
} as const
type Command = keyof typeof command
const isActive = (job?: Schema['Job']) => job?.state === 'running' || job?.state === 'pending' && job.queued

export function RunDetail({ view = 'runs' }: { view?: 'runs' | 'datasets' | 'exports' }) {
  const { runId, datasetId } = useParams()
  const id = runId ?? datasetId ?? ''
  return <Page title={{ runs: 'Crawl run', datasets: 'Run results', exports: 'Run export' }[view]} intro={id}>
    <RequireOperator><RunInformation key={id} id={id} view={view} /></RequireOperator>
  </Page>
}

function RunInformation({ id, view }: { id: string; view: 'runs' | 'datasets' | 'exports' }) {
  const params = { path: { job_id: id } }
  const capabilities = useCapabilities()
  const job = useQuery({
    queryKey: ['job', id],
    queryFn: async ({ signal }) => payload(await api.GET('/api/v1/jobs/{job_id}', { params, signal })),
    refetchInterval: query => !query.state.error && isActive(query.state.data) ? 2500 : false,
  })
  const active = isActive(job.data)
  const showCommands = view === 'runs' && capabilities.isSuccess && availability(capabilities.data.job_actions) === 'Available'
  const actions = useQuery({
    enabled: job.isSuccess && showCommands, queryKey: ['job-actions', id, job.data?.state, job.data?.queued],
    queryFn: async ({ signal }) => payload(await api.GET('/api/v1/jobs/{job_id}/actions', { params, signal })),
  })
  const diagnostics = useQuery({
    enabled: job.isSuccess && view === 'runs', queryKey: ['job-diagnostics', id, job.data?.state, job.data?.queued],
    refetchInterval: active ? 2500 : false,
    queryFn: async ({ signal }) => payload(await api.GET('/api/v1/jobs/{job_id}/diagnostics', { params, signal })),
  })
  const action = useMutation({
    mutationFn: async (selected: Command) => payload(await api.POST(command[selected], { params })),
    onSuccess(updated) {
      queryClient.setQueryData(['job', id], updated)
      void queryClient.invalidateQueries({ queryKey: ['job', id] })
      void queryClient.invalidateQueries({ queryKey: ['job-actions', id] })
      void queryClient.invalidateQueries({ queryKey: ['jobs'] })
    },
  })
  const exportFile = useMutation({
    mutationFn: async () => {
      const response = await api.GET('/api/v1/jobs/{job_id}/export', { params, parseAs: 'blob' })
      const file = payload(response)
      download(file, 'datamine-' + id + '.json')
    },
  })
  const integrity = useMutation({
    mutationFn: async () => payload(await api.POST('/api/v1/jobs/{job_id}/verify-artifacts', { params })),
  })

  if (job.isPending) return <p role="status">Loading run…</p>
  if (job.isError) return <><ErrorMessage error={job.error} /><button className="outline" onClick={() => void job.refetch()}>Refresh run</button></>
  const elapsedSeconds = (job.data.elapsed_seconds ?? 0) > 0
    ? job.data.elapsed_seconds
    : (job.data.started_at == null ? null : Math.max(0, (job.data.finished_at ?? Date.now() / 1000) - job.data.started_at))
  const canExport = terminal.has(job.data.state) && capabilities.isSuccess && availability(capabilities.data.json_export) === 'Available'
  return <>
    <div className="action-row"><Link to="/runs">All runs</Link>{view !== 'runs' && <Link to={'/runs/' + id}>Run details</Link>}
      {view !== 'datasets' && <Link to={'/datasets/' + id}>Open results</Link>}
      {view !== 'exports' && <Link to={'/exports/' + id}>Open exports</Link>}
    </div>
    <section className="panel">
      <h2>Run status</h2><p role="status"><span className="badge">{job.data.state}</span>{job.data.queued && ' · queued'} · {job.data.selected_provider ?? job.data.provider}
        {elapsedSeconds !== null && ' · ' + formatDuration(elapsedSeconds) + ' elapsed'}</p>
      <dl className="metrics">
        <div><dt>Successful pages</dt><dd>{job.data.successful_pages ?? 0}</dd></div>
        <div><dt>Failed pages</dt><dd>{job.data.failed_pages ?? 0}</dd></div>
        {(job.data.blocked_pages ?? 0) > 0 && <div><dt>Policy blocked</dt><dd>{job.data.blocked_pages}</dd></div>}
      </dl>
      {(job.data.failure_code || job.data.failure_explanation) && (
        <div className="notice error" role="alert" data-testid="run-failure-summary">
          <p><strong>{failureCodeLabel(job.data.failure_code)}</strong>{job.data.http_status != null ? ` (HTTP ${job.data.http_status})` : ''}</p>
          {job.data.failure_explanation && <p>{job.data.failure_explanation}</p>}
          <p className="muted">
            Stage: {job.data.failure_stage ?? 'Unknown'}
            {' · '}Engine: {job.data.selected_provider ?? job.data.provider}
            {' · '}Target fetched: {job.data.target_dispatched ? 'Yes' : 'No'}
            {' · '}Retry eligible: {job.data.retry_eligible ? 'Yes' : 'No'}
          </p>
        </div>
      )}
      {view === 'runs' && <><ErrorMessage error={actions.error ?? action.error ?? diagnostics.error} />
        {showCommands && actions.isSuccess && <div className="action-row">{actions.data.actions.filter(item => Object.hasOwn(command, item)).map(item => <button className="outline" key={item} disabled={action.isPending || actions.isFetching} onClick={() => {
          if ((item === 'cancel' || item === 'pause') && !window.confirm(item === 'pause' ? 'Pause this run? In-flight work may finish and the deadline continues.' : 'Cancel this run?')) return
          action.mutate(item)
        }}>{item[0].toUpperCase() + item.slice(1)} run</button>)}</div>}
        {diagnostics.data && <><dl className="metrics">{Object.entries(diagnostics.data.counts).map(([name, count]) => <div key={name}><dt>{name.replaceAll('_', ' ')}</dt><dd>{count}</dd></div>)}</dl>
          {diagnostics.data.totals_may_grow && <p className="muted">Task totals may increase as URLs are discovered.</p>}</>}
      </>}
    </section>
    {view === 'runs' && <RunActivity id={id} state={job.data.state} />}
    {view === 'datasets' && <Results key={id} id={id} active={Boolean(active)} state={job.data.state} />}
    {view === 'exports' && <ExportOptions />}
    {view === 'exports' && <section className="panel"><h2>JSON export</h2>
      <p>{canExport ? 'Download the gateway-generated result collection.' : 'JSON export requires an eligible terminal run and an available export capability.'}</p>
      <div className="action-row"><button className="primary" disabled={!canExport || exportFile.isPending} onClick={() => exportFile.mutate()}>Download JSON</button>
        <button className="outline" disabled={!canExport || integrity.isPending} onClick={() => integrity.mutate()}>Verify artifacts</button></div>
      <ErrorMessage error={exportFile.error ?? integrity.error} />
      {integrity.data && <p role="status">{integrity.data.checked} artifacts checked. {integrity.data.invalid_count} invalid. {integrity.data.ok ? 'Integrity confirmed.' : 'Integrity check failed.'}</p>}
    </section>}
  </>
}

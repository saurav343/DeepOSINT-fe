import { useState, type ReactNode } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { type Schema } from '../../services/api'
import { useSession } from '../../services/capabilities'
import { useIntegration, type Service } from '../../services/registry'
import {
  workspaceApi,
  type BulkPreviewData,
  type DatasetRecordItem,
  type DatasetSummary,
  type StructuredRecordItem,
  type WorkspaceJobItem,
  type WorkspacePlanReview,
} from '../../services/workspaceApi'
import { Empty, ErrorMessage, Page } from '../../shared/ui'
import { failureCodeLabel, formatDuration, workspaceStageLabel } from '../../shared/diagnostics'
import { BrowserWorkflowEditor, ExtractionSchemaEditor, validateExtractionFields, type ExtractionField } from './SchemaEditors'

export function ServicePage({ service, title, children }: { service: Service; title?: string; children?: ReactNode }) {
  const info = useIntegration(service)
  const signedIn = useSession()
  return <Page title={title ?? info.title}>
    <div className="action-row">
      <span className="badge">Service status: {info.status}</span>
      <span className="muted">{info.owner} — {info.note}</span>
      {!signedIn && <Link className="primary" to="/login">Operator sign in</Link>}
    </div>
    {children}
  </Page>
}

export type Source = { id: string; label: string; url: string; observedAt?: string }
export function Sources({ sources }: { sources: Source[] }) {
  if (!sources.length) return <p className="muted">No sources attached.</p>
  return <ul className="record-list">{sources.map(source => <li key={source.id}>
    <a href={source.url} target="_blank" rel="noreferrer">{source.label}</a>
    <span className="muted">{source.url}</span>
    {source.observedAt && <span className="badge">{source.observedAt}</span>}
  </li>)}</ul>
}

export type Message = { id: string; role: 'user' | 'assistant'; text: string; sources?: Source[] }
export function Messages({ messages, streaming, stop }: { messages: Message[]; streaming?: boolean; stop?: () => void }) {
  return <div className="panel">
    {messages.length ? <ul className="record-list">{messages.map(m => <li key={m.id}>
      <strong>{m.role === 'user' ? 'Operator' : 'Engine'}</strong>
      <p>{m.text}</p>
      {m.sources && m.sources.length > 0 && <Sources sources={m.sources} />}
    </li>)}</ul> : <p className="muted">No workspace messages recorded.</p>}
    {streaming && stop && <button type="button" className="outline" onClick={stop}>Stop updates</button>}
  </div>
}

export function Conversation() {
  const { conversationId } = useParams()
  const signedIn = useSession()
  const queryClient = useQueryClient()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<unknown>()
  const [message, setMessage] = useState<string>()

  const isPlaceholder = !conversationId || conversationId === 'example'
  const jobsListQuery = useQuery({
    queryKey: ['workspace-jobs'],
    enabled: signedIn && !conversationId,
    queryFn: () => workspaceApi.listWorkspaceJobs(0, 20),
  })
  const jobQuery = useQuery({
    queryKey: ['workspace-job', conversationId],
    enabled: signedIn && Boolean(conversationId) && conversationId !== 'example',
    refetchInterval: q => {
      const st = q.state.data?.status
      return st === 'pending' || st === 'running' ? 2000 : false
    },
    queryFn: () => workspaceApi.getWorkspaceJob(conversationId!),
  })

  async function triggerAction(action: 'start' | 'pause' | 'resume' | 'cancel' | 'recover' | 'retry_failed') {
    if (!conversationId || busy) return
    setBusy(true); setError(undefined); setMessage(undefined)
    try {
      const updated = await workspaceApi.actionWorkspaceJob(conversationId, action)
      setMessage(`Action "${action}" applied cleanly (job ${updated.id}, stage ${updated.stage}).`)
      await queryClient.invalidateQueries({ queryKey: ['workspace-job', conversationId] })
      await queryClient.invalidateQueries({ queryKey: ['workspace-jobs'] })
    } catch (e) { setError(e) } finally { setBusy(false) }
  }

  async function triggerExtract() {
    if (!conversationId || busy) return
    setBusy(true); setError(undefined); setMessage(undefined)
    try {
      const updated = await workspaceApi.extractWorkspaceJob(conversationId)
      setMessage(`Extraction status: ${updated.extraction_status ?? updated.stage}.`)
      await queryClient.invalidateQueries({ queryKey: ['workspace-job', conversationId] })
      await queryClient.invalidateQueries({ queryKey: ['datasets'] })
    } catch (e) { setError(e) } finally { setBusy(false) }
  }

  if (!conversationId) {
    const items = jobsListQuery.data?.items ?? []
    return <ServicePage service="conversations" title="Workspace jobs">
      <ErrorMessage error={jobsListQuery.error} />
      {signedIn ? <div className="panel">
        <h2>Recent workspace jobs</h2>
        {items.length ? <ul className="record-list">{items.map(j => <li key={j.id}>
          <Link to={`/chats/${j.id}`}>{j.prompt || j.id}</Link>
          <span className="badge">{j.mode}</span>
          <span className="badge">{workspaceStageLabel(j.stage)} · {j.status}</span>
          {j.elapsed_seconds != null && <span className="muted">{formatDuration(j.elapsed_seconds)}</span>}
          <span className="muted">Dataset {j.dataset_id}</span>
        </li>)}</ul> : <p className="muted">No workspace jobs yet. Launch Mode A, B, or C from the home workspace.</p>}
      </div> : <Empty title="Sign in required"><p>Sign in as the operator to view workspace jobs.</p></Empty>}
    </ServicePage>
  }

  if (isPlaceholder || !signedIn) {
    return <ServicePage service="conversations" title="Workspace job">
      <Empty title={signedIn ? 'Select a workspace job' : 'Operator sign-in required'}>
        <p>Launch a Mode A, Mode B, or Mode C task from the workspace or open an existing job from Runs.</p>
        <div className="action-row"><Link className="outline" to="/">Return to home composer</Link><Link className="outline" to="/runs">Open runs list</Link></div>
      </Empty>
    </ServicePage>
  }

  const job: WorkspaceJobItem | undefined = jobQuery.data
  const tc = job?.task_counts ?? {}
  return <ServicePage service="conversations" title="Workspace job">
    <ErrorMessage error={jobQuery.error || error} />
    {message && <p className="notice" role="status">{message}</p>}
    {job && <>
      <div className="panel">
        <h2>{job.prompt || job.id}</h2>
        <dl className="metrics">
          <div><dt>Mode</dt><dd>{job.mode}</dd></div>
          <div><dt>Stage</dt><dd data-testid="workspace-job-stage">{workspaceStageLabel(job.stage)}</dd></div>
          <div><dt>Status</dt><dd>{job.status}</dd></div>
          <div><dt>Dataset</dt><dd><Link to={`/datasets/${job.dataset_id}`}>{job.dataset_id}</Link></dd></div>
          <div><dt>Pages processed</dt><dd>{job.pages_processed} / {job.input_target_count || '?'}</dd></div>
          <div><dt>Successful pages</dt><dd data-testid="workspace-job-successful">{job.successful_pages ?? tc.done ?? 0} / {job.input_target_count || '?'}</dd></div>
          {job.elapsed_seconds != null && <div><dt>Elapsed</dt><dd data-testid="workspace-job-elapsed">{formatDuration(job.elapsed_seconds)}</dd></div>}
          {(job.policy_blocked_pages ?? 0) > 0 && <div><dt>Policy blocked</dt><dd data-testid="workspace-job-blocked">{job.policy_blocked_pages}</dd></div>}
          {job.acquisition_status && <div><dt>Acquisition</dt><dd data-testid="job-acquisition-status">{job.acquisition_status}</dd></div>}
          {job.extraction_status && <div><dt>Extraction</dt><dd data-testid="job-extraction-status">{extractionLabel(job.extraction_status)}</dd></div>}
          {job.coverage_status && <div><dt>Coverage</dt><dd data-testid="job-coverage-status">{coverageLabel(job.coverage_status)}</dd></div>}
          {job.extraction_summary?.records !== undefined && <div><dt>Structured records</dt><dd data-testid="job-record-count">{job.extraction_summary.records}</dd></div>}
          {job.extraction_summary?.verified_records !== undefined && <div><dt>Records with verified fields</dt><dd>{job.extraction_summary.verified_records}</dd></div>}
          {job.extraction_summary?.missing_only_records !== undefined && <div><dt>Missing-only records</dt><dd>{job.extraction_summary.missing_only_records}</dd></div>}
          {!!job.extraction_summary?.unverified_records && <div><dt>Other unverified records</dt><dd>{job.extraction_summary.unverified_records}</dd></div>}
          <div><dt>Accepted entities</dt><dd>{job.accepted_entities}</dd></div>
          <div><dt>Relationships</dt><dd>{job.accepted_relationships}</dd></div>
          <div><dt>Conflicts</dt><dd>{job.conflicts_detected}</dd></div>
        </dl>
        {job.extraction_summary?.record_coverage && <div className="notice" aria-label="Record coverage">
          <p>Detected {job.extraction_summary.record_coverage.detected} · Processed {job.extraction_summary.record_coverage.processed} · Rejected {job.extraction_summary.record_coverage.rejected} · Unprocessed {job.extraction_summary.record_coverage.unprocessed}</p>
          <p>Record limits: {job.extraction_summary.record_coverage.per_source_limit} per source and {job.extraction_summary.record_coverage.limit} per job.</p>
          {!!job.extraction_summary.record_coverage.unsupported_sources && <p>Unsupported source formats: {job.extraction_summary.record_coverage.unsupported_sources}.</p>}
        </div>}
        {job.extraction_summary?.model_inputs && <div className="notice" aria-label="Model extraction">
          <p>Model inputs processed {job.extraction_summary.model_inputs.processed} · Skipped {job.extraction_summary.model_inputs.skipped} · Failed {job.extraction_summary.model_inputs.failed}</p>
          <p>Structured responses {job.extraction_summary.model_inputs.structured_completed ?? 0} · Grounded fields {job.extraction_summary.model_inputs.grounded}</p>
        </div>}
        {job.acquisition_failure && (
          <section className="notice error" role="alert" aria-label="Acquisition failure details" data-testid="acquisition-failure-panel">
            <p><strong>{job.policy_blocked_pages ? 'Acquisition blocked' : 'Acquisition failure'}: {failureCodeLabel(job.acquisition_failure.code)}</strong></p>
            <p>{job.acquisition_failure.explanation}</p>
            <dl className="key-values">
              {job.acquisition_failure.url && <div><dt>Target URL</dt><dd>{job.acquisition_failure.url}</dd></div>}
              <div><dt>Failure code</dt><dd>{job.acquisition_failure.code}</dd></div>
              <div><dt>Failed stage</dt><dd>{job.acquisition_failure.stage}</dd></div>
              <div><dt>HTTP status</dt><dd>{job.acquisition_failure.http_status ?? 'Not recorded'}</dd></div>
              <div><dt>Selected engine</dt><dd>{job.acquisition_failure.provider ?? 'Unknown'}</dd></div>
              <div><dt>Target page fetched</dt><dd>{job.acquisition_failure.target_dispatched ? 'Yes' : 'No (blocked before target fetch)'}</dd></div>
              <div><dt>Retry eligibility</dt><dd>{job.acquisition_failure.retryable ? 'Eligible' : 'Not eligible'}</dd></div>
              <div><dt>Elapsed duration</dt><dd>{formatDuration(job.acquisition_failure.duration_seconds)}</dd></div>
              <div><dt>Recommended action</dt><dd>{job.acquisition_failure.recommended_action}</dd></div>
            </dl>
          </section>
        )}
        {!!job.extraction_summary?.missing_fields?.length && <p className="notice">
          Requested fields without verified values: {job.extraction_summary.missing_fields.map(fieldLabel).join(', ')}.
        </p>}
        {job.progress_mode === 'indeterminate' && job.status === 'running' && <p className="muted">Autonomous discovery in progress (indeterminate stage progression until stop rules trigger).</p>}
        {job.pending_approvals > 0 && <p className="notice"><strong>{job.pending_approvals} unapproved origin(s)</strong> await review in the Discovery workspace. <Link to={`/discovery?job=${job.discovery_job_id ?? ''}`}>Review domain approvals</Link></p>}
        <dl className="metrics">
          <div><dt>Queued</dt><dd>{tc.queued ?? 0}</dd></div>
          <div><dt>Leased</dt><dd>{tc.leased ?? 0}</dd></div>
          <div><dt>Done</dt><dd>{tc.done ?? 0}</dd></div>
          <div><dt>Failed</dt><dd>{tc.failed ?? 0}</dd></div>
        </dl>
        <div className="action-row">
          {job.child_crawl_job_ids.length > 0 && <>
            <button type="button" className="outline" disabled={busy || job.status !== 'pending'} onClick={() => triggerAction('start')}>Start</button>
            <button type="button" className="outline" disabled={busy || job.status !== 'running'} onClick={() => triggerAction('pause')}>Pause</button>
            <button type="button" className="outline" disabled={busy || job.status !== 'paused'} onClick={() => triggerAction('resume')}>Resume</button>
            <button type="button" className="outline" disabled={busy || ['completed', 'partial', 'cancelled'].includes(job.status)} onClick={() => triggerAction('cancel')}>Cancel</button>
            <button type="button" className="outline" disabled={busy || (tc.failed ?? 0) === 0} onClick={() => triggerAction('retry_failed')}>Retry failed ({tc.failed ?? 0})</button>
          </>}
          {job.plan_id && (job.extraction_status === 'failed' || job.extraction_status === 'legacy' || job.mode === 'bulk') &&
            <button type="button" className="primary"
              disabled={busy || !['completed', 'partial'].includes(job.acquisition_status ?? job.status) || (tc.done ?? 0) === 0}
              onClick={triggerExtract}>{job.extraction_status === 'failed' ? 'Retry extraction' : 'Extract records'}</button>}
          <Link className="outline" to={`/datasets/${job.dataset_id}`}>Browse records &amp; evidence</Link>
          <Link className="outline" to={`/graphs/${job.dataset_id}`}>Open graph</Link>
          <Link className="outline" to={`/exports?dataset=${encodeURIComponent(job.dataset_id)}`}>Export data</Link>
        </div>
        {job.stop_reason && (!job.acquisition_failure || job.stop_reason !== job.acquisition_failure.explanation) && <p className="muted">Stop reason: {job.stop_reason}</p>}
      </div>
    </>}
  </ServicePage>
}

export type ProjectSummary = { id: string; title: string; description?: string; resources?: string[] }
export function ProjectList({ projects, filter }: { projects: ProjectSummary[]; filter?: string }) {
  const needle = (filter ?? '').trim().toLowerCase()
  const items = needle ? projects.filter(p => `${p.title} ${p.description ?? ''}`.toLowerCase().includes(needle)) : projects
  if (!items.length) return <p className="muted">No projects match the current filter.</p>
  return <ul className="record-list">{items.map(p => <li key={p.id}>
    <Link to={`/datasets/${p.id}`}>{p.title}</Link>
    {p.description && <span className="muted">{p.description}</span>}
  </li>)}</ul>
}

function extractionLabel(status: string) {
  const labels: Record<string, string> = {
    not_started: 'Waiting for acquisition', not_requested: 'Not requested', running: 'Extracting records',
    completed: 'Extraction complete', partial: 'Extraction partial (required gaps)',
    missing: 'No requested fields verified', failed: 'Extraction failed', legacy: 'Legacy extraction',
    unavailable: 'No acquired pages to extract', interrupted: 'Extraction interrupted', cancelled: 'Cancelled',
  }
  return labels[status] ?? status
}

function coverageLabel(status: string) {
  const labels: Record<string, string> = {
    complete: 'All requested fields verified',
    partial: 'Required complete (optional absent)',
    partial_missing_required: 'Partial (required field missing)',
    missing: 'No fields verified',
    pending: 'Pending extraction',
    failed: 'Coverage unavailable',
    cancelled: 'Cancelled',
  }
  return labels[status] ?? status
}

function fieldLabel(id: string) {
  const labels: Record<string, string> = {
    'page.title': 'Page title', 'page.heading': 'Main heading',
    'page.description': 'Description', 'page.links': 'Visible links',
  }
  return labels[id] ?? id
}

function structuredValue(value: unknown): ReactNode {
  if (value === null || value === undefined) return 'No verified value'
  if (value === '') return <span className="muted" data-empty-string="true">(empty string &quot;&quot;)</span>
  if (typeof value === 'boolean') return <code>{value ? 'true' : 'false'}</code>
  if (typeof value === 'number') return <code>{String(value)}</code>
  if (Array.isArray(value)) return <ul>{value.map((item, index) => <li key={index}>{structuredValue(item)}</li>)}</ul>
  if (typeof value === 'object') {
    if ('text' in value && 'url' in value && typeof value.text === 'string' && typeof value.url === 'string') {
      return <><span>{value.text}</span> <span className="muted">{value.url}</span></>
    }
    return <code>{JSON.stringify(value)}</code>
  }
  return <span>{String(value)}</span>
}

function StructuredRecords({ records, downloadArtifact }: {
  records: StructuredRecordItem[]
  downloadArtifact: (digest: string) => Promise<void>
}) {
  return <section className="panel" aria-label="Structured extraction" data-testid="structured-records-panel">
    <h2>Structured extraction</h2>
    {records.length === 0 && <p className="muted">No structured records on this page.</p>}
    {records.map((record, index) => {
      const fallbackDigest = record.artifact_sha256 ?? record.fields.find(f => f.evidence[0]?.artifact_sha256)?.evidence[0]?.artifact_sha256 ?? ''
      return <article key={`${record.app_job_id ?? 'canonical'}:${record.record_id}:${index}`} data-testid="structured-record-card">
        <h3>{record.source_url}</h3>
        <p className="muted">
          <span className="badge">{record.fields.every(field => field.status === 'missing')
            ? 'Missing-only record' : record.coverage_status ?? record.quality?.status ?? 'record'}</span>
          {record.schema_id && <> · schema {record.schema_id} v{record.schema_version ?? 1}</>}
          {' '}· ID <code>{record.record_id}</code>
        </p>
        <dl>
          {record.fields.map(field => {
            const artSha = field.evidence[0]?.artifact_sha256 || fallbackDigest
            return <div key={field.field_id} data-field-id={field.field_id} data-field-status={field.status}>
              <dt>
                <strong>{fieldLabel(field.field_id)}</strong>{' '}
                <span className="badge">{field.status}</span>
                {field.value_type && <span className="muted"> ({field.value_type})</span>}
              </dt>
              <dd>
                {field.status === 'missing' || field.status === 'conflicting' || field.status === 'conflict' || field.status === 'restricted'
                  ? <span>{field.status === 'missing' ? 'No verified value' : field.status === 'restricted' ? 'Restricted' : 'Conflicting values'}{field.reason ? ` (${field.reason.replaceAll('_', ' ')})` : ''}</span>
                  : structuredValue(field.value)}
                {field.evidence.length > 0 && <details>
                  <summary>{fieldLabel(field.field_id)} source evidence</summary>
                  <ul className="record-list">{field.evidence.map((item, citationIndex) => <li key={`${item.evidence_id ?? item.chunk_id ?? 'ev'}:${citationIndex}`}>
                    <code>{item.quote}</code>
                    <span>{item.source_url}</span>
                    {item.artifact_sha256 && <code className="muted">sha256:{item.artifact_sha256.slice(0, 12)}</code>}
                    {item.offset_basis === 'artifact_utf8_chars' && <span>Artifact characters {item.start}–{item.end}, record {item.record_start}–{item.record_end}. {item.transform}</span>}
                  </li>)}</ul>
                  {artSha && <button type="button" className="outline" onClick={() => void downloadArtifact(artSha)}>
                    Download source artifact
                  </button>}
                </details>}
              </dd>
            </div>
          })}
        </dl>
      </article>
    })}
  </section>
}

export function DatasetDetailPanel({ datasetId }: { datasetId: string }) {
  const signedIn = useSession()
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [offset, setOffset] = useState(0)
  const [dlError, setDlError] = useState<unknown>()

  const detailQuery = useQuery({
    queryKey: ['dataset', datasetId],
    enabled: signedIn && Boolean(datasetId) && datasetId !== 'example',
    queryFn: () => workspaceApi.getDataset(datasetId),
  })
  const recordsQuery = useQuery({
    queryKey: ['dataset-records', datasetId, search, statusFilter, offset],
    enabled: signedIn && Boolean(datasetId) && datasetId !== 'example',
    queryFn: () => workspaceApi.getDatasetRecords(datasetId, { q: search, status: statusFilter, limit: 25, offset }),
  })
  const evidenceQuery = useQuery({
    queryKey: ['dataset-evidence', datasetId],
    enabled: signedIn && Boolean(datasetId) && datasetId !== 'example',
    queryFn: () => workspaceApi.getDatasetEvidence(datasetId),
  })

  if (!signedIn || datasetId === 'example') {
    return <Empty title={signedIn ? 'Select a dataset' : 'Operator sign-in required'}>
      <p>Choose a populated dataset from Projects or Datasets to inspect resolved records, graph links, and visual OCR evidence.</p>
    </Empty>
  }

  const ds: DatasetSummary | undefined = detailQuery.data
  const records: DatasetRecordItem[] = recordsQuery.data?.items ?? []
  const ev = evidenceQuery.data
  return <>
    <ErrorMessage error={detailQuery.error || recordsQuery.error || evidenceQuery.error || dlError} />
    {ds && <div className="panel">
      <h2>Dataset overview: {ds.dataset_id}</h2>
      <dl className="metrics">
        <div><dt>Structured records</dt><dd data-testid="dataset-record-count">{ds.record_count ?? recordsQuery.data?.structured_total ?? 0}</dd></div>
        <div><dt>Entities</dt><dd>{ds.entity_count}</dd></div>
        <div><dt>Relationships</dt><dd>{ds.relationship_count}</dd></div>
        <div><dt>Conflicts</dt><dd>{ds.conflict_count} ({ds.open_conflict_count} open)</dd></div>
        <div><dt>Crawl jobs</dt><dd>{ds.crawl_job_ids.length}</dd></div>
        <div><dt>Discovery jobs</dt><dd>{ds.discovery_jobs.length}</dd></div>
        <div><dt>Visual jobs</dt><dd>{ds.visual_jobs.length}</dd></div>
      </dl>
      <div className="action-row">
        <Link className="primary" to={`/graphs/${ds.dataset_id}`}>Interactive Entity Graph</Link>
        <Link className="outline" to={`/exports?dataset=${encodeURIComponent(ds.dataset_id)}`}>Export JSON / CSV / XLSX / GraphML</Link>
      </div>
    </div>}

    {recordsQuery.data && <StructuredRecords records={recordsQuery.data.structured_items ?? []} downloadArtifact={async digest => {
      setDlError(undefined)
      try { await workspaceApi.downloadDatasetArtifact(datasetId, digest) }
      catch (error) { setDlError(error) }
    }} />}
    <div className="panel">
      <h2>Extracted entity records</h2>
      <div className="action-row">
        <label>Filter records<input value={search} onChange={e => { setSearch(e.target.value); setOffset(0) }} placeholder="Name, domain, or claim value" /></label>
        <label>Status<select value={statusFilter} onChange={e => { setStatusFilter(e.target.value); setOffset(0) }}>
          <option value="">All</option>
          <option value="complete">Complete</option>
          <option value="valid">Valid</option>
          <option value="partial">Partial</option>
          <option value="missing">Missing</option>
          <option value="conflicting">Conflicting</option>
        </select></label>
      </div>
      {records.length ? <div className="table-wrap"><table>
        <thead><tr><th scope="col">Entity</th><th scope="col">Type</th><th scope="col">Status</th><th scope="col">Claims</th><th scope="col">Sources</th></tr></thead>
        <tbody>{records.map(rec => <tr key={rec.entity_id}>
          <td><Link to={`/entities/${encodeURIComponent(rec.entity_id)}?dataset=${encodeURIComponent(datasetId)}`}>{rec.canonical_name}</Link></td>
          <td>{rec.entity_type}</td>
          <td><span className="badge">{rec.validation_status}</span>{rec.conflicts.length > 0 && <span className="badge">{rec.conflicts.length} conflict</span>}</td>
          <td>{[...rec.accepted_claims, ...rec.provisional_claims].map(c => `${c.field_id}: ${String(c.value ?? '')}`).join(' · ') || '—'}</td>
          <td>{rec.source_urls.slice(0, 2).join(', ') || '—'}</td>
        </tr>)}</tbody>
      </table></div> : <p className="muted">No records match this dataset filter yet.</p>}
      {(offset > 0 || recordsQuery.data?.next_offset != null) && <div className="action-row">
        <button type="button" className="outline" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - 25))}>Previous records</button>
        <button type="button" className="outline" disabled={recordsQuery.data?.next_offset == null}
          onClick={() => setOffset(recordsQuery.data?.next_offset ?? offset)}>Next records</button>
      </div>}
    </div>

    {ev && <div className="panel">
      <h2>Evidence &amp; visual OCR verification</h2>
      <dl className="metrics">
        <div><dt>Normalized claim citations</dt><dd>{ev.claim_evidence.length}</dd></div>
        <div><dt>Visual layout pages</dt><dd>{ev.visual_pages.length}</dd></div>
        <div><dt>OCR-verified regions</dt><dd>{ev.verified_visual_regions.length}</dd></div>
        <div><dt>Provisional VLM proposals</dt><dd>{ev.provisional_visual_proposals.length}</dd></div>
      </dl>
      {ev.claim_evidence.length > 0 && <>
        <h3>Claim evidence</h3>
        <ul className="record-list">{ev.claim_evidence.slice(0, 15).map((item, idx) => <li key={idx}>
          <strong>{String(item.entity_name)}</strong> · <span>{String(item.field_id)} = {String(item.value ?? '')}</span>
          <span className="muted">“{String(item.quote ?? '')}”</span>
          {Boolean(item.artifact_sha256) && <button type="button" className="outline" onClick={async () => {
            setDlError(undefined)
            try { await workspaceApi.downloadDatasetArtifact(datasetId, String(item.artifact_sha256)) }
            catch (err) { setDlError(err) }
          }}>Artifact {String(item.artifact_sha256).slice(0, 10)}</button>}
        </li>)}</ul>
      </>}
      {ev.verified_visual_regions.length > 0 && <>
        <h3>OCR-verified visual evidence</h3>
        <ul className="record-list">{ev.verified_visual_regions.slice(0, 10).map((vr, idx) => <li key={idx}>
          <span className="badge">ocr_verified_region</span>
          <span>Page {String(vr.page)}</span>
          <span className="muted">{JSON.stringify(vr.verified_span ?? vr.visual_evidence)}</span>
        </li>)}</ul>
      </>}
      {ev.provisional_visual_proposals.length > 0 && <>
        <h3>Provisional model proposals (unverified)</h3>
        <ul className="record-list">{ev.provisional_visual_proposals.slice(0, 10).map((pp, idx) => <li key={idx}>
          <span className="badge">provisional_model_proposal</span>
          <span>Model {String(pp.model ?? 'local')} · Page {String(pp.page)}</span>
          <span className="muted">{JSON.stringify(pp.proposal)}</span>
        </li>)}</ul>
      </>}
    </div>}
  </>
}

export function Projects({ project, title = 'Projects' }: { project?: ProjectSummary; title?: string }) {
  const { projectId, datasetId } = useParams()
  const activeId = projectId ?? datasetId ?? project?.id
  const signedIn = useSession()
  const [filter, setFilter] = useState('')
  const datasetsQuery = useQuery({
    queryKey: ['datasets', filter],
    enabled: signedIn && !activeId,
    queryFn: () => workspaceApi.listDatasets(filter, 0, 25),
  })

  if (activeId) {
    return <ServicePage service="projects" title={activeId === 'example' ? title : `Dataset ${activeId}`}>
      <DatasetDetailPanel datasetId={activeId} />
    </ServicePage>
  }

  const items = (datasetsQuery.data?.items ?? []).map(d => ({
    id: d.dataset_id,
    title: d.dataset_id,
    description: `${d.record_count ?? 0} records · ${d.entity_count} entities · ${d.relationship_count} relationships · ${d.conflict_count} conflicts`,
  }))

  return <ServicePage service="projects" title={title}>
    <ErrorMessage error={datasetsQuery.error} />
    {signedIn ? <div className="panel">
      <label>Filter datasets<input value={filter} onChange={e => setFilter(e.target.value)} placeholder="Search dataset ID" /></label>
      <ProjectList projects={items} filter={filter} />
    </div> : <Empty title="Sign in to browse datasets"><p>Sign in with your operator password to list and inspect extracted datasets.</p></Empty>}
  </ServicePage>
}

export type ImportPreview = {
  columns: string[]
  rows: { id: string; values: string[]; valid: boolean; error?: string }[]
}
export function PreviewTable({ preview }: { preview: ImportPreview }) {
  return <div className="table-wrap"><table>
    <thead><tr><th scope="col">#</th>{preview.columns.map(col => <th key={col} scope="col">{col}</th>)}<th scope="col">Validation</th></tr></thead>
    <tbody>{preview.rows.map(row => <tr key={row.id}>
      <td>{row.id}</td>
      {row.values.map((v, i) => <td key={i}>{v}</td>)}
      <td><span className="badge">{row.valid ? (row.error || 'valid') : (row.error || 'invalid')}</span></td>
    </tr>)}</tbody>
  </table></div>
}

async function fileToBase64(file: File): Promise<string> {
  const bytes = new Uint8Array(await file.arrayBuffer())
  let bin = ''
  for (let i = 0; i < bytes.length; i += 8192) {
    bin += String.fromCharCode(...bytes.subarray(i, i + 8192))
  }
  return btoa(bin)
}

export function ImportWorkspace() {
  const signedIn = useSession()
  const navigate = useNavigate()
  const [file, setFile] = useState<File | null>(null)
  const [pastedUrls, setPastedUrls] = useState('')
  const [urlColumn, setUrlColumn] = useState('')
  const [sheetName, setSheetName] = useState('')
  const [datasetId, setDatasetId] = useState('ds_bulk_import')
  const [prompt, setPrompt] = useState('Bulk URL extraction batch')
  const [preview, setPreview] = useState<BulkPreviewData | null>(null)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<unknown>()

  async function handleValidate(event: React.FormEvent) {
    event.preventDefault()
    if (!signedIn || pending) return
    setPending(true); setError(undefined)
    try {
      const isXlsx = Boolean(file && file.name.toLowerCase().endsWith('.xlsx'))
      const res = await workspaceApi.parseBulk({
        filename: file?.name ?? 'urls.txt',
        raw_text: file ? (isXlsx ? null : await file.text()) : pastedUrls,
        content_base64: file && isXlsx ? await fileToBase64(file) : null,
        url_column: urlColumn.trim() || null,
        sheet_name: sheetName.trim() || null,
      })
      setPreview(res)
    } catch (e) { setError(e) } finally { setPending(false) }
  }

  async function handleSubmitBatch() {
    if (!signedIn || !preview || !preview.authorized_urls.length || pending) return
    setPending(true); setError(undefined)
    try {
      const batch = preview.authorized_urls.slice(0, 500)
      const created = await workspaceApi.submitBulk({
        mode: 'bulk',
        dataset_id: datasetId.trim() || 'ds_bulk_import',
        prompt: prompt.trim() || 'Bulk URL extraction batch',
        seeds: batch,
        authorized_origins: preview.authorized_origins,
        start_immediately: true,
      })
      navigate(`/chats/${created.id}`)
    } catch (e) { setError(e) } finally { setPending(false) }
  }

  const canValidate = signedIn && !pending && Boolean(file || pastedUrls.trim())
  return <ServicePage service="imports" title="Bulk URL & Spreadsheet Import">
    <form className="panel form-stack" onSubmit={handleValidate}>
      <label>Choose CSV or Excel file<input type="file" accept=".csv,.txt,.xlsx" onChange={event => {
        setFile(event.target.files?.[0] ?? null)
        setPreview(null)
      }} /></label>
      {file && <p className="notice">{file.name} · selected locally ({Math.max(1, Math.round(file.size / 1024))} KiB)</p>}
      <label>Or paste target URLs (one per line)<textarea rows={4} value={pastedUrls} onChange={e => setPastedUrls(e.target.value)} placeholder="https://example.com/page-1" /></label>
      <div className="fields">
        <label>URL column name (optional)<input value={urlColumn} onChange={e => setUrlColumn(e.target.value)} placeholder="Auto-detect url / website" /></label>
        <label>Excel sheet name (optional)<input value={sheetName} onChange={e => setSheetName(e.target.value)} placeholder="First sheet" /></label>
      </div>
      <ErrorMessage error={error} />
      <div className="action-row">
        <button type="submit" className="primary" disabled={!canValidate}>{pending ? 'Validating…' : 'Upload and validate'}</button>
        {!signedIn && <span className="muted">Sign in required before uploading to the gateway.</span>}
      </div>
    </form>

    {preview && <div className="panel">
      <h2>Import preview ({preview.format})</h2>
      <dl className="metrics">
        <div><dt>Total rows</dt><dd>{preview.total_rows}</dd></div>
        <div><dt>Valid unique URLs</dt><dd>{preview.valid_count}</dd></div>
        <div><dt>Authorized URLs</dt><dd>{preview.authorized_urls.length}</dd></div>
        <div><dt>Duplicates</dt><dd>{preview.duplicate_count}</dd></div>
        <div><dt>Invalid</dt><dd>{preview.invalid_count}</dd></div>
      </dl>
      {preview.rows_truncated && <p className="notice">Showing first 250 preview rows. Submitting will enqueue up to 500 of the {preview.authorized_urls.length} authorized URLs.</p>}
      {preview.unapproved_origins.length > 0 && <p className="notice error">Unapproved origins excluded by gateway policy: {preview.unapproved_origins.join(', ')}</p>}
      <PreviewTable preview={{
        columns: ['URL', 'Origin', 'Label'],
        rows: preview.rows.slice(0, 50).map(r => ({
          id: String(r.row_number),
          values: [r.canonical_url || r.raw_url, r.origin_url || '—', r.label || '—'],
          valid: r.valid && r.authorized,
          error: !r.valid ? (r.error ?? 'invalid') : r.duplicate ? 'duplicate' : !r.authorized ? 'unapproved_origin' : 'authorized',
        })),
      }} />
      <div className="form-stack">
        <div className="fields">
          <label>Target dataset ID<input value={datasetId} onChange={e => setDatasetId(e.target.value)} /></label>
          <label>Batch label / prompt<input value={prompt} onChange={e => setPrompt(e.target.value)} /></label>
        </div>
        <button type="button" className="primary" disabled={!preview.authorized_urls.length || pending} onClick={handleSubmitBatch}>
          Submit {Math.min(500, preview.authorized_urls.length)} authorized targets
        </button>
      </div>
    </div>}
  </ServicePage>
}

export type Target = { id: string; url: string; source: Source; title?: string }
export function Targets({ items, selection, toggle }: { items: Target[]; selection: Set<string>; toggle: (id: string) => void }) {
  if (!items.length) return <p className="muted">No candidate origins queued.</p>
  return <ul className="record-list">{items.map(t => <li key={t.id}>
    <label className="check"><input type="checkbox" checked={selection.has(t.id)} onChange={() => toggle(t.id)} /><span>{t.title ?? t.url}</span></label>
    <span className="muted">{t.url}</span>
  </li>)}</ul>
}

export function Discovery() {
  const signedIn = useSession()
  const queryClient = useQueryClient()
  const [searchParams] = useSearchParams()
  const [prompt, setPrompt] = useState('Find official company product pages and pricing')
  const [datasetId, setDatasetId] = useState('ds_discovery')
  const [seedText, setSeedText] = useState('')
  const [domainsText, setDomainsText] = useState('')
  const [allowSearch, setAllowSearch] = useState(false)
  const [allowQueryTx, setAllowQueryTx] = useState(false)
  const [selectedJobId, setSelectedJobId] = useState(searchParams.get('job') ?? '')
  const [selectedOrigins, setSelectedOrigins] = useState<Set<string>>(new Set())
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<unknown>()
  const [feedback, setFeedback] = useState<string>()

  const providersQuery = useQuery({
    queryKey: ['discovery-providers'],
    enabled: signedIn,
    queryFn: () => workspaceApi.listDiscoveryProviders(),
  })
  const jobsQuery = useQuery({
    queryKey: ['discovery-jobs'],
    enabled: signedIn,
    queryFn: () => workspaceApi.listDiscoveryJobs(undefined, 20),
  })
  const detailQuery = useQuery({
    queryKey: ['discovery-job', selectedJobId],
    enabled: signedIn && Boolean(selectedJobId),
    queryFn: () => workspaceApi.getDiscoveryJob(selectedJobId),
  })
  const approvalsQuery = useQuery({
    queryKey: ['discovery-approvals', selectedJobId],
    enabled: signedIn && Boolean(selectedJobId),
    queryFn: () => workspaceApi.listDiscoveryApprovals(selectedJobId),
  })

  async function handlePlanDiscovery(event: React.FormEvent) {
    event.preventDefault()
    if (!signedIn || busy) return
    setBusy(true); setError(undefined); setFeedback(undefined)
    try {
      const seeds = seedText.trim().split(/\s+/).filter(Boolean)
      const known = domainsText.trim().split(/[\s,]+/).filter(Boolean)
      const res = await workspaceApi.planDiscovery({
        prompt,
        dataset_id: datasetId.trim() || 'ds_discovery',
        seed_urls: seeds,
        known_domains: known,
        authorized_origins: seeds.map(s => new URL(s).origin + '/'),
        allow_external_search: allowSearch,
        allow_query_transmission: allowQueryTx,
        search_spend_approved: false,
        max_search_spend_microusd: 0,
      })
      const jid = String((res.state as Record<string, unknown>)?.job_id ?? '')
      if (jid) setSelectedJobId(jid)
      setFeedback(`Discovery plan created (${jid}). Click Run Discovery to execute bounded search/mapping.`)
      await queryClient.invalidateQueries({ queryKey: ['discovery-jobs'] })
    } catch (e) { setError(e) } finally { setBusy(false) }
  }

  async function actDiscovery(action: 'run' | 'resume' | 'visual') {
    if (!selectedJobId || busy) return
    setBusy(true); setError(undefined); setFeedback(undefined)
    try {
      if (action === 'run') await workspaceApi.runDiscoveryJob(selectedJobId)
      if (action === 'resume') await workspaceApi.resumeDiscoveryJob(selectedJobId)
      if (action === 'visual') await workspaceApi.processDiscoveryVisual(selectedJobId, false)
      setFeedback(`Discovery action "${action}" finished.`)
    } catch (e) {
      setError(e)
    } finally {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['discovery-job', selectedJobId] }),
        queryClient.invalidateQueries({ queryKey: ['discovery-approvals', selectedJobId] }),
        queryClient.invalidateQueries({ queryKey: ['discovery-jobs'] }),
      ])
      setBusy(false)
    }
  }

  async function handleApproveSelected() {
    if (!selectedJobId || !selectedOrigins.size || busy) return
    setBusy(true); setError(undefined)
    try {
      await workspaceApi.approveDiscoveryOrigins(selectedJobId, [...selectedOrigins])
      setSelectedOrigins(new Set())
      setFeedback(`Approved ${selectedOrigins.size} origin(s). You may now Resume acquisition.`)
      await queryClient.invalidateQueries({ queryKey: ['discovery-approvals', selectedJobId] })
      await queryClient.invalidateQueries({ queryKey: ['discovery-job', selectedJobId] })
    } catch (e) { setError(e) } finally { setBusy(false) }
  }

  const jobsList = jobsQuery.data?.jobs ?? []
  const approvals = approvalsQuery.data?.approvals ?? []
  const pendingApprovals = approvals.filter(a => !a.approved)
  const targetItems: Target[] = pendingApprovals.map(a => ({
    id: String(a.origin),
    url: String(a.origin),
    title: `${String(a.origin)} (${Array.isArray(a.candidate_urls) ? a.candidate_urls.length : 0} URLs)`,
    source: { id: String(a.manifest_id), label: 'Discovery candidate manifest', url: String(a.origin) },
  }))

  return <ServicePage service="discovery" title="Zero-URL Autonomous Discovery">
    <ErrorMessage error={providersQuery.error || jobsQuery.error || detailQuery.error || error} />
    {feedback && <p className="notice" role="status">{feedback}</p>}
    {signedIn && <div className="feature-columns">
      <div className="panel">
        <h2>Plan discovery</h2>
        <form className="form-stack" onSubmit={handlePlanDiscovery}>
          <label>Objective<textarea rows={3} value={prompt} onChange={e => setPrompt(e.target.value)} required /></label>
          <label>Dataset ID<input value={datasetId} onChange={e => setDatasetId(e.target.value)} /></label>
          <label>Optional seed URLs<textarea rows={2} value={seedText} onChange={e => setSeedText(e.target.value)} placeholder="Leave empty for Zero-URL mode" /></label>
          <label>Known domains (optional)<input value={domainsText} onChange={e => setDomainsText(e.target.value)} placeholder="example.com" /></label>
          <label className="check"><input type="checkbox" checked={allowSearch} onChange={e => setAllowSearch(e.target.checked)} /><span>Allow external search providers</span></label>
          <label className="check"><input type="checkbox" checked={allowQueryTx} onChange={e => setAllowQueryTx(e.target.checked)} /><span>Confirm query transmission consent (INR 0 paid spend limit)</span></label>
          <button type="submit" className="primary" disabled={busy}>Create discovery plan</button>
        </form>
        {providersQuery.data && <pre>{JSON.stringify(providersQuery.data, null, 2)}</pre>}
      </div>
      <div className="panel">
        <h2>Discovery jobs &amp; domain approvals</h2>
        <label>Select discovery job<select value={selectedJobId} onChange={e => setSelectedJobId(e.target.value)}>
          <option value="">-- Choose a job --</option>
          {jobsList.map(j => <option key={String(j.job_id)} value={String(j.job_id)}>{String(j.job_id)} ({String(j.status)})</option>)}
        </select></label>
        {selectedJobId && <>
          <div className="action-row">
            <button type="button" className="primary" disabled={busy} onClick={() => actDiscovery('run')}>Run Discovery</button>
            <button type="button" className="outline" disabled={busy} onClick={() => actDiscovery('resume')}>Resume after approval</button>
            <button type="button" className="outline" disabled={busy} onClick={() => actDiscovery('visual')}>Process Visual Handoff</button>
          </div>
          {pendingApprovals.length > 0 && <>
            <h3>Awaiting explicit domain approval</h3>
            <Targets items={targetItems} selection={selectedOrigins} toggle={id => {
              const next = new Set(selectedOrigins)
              if (next.has(id)) next.delete(id); else next.add(id)
              setSelectedOrigins(next)
            }} />
            <button type="button" className="primary" disabled={!selectedOrigins.size || busy} onClick={handleApproveSelected}>
              Approve selected origins ({selectedOrigins.size})
            </button>
          </>}
          {detailQuery.data && <pre>{JSON.stringify(detailQuery.data, null, 2)}</pre>}
        </>}
      </div>
    </div>}
  </ServicePage>
}

export function PlanDraft() {
  const signedIn = useSession()
  const navigate = useNavigate()
  const location = useLocation()
  const reviewDraft = (location.state as { review?: WorkspacePlanReview } | null)?.review
  const [prompt, setPrompt] = useState(reviewDraft?.original_objective ?? 'Product name and price and company name')
  const [datasetId, setDatasetId] = useState(reviewDraft?.dataset_id ?? 'ds_mode_a')
  const [origins, setOrigins] = useState(reviewDraft?.seeds.join('\n') ?? 'https://example.com/')
  const [schemaId, setSchemaId] = useState('default')
  const [fields, setFields] = useState<ExtractionField[]>([])
  const [schemaJson, setSchemaJson] = useState('')
  const [feedback, setFeedback] = useState('')
  const [gatewayPlan, setGatewayPlan] = useState<WorkspacePlanReview | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<unknown>()

  async function handleGatewayApprove() {
    if (!signedIn || busy) return
    setBusy(true); setError(undefined)
    try {
      const parsedSeeds = origins.trim().split(/[\s,]+/).filter(Boolean).map(v => new URL(v).href)
      const authOrigins = [...new Set(parsedSeeds.map(u => new URL(u).origin + '/'))]
      const kindMap: Record<string, string> = { str: 'text', int: 'integer', float: 'float', bool: 'boolean', date: 'date', list: 'list', url: 'url', json: 'json' }
      const configuredSchema: unknown = schemaJson.trim() ? JSON.parse(schemaJson) : undefined
      if (schemaJson.trim() && (configuredSchema === null || typeof configuredSchema !== 'object' || Array.isArray(configuredSchema))) {
        throw new Error('Enter an extraction objective as a JSON object.')
      }
      const customSchema = configuredSchema ?? (fields.length > 0 ? {
        record_type: 'record',
        schema_id: schemaId.trim() || 'default',
        output: 'json',
        fields: fields.map(f => ({
          field_id: f.field_id.trim(),
          labels: [f.field_id.trim().replaceAll('_', ' ').replaceAll('.', ' ')],
          kind: kindMap[f.value_type] ?? 'text',
          required: f.required,
        })),
      } : undefined)
      const plan = await workspaceApi.planWorkspace({
        ...reviewDraft?.crawl_budget,
        prompt,
        dataset_id: datasetId.trim() || 'ds_mode_a',
        seeds: parsedSeeds,
        authorized_origins: authOrigins,
        ...(customSchema ? { custom_schema: customSchema as Schema['WorkspacePlanInput']['custom_schema'] } : {}),
      })
      setGatewayPlan(plan)
      setFeedback(plan.valid ? 'Schema validated. Review the interpreted fields before starting.' : 'Schema review required before this job can start.')
    } catch (e) { setError(e) } finally { setBusy(false) }
  }

  async function handleLaunchModeA() {
    if (!signedIn || !gatewayPlan?.valid || busy) return
    setBusy(true); setError(undefined)
    try {
      const created = await workspaceApi.createWorkspaceJob({
        mode: 'prompt_url',
        dataset_id: String(gatewayPlan.dataset_id),
        plan_id: String(gatewayPlan.plan_id),
        prompt,
        start_immediately: true,
      })
      navigate(`/chats/${created.id}`)
    } catch (e) { setError(e) } finally { setBusy(false) }
  }

  const interpreted = gatewayPlan ?? reviewDraft
  const unresolved = reviewDraft?.unresolved_requirements ?? interpreted?.unresolved_requirements ?? []
  return <ServicePage service="ai" title={reviewDraft ? 'Review extraction schema' : 'Draft a mining plan'}><form className="panel form-stack" onChange={() => setGatewayPlan(null)} onSubmit={event => {
    event.preventDefault()
    const fieldErrors = validateExtractionFields(fields)
    if (fieldErrors.length) { setFeedback(fieldErrors[0]); return }
    try {
      const items = origins.trim().split(/[\s,]+/).filter(Boolean).map(v => new URL(v).origin + '/')
      if (!items.length) throw new Error('Enter at least one seed URL.')
      setFeedback('Local draft validated for ' + items.length + ' origin(s).')
    } catch (err) { setFeedback(err instanceof Error ? err.message : 'Invalid origins.') }
  }}>
    <label>Natural-language extraction requirements<textarea maxLength={12000} rows={4} value={prompt} onChange={e => setPrompt(e.target.value)} /></label>
    <label>Dataset identifier<input value={datasetId} onChange={e => setDatasetId(e.target.value)} maxLength={64} /></label>
    <label>Seed URLs<textarea value={origins} onChange={event => setOrigins(event.target.value)} required /></label>
    {interpreted && <section aria-label="Interpreted extraction objective">
      <h2>Interpreted fields</h2>
      {interpreted.interpreted_objective.fields.length ? <ul>{interpreted.interpreted_objective.fields.map(field =>
        <li key={field.field_id}>{field.field_id} · {field.kind} · {field.required ? 'Required' : 'Optional'}</li>
      )}</ul> : <p>No fields recognized yet.</p>}
      <p>Cardinality: {interpreted.interpreted_objective.cardinality}. Record key: {interpreted.interpreted_objective.primary_key_fields.join(', ') || 'None specified'}. Strategy: {interpreted.extraction_strategy === 'offline_css_selectors' ? 'Offline CSS selectors' : 'Semantic labels'}.</p>
      {!!unresolved.length && <><h3>Unresolved requirements from the original draft</h3><ul>{unresolved.map((entry, index) => <li key={index}>{entry}</li>)}</ul></>}
      {!!interpreted.unsupported_requirements.length && <><h3>Unsupported requirements</h3><ul>{interpreted.unsupported_requirements.map(entry => <li key={entry}>{entry.replaceAll('_', ' ')}</li>)}</ul></>}
    </section>}
    <label>Explicit objective JSON
      <textarea value={schemaJson} onChange={event => setSchemaJson(event.target.value)} rows={9} maxLength={32768}
        aria-describedby="explicit-objective-help" disabled={!signedIn} spellCheck={false} />
    </label>
    <p id="explicit-objective-help">An explicit objective can declare field types, cardinality, primary key fields, and optional repeating CSS selectors. JSON overrides the field editor below.</p>
    {signedIn && interpreted && <button type="button" className="outline" onClick={() => {
      setSchemaJson(JSON.stringify(interpreted.interpreted_objective, null, 2))
      setGatewayPlan(null)
    }}>Copy interpreted fields to editor</button>}
    <label>Extraction schema identifier<input maxLength={64} value={schemaId} onChange={event => setSchemaId(event.target.value)} /></label>
    <ExtractionSchemaEditor fields={fields} setFields={setFields} />
    <BrowserWorkflowEditor />
    <ErrorMessage error={error} />
    <div className="action-row">
      <button type="submit" className="outline">Validate local draft</button>
      <button type="button" className="primary" disabled={!signedIn || busy} onClick={handleGatewayApprove}>Approve with gateway</button>
      {gatewayPlan && Boolean(gatewayPlan.valid) && <button type="button" className="primary" disabled={busy} onClick={handleLaunchModeA}>Create &amp; start workspace job</button>}
    </div>
    <p role="status">{feedback}</p>
    <Link to="/planner">Open manual crawl planner</Link>
  </form></ServicePage>
}

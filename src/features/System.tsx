import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, NavLink, useParams } from 'react-router-dom'
import { api, payload, session } from '../services/api'
import { availability, useCapabilities } from '../services/capabilities'
import { workspaceApi } from '../services/workspaceApi'
import { ErrorMessage, Page } from '../shared/ui'
import { RequireOperator } from './Auth'
import { Preferences } from './future/SettingsForms'

export function Monitor() {
  return <Page title="Engine Monitor" intro="Current health, queue activity and provider availability from DeepOSINT.">
    <RequireOperator><Telemetry /><OperationalPanel /></RequireOperator>
  </Page>
}

function Telemetry() {
  const cap = useCapabilities()
  const monitor = useQuery({ queryKey: ['monitor'], refetchInterval: 15_000, queryFn: async ({ signal }) => payload(await api.GET('/api/v1/monitor', { signal })) })
  const health = useQuery({ queryKey: ['health', true], refetchInterval: 30_000, queryFn: async ({ signal }) => payload(await api.GET('/api/v1/health', { signal })) })
  return <>
    <section className="panel"><h2>Gateway telemetry</h2>
      <ErrorMessage error={monitor.error ?? health.error} />
      {(monitor.isPending || health.isPending) && <p role="status">Retrieving engine telemetry…</p>}
      <dl className="metrics">
        <div><dt>Gateway</dt><dd>{health.data?.status ?? 'Unavailable'}</dd></div>
        <div><dt>Scheduler</dt><dd>{monitor.data ? monitor.data.scheduler ? 'Ready' : 'Unavailable' : 'Unknown'}</dd></div>
        <div><dt>Queued jobs</dt><dd>{monitor.data?.queued_jobs ?? 'Unknown'}</dd></div>
        <div><dt>Storage</dt><dd>{health.data?.providers?.storage ?? 'Unknown'}</dd></div>
      </dl>
    </section>
    <section className="panel"><h2>Capabilities</h2><ErrorMessage error={cap.error} />
      {cap.data && <dl className="key-values">{Object.entries(cap.data).map(([feature, status]) => <div key={feature}><dt>{feature === 'browser_use' ? 'Browser-Use' : feature.replaceAll('_', ' ')}</dt><dd>{availability(status)}</dd></div>)}</dl>}
    </section>
  </>
}

function OperationalPanel() {
  const queryClient = useQueryClient()
  const [backupId, setBackupId] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<string>()
  const [err, setErr] = useState<unknown>()

  const diagQuery = useQuery({ queryKey: ['diagnostics-full'], queryFn: () => workspaceApi.getFullDiagnostics() })
  const bkpQuery = useQuery({ queryKey: ['ops-backups'], queryFn: () => workspaceApi.listBackups() })
  const stgQuery = useQuery({ queryKey: ['ops-storage'], queryFn: () => workspaceApi.getStorageReport() })

  async function refreshOps() {
    await queryClient.invalidateQueries({ queryKey: ['diagnostics-full'] })
    await queryClient.invalidateQueries({ queryKey: ['ops-backups'] })
    await queryClient.invalidateQueries({ queryKey: ['ops-storage'] })
  }

  async function doBackup() {
    setBusy(true); setErr(undefined); setMsg(undefined)
    try {
      const created = await workspaceApi.createBackup(backupId.trim() || undefined, 'UI manual backup')
      setBackupId('')
      setMsg(`Created hot backup ${String(created.backup_id)} (Neo4j verified: ${String(created.neo4j_backup_verified)}).`)
      await refreshOps()
    } catch (e) { setErr(e) } finally { setBusy(false) }
  }

  async function doVerifyRestore(id: string, kind: 'verify' | 'restore-test') {
    setBusy(true); setErr(undefined); setMsg(undefined)
    try {
      const res = kind === 'verify' ? await workspaceApi.verifyBackup(id) : await workspaceApi.restoreTestBackup(id)
      setMsg(kind === 'verify'
        ? `Backup ${id}: SHA-256 checksums verified (${String(res.verified_files)} files).`
        : `Isolated restore test passed (${String(res.entities_restored)} entities, ${String(res.artifacts_verified)} artifacts).`)
    } catch (e) { setErr(e) } finally { setBusy(false) }
  }

  async function doRetention(confirm: boolean) {
    setBusy(true); setErr(undefined); setMsg(undefined)
    try {
      const res = await workspaceApi.runRetentionCleanup(confirm, 0)
      const orphanCount = Array.isArray((res.plan as Record<string, unknown>)?.orphan_digests)
        ? ((res.plan as Record<string, unknown>).orphan_digests as unknown[]).length
        : 0
      setMsg(confirm
        ? `Retention cleanup deleted ${String(res.deleted)} orphan file(s), freed ${String(res.freed_bytes)} bytes.`
        : `Dry-run retention check found ${orphanCount} orphan file(s); 0 deleted.`)
      await refreshOps()
    } catch (e) { setErr(e) } finally { setBusy(false) }
  }

  const diag = diagQuery.data
  const backups = bkpQuery.data?.items ?? []
  const stg = stgQuery.data
  return <>
    <ErrorMessage error={diagQuery.error || bkpQuery.error || stgQuery.error || err} />
    {msg && <p className="notice" role="status">{msg}</p>}
    {diag && <section className="panel">
      <h2>Live host &amp; dependency diagnostics ({diag.overall_status})</h2>
      <dl className="key-values">{Object.entries(diag.components).map(([name, info]) => <div key={name}>
        <dt>{name}</dt>
        <dd><span className="badge">{String(info.status)}</span> {String(info.detail ?? info.name ?? '')}</dd>
      </div>)}</dl>
    </section>}
    <section className="panel">
      <h2>Backups, isolated restore &amp; storage retention</h2>
      {stg && <dl className="metrics">
        <div><dt>Artifact files</dt><dd>{String(stg.total_files ?? 0)}</dd></div>
        <div><dt>Protected digests</dt><dd>{String(stg.protected_digests ?? 0)}</dd></div>
        <div><dt>Orphan artifacts</dt><dd>{String(stg.orphan_files ?? 0)}</dd></div>
      </dl>}
      <div className="action-row">
        <label>Backup name (optional)<input value={backupId} onChange={e => setBackupId(e.target.value)} placeholder="auto-generated" /></label>
        <button type="button" className="primary" disabled={busy} onClick={doBackup}>Create coordinated backup</button>
        <button type="button" className="outline" disabled={busy} onClick={() => doRetention(false)}>Retention dry-run</button>
        <button type="button" className="outline" disabled={busy} onClick={() => doRetention(true)}>Clean verified orphans</button>
      </div>
      {backups.length > 0 && <ul className="record-list">{backups.map(b => <li key={String(b.backup_id)}>
        <strong>{String(b.backup_id)}</strong>
        <span className="muted">{String(b.created_at ?? '')}</span>
        <button type="button" className="outline" disabled={busy} onClick={() => doVerifyRestore(String(b.backup_id), 'verify')}>Verify SHA-256</button>
        <button type="button" className="outline" disabled={busy} onClick={() => doVerifyRestore(String(b.backup_id), 'restore-test')}>Isolated restore test</button>
      </li>)}</ul>}
    </section>
  </>
}

const sections = ['general', 'profile', 'models', 'integrations', 'crawling', 'privacy', 'notifications', 'api'] as const
export function SettingsPage() {
  const { section } = useParams()
  return <Page title="Settings"><nav className="tabs" aria-label="Settings sections">
    {sections.map(item => <NavLink key={item} to={'/settings/' + item}>{item === 'api' ? 'API' : item[0].toUpperCase() + item.slice(1)}</NavLink>)}
  </nav>
    {section === 'general' || section === 'crawling' ? <RequireOperator><EngineSettings /></RequireOperator>
      : section === 'api' ? <section className="panel"><h2>API access</h2><p>The frontend uses the same-origin <code>/api/v1</code> gateway and operator sign-in.</p><Link to="/monitor">Check gateway telemetry</Link></section>
        : <Preferences key={section} section={section ?? ''} />}
  </Page>
}
function EngineSettings() {
  const [revokeMsg, setRevokeMsg] = useState<string>()
  const [revokeErr, setRevokeErr] = useState<unknown>()
  const data = useQuery({ queryKey: ['engine-settings'], queryFn: async ({ signal }) => payload(await api.GET('/api/v1/settings/engine', { signal })) })
  return <section className="panel"><h2>Read-only engine settings</h2><ErrorMessage error={data.error || revokeErr} />
    {revokeMsg && <p className="notice" role="status">{revokeMsg}</p>}
    {data.isPending && <p role="status">Loading engine settings…</p>}
    {data.data && <dl className="key-values">{Object.entries(data.data).map(([key, value]) => <div key={key}><dt>{key.replaceAll('_', ' ')}</dt><dd>{Array.isArray(value) ? value.join(', ') || 'No configured origins' : String(value)}</dd></div>)}</dl>}
    <div className="action-row">
      <button type="button" className="outline" onClick={async () => {
        try {
          const res = await workspaceApi.revokeAllSessions()
          setRevokeMsg(`Revoked ${res.revoked_sessions} active session(s); signing out locally…`)
          session.set()
        } catch (e) { setRevokeErr(e) }
      }}>Revoke all sessions</button>
    </div>
  </section>
}

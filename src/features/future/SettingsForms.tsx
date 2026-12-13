import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { type Schema } from '../../services/api'
import { useSession } from '../../services/capabilities'
import { useIntegration } from '../../services/registry'
import { workspaceApi, type CredentialRecord } from '../../services/workspaceApi'
import { Empty, ErrorMessage } from '../../shared/ui'

export function Preferences({ section }: { section: string }) {
  const signedIn = useSession()
  const info = useIntegration(section === 'notifications' ? 'notifications' : 'models')
  const queryClient = useQueryClient()
  const [slotName, setSlotName] = useState('tavily_api_key')
  const [customSlotName, setCustomSlotName] = useState('')
  const [secretVal, setSecretVal] = useState('')
  const [removeEnv, setRemoveEnv] = useState(false)
  const [statusMsg, setStatusMsg] = useState<string>()
  const [error, setError] = useState<unknown>()
  const [busy, setBusy] = useState(false)

  // ADIE-02 Model Endpoint & Profile form state
  const [epId, setEpId] = useState('local_custom_oai')
  const [epName, setEpName] = useState('Local OpenAI-Compatible')
  const [epEnv, setEpEnv] = useState<'local_dev' | 'company_production'>('local_dev')
  const [epProto, setEpProto] = useState<'ollama_native' | 'openai_compatible'>('openai_compatible')
  const [epUrl, setEpUrl] = useState('http://127.0.0.1:11434/v1')
  const [epCredRef, setEpCredRef] = useState('')
  const [epTransferApproved, setEpTransferApproved] = useState(false)
  const [discoveredModels, setDiscoveredModels] = useState<Array<Record<string, unknown>>>([])

  const [profId, setProfId] = useState('custom_model_profile')
  const [profEpId, setProfEpId] = useState('local_ollama')
  const [profModelId, setProfModelId] = useState('qwen3:4b')
  const [profRole, setProfRole] = useState<
    | 'primary_controller'
    | 'structured_extraction'
    | 'lightweight_classification'
    | 'domain_healthcare'
    | 'visual_understanding'
    | 'compatible_extraction_fallback'
  >('compatible_extraction_fallback')
  const [profCtx, setProfCtx] = useState(16384)
  const [profOut, setProfOut] = useState(768)

  const modelOverviewQuery = useQuery({
    queryKey: ['model-overview'],
    enabled: signedIn && section !== 'notifications',
    queryFn: () => workspaceApi.getModelOverview(),
  })

  const providersQuery = useQuery({
    queryKey: ['providers'],
    enabled: signedIn,
    queryFn: () => workspaceApi.getProviders(),
  })
  const credsQuery = useQuery({
    queryKey: ['credentials'],
    enabled: signedIn,
    queryFn: () => workspaceApi.listCredentials(),
  })
  const prefsQuery = useQuery({
    queryKey: ['runtime-settings'],
    enabled: signedIn,
    queryFn: () => workspaceApi.getRuntimeSettings(),
  })

  async function refreshAll() {
    await queryClient.invalidateQueries({ queryKey: ['providers'] })
    await queryClient.invalidateQueries({ queryKey: ['credentials'] })
    await queryClient.invalidateQueries({ queryKey: ['runtime-settings'] })
    await queryClient.invalidateQueries({ queryKey: ['model-overview'] })
  }

  async function saveSecret(event: React.FormEvent) {
    event.preventDefault()
    const targetSlot = customSlotName.trim() || slotName
    if (!secretVal.trim() || busy) return
    setBusy(true); setError(undefined); setStatusMsg(undefined)
    try {
      const rec = await workspaceApi.setCredential(targetSlot, secretVal.trim())
      setSecretVal('')
      setCustomSlotName('')
      setStatusMsg(`Saved ${rec.name} encrypted cleanly in DPAPI vault (${rec.masked_preview}).`)
      await refreshAll()
    } catch (e) { setError(e) } finally { setBusy(false) }
  }

  async function saveEndpoint(event: React.FormEvent) {
    event.preventDefault()
    if (busy) return
    setBusy(true); setError(undefined); setStatusMsg(undefined)
    try {
      const saved = await workspaceApi.saveModelEndpoint({
        endpoint_id: epId.trim(),
        name: epName.trim(),
        protocol: epProto,
        base_url: epUrl.trim(),
        environment: epEnv,
        credential_ref: epCredRef.trim() || null,
        allow_loopback: epEnv === 'local_dev',
        tls_verify: true,
        data_transfer_approved: epTransferApproved,
        enabled: true,
      })
      setStatusMsg(`Saved model endpoint ${String(saved.endpoint_id)} (${String(saved.protocol)}).`)
      await refreshAll()
    } catch (e) { setError(e) } finally { setBusy(false) }
  }

  async function testEndpoint(id: string) {
    if (busy) return
    setBusy(true); setError(undefined); setStatusMsg(undefined)
    try {
      const res = await workspaceApi.testModelEndpoint(id)
      setDiscoveredModels(res.discovered_models)
      setStatusMsg(`Endpoint ${id} reachable: discovered ${res.discovered_models.length} model(s).`)
      await refreshAll()
    } catch (e) { setError(e) } finally { setBusy(false) }
  }

  async function saveProfile(event: React.FormEvent) {
    event.preventDefault()
    if (busy) return
    setBusy(true); setError(undefined); setStatusMsg(undefined)
    try {
      const saved = await workspaceApi.saveModelProfile({
        profile_id: profId.trim(),
        endpoint_id: profEpId.trim(),
        exact_model_id: profModelId.trim(),
        role: profRole,
        owner_label: '',
        context_limit: Number(profCtx) || 8192,
        effective_context_bound: Number(profCtx) || 8192,
        output_limit: Number(profOut) || 768,
        request_timeout_seconds: 90,
        concurrency_limit: 1,
        enabled: true,
        fallback_profile_ids: [],
      })
      setStatusMsg(`Saved versioned profile ${String(saved.profile_id)} v${String(saved.profile_version)}.`)
      await refreshAll()
    } catch (e) { setError(e) } finally { setBusy(false) }
  }

  async function probeProfile(profileId: string) {
    if (busy) return
    setBusy(true); setError(undefined); setStatusMsg(undefined)
    try {
      const res = await workspaceApi.probeModelProfile(profileId)
      const avail = String((res.profile as Record<string, unknown>).availability ?? 'unknown')
      setStatusMsg(`Capability probe complete for ${profileId}: availability=${avail}.`)
      await refreshAll()
    } catch (e) { setError(e) } finally { setBusy(false) }
  }

  async function bindRole(role: Schema['ModelRoleAssignInput']['role'], profileId: string) {
    if (busy) return
    setBusy(true); setError(undefined); setStatusMsg(undefined)
    try {
      await workspaceApi.assignModelRole({ role, profile_id: profileId || null, reason: 'Operator UI selection' })
      setStatusMsg(`Assigned ${role} -> ${profileId || 'unset'}.`)
      await refreshAll()
    } catch (e) { setError(e) } finally { setBusy(false) }
  }

  async function migrateEnv() {
    if (busy) return
    setBusy(true); setError(undefined); setStatusMsg(undefined)
    try {
      const res = await workspaceApi.migrateCredentials(removeEnv)
      const count = Array.isArray(res.migrated) ? res.migrated.length : 0
      setStatusMsg(`Migrated ${count} legacy environment secret(s) into Windows DPAPI vault.`)
      await refreshAll()
    } catch (e) { setError(e) } finally { setBusy(false) }
  }

  async function validateSlot(name: string) {
    if (busy) return
    setBusy(true); setError(undefined); setStatusMsg(undefined)
    try {
      const res = await workspaceApi.validateCredential(name)
      setStatusMsg(`Slot ${name}: ${res.valid ? 'valid syntax' : String(res.detail ?? 'invalid')}`)
    } catch (e) { setError(e) } finally { setBusy(false) }
  }

  async function deleteSlot(name: string) {
    if (busy) return
    setBusy(true); setError(undefined); setStatusMsg(undefined)
    try {
      await workspaceApi.deleteCredential(name)
      setStatusMsg(`Deleted vault entry ${name}.`)
      await refreshAll()
    } catch (e) { setError(e) } finally { setBusy(false) }
  }

  async function updatePref(key: string, val: unknown) {
    if (busy) return
    setBusy(true); setError(undefined); setStatusMsg(undefined)
    try {
      await workspaceApi.updateRuntimeSettings({ [key]: val })
      setStatusMsg(`Updated ${key}.`)
      await refreshAll()
    } catch (e) { setError(e) } finally { setBusy(false) }
  }

  const creds: CredentialRecord[] = credsQuery.data?.items ?? []
  const providers = providersQuery.data?.providers ?? []
  const prefs = prefsQuery.data ?? {}

  return <section className="panel">
    <h2>{section === 'notifications' ? 'Runtime preferences' : 'Providers & DPAPI credentials'}</h2>
    <div className="action-row">
      <span className="badge">Service status: {info.status}</span>
      <span className="muted">{info.owner} — {info.note}</span>
    </div>
    <ErrorMessage error={providersQuery.error || credsQuery.error || prefsQuery.error || modelOverviewQuery.error || error} />
    {statusMsg && <p className="notice" role="status">{statusMsg}</p>}
    {!signedIn ? <Empty title="Sign in required"><p>Sign in with your operator password to configure providers, DPAPI secrets, and runtime preferences.</p><Link className="primary" to="/login">Operator sign in</Link></Empty> : <>
      {section !== 'notifications' && modelOverviewQuery.data && <div className="panel">
        <h3>AI Models &amp; Self-Hosted Gateway</h3>
        {modelOverviewQuery.data.hardware && <dl className="metrics">
          <div><dt>Host RAM free</dt><dd>{(Number(modelOverviewQuery.data.hardware.ram_available_bytes ?? 0) / (1024 ** 3)).toFixed(2)} GiB</dd></div>
          <div><dt>GPU free VRAM</dt><dd>{modelOverviewQuery.data.hardware.gpu_free_mib != null ? `${String(modelOverviewQuery.data.hardware.gpu_free_mib)} MiB` : 'CPU only'}</dd></div>
          <div><dt>Configured endpoints</dt><dd>{modelOverviewQuery.data.endpoints.length}</dd></div>
          <div><dt>Model profiles</dt><dd>{modelOverviewQuery.data.profiles.length}</dd></div>
        </dl>}

        <h4>Role Readiness Summary</h4>
        <div className="table-wrap"><table>
          <thead><tr><th scope="col">Role</th><th scope="col">Owner Label</th><th scope="col">Status</th><th scope="col">Active Profile</th><th scope="col">Detail</th></tr></thead>
          <tbody>{Object.values(modelOverviewQuery.data.roles).map(rb => <tr key={String(rb.role)}>
            <td><strong>{String(rb.role)}</strong></td>
            <td>{String(rb.owner_label ?? '')}</td>
            <td><span className="badge">{String(rb.status)}</span></td>
            <td>{String(rb.active_profile_id ?? 'None')}</td>
            <td>{String(rb.reason ?? '')}</td>
          </tr>)}</tbody>
        </table></div>

        <h4>Endpoint Profiles (Local Dev &amp; Company Production)</h4>
        <div className="table-wrap"><table>
          <thead><tr><th scope="col">Endpoint ID</th><th scope="col">Env</th><th scope="col">Protocol</th><th scope="col">Base URL</th><th scope="col">Secret Ref</th><th scope="col">Health</th><th scope="col">Actions</th></tr></thead>
          <tbody>{modelOverviewQuery.data.endpoints.map(ep => <tr key={String(ep.endpoint_id)}>
            <td><strong>{String(ep.endpoint_id)}</strong></td>
            <td>{String(ep.environment)}</td>
            <td>{String(ep.protocol)}</td>
            <td><code>{String(ep.base_url)}</code></td>
            <td>{ep.credential_ref ? `${String(ep.credential_ref)} (${ep.credential_configured ? String(ep.credential_masked ?? 'set') : 'missing'})` : 'None'}</td>
            <td><span className="badge">{String(ep.health_status)}</span></td>
            <td className="action-row">
              <button type="button" className="outline" disabled={busy} onClick={() => testEndpoint(String(ep.endpoint_id))}>Test Connection</button>
            </td>
          </tr>)}</tbody>
        </table></div>

        {discoveredModels.length > 0 && <div className="panel">
          <p className="muted">Discovered Models ({discoveredModels.length}) — empirical probes required before verified role activation:</p>
          <ul className="record-list">{discoveredModels.map(dm => <li key={String(dm.exact_model_id)}>
            <strong>{String(dm.exact_model_id)}</strong>
            <span>{String(dm.parameter_size ?? '')} {String(dm.quantization ?? '')}</span>
          </li>)}</ul>
        </div>}

        <form className="form-stack" onSubmit={saveEndpoint}>
          <div className="fields">
            <label>Endpoint ID<input value={epId} onChange={e => setEpId(e.target.value)} required pattern="^[a-z0-9_-]{2,48}$" /></label>
            <label>Display name<input value={epName} onChange={e => setEpName(e.target.value)} required /></label>
            <label>Environment<select value={epEnv} onChange={e => setEpEnv(e.target.value as 'local_dev' | 'company_production')}>
              <option value="local_dev">local_dev</option>
              <option value="company_production">company_production</option>
            </select></label>
            <label>Protocol<select value={epProto} onChange={e => setEpProto(e.target.value as 'ollama_native' | 'openai_compatible')}>
              <option value="ollama_native">ollama_native</option>
              <option value="openai_compatible">openai_compatible</option>
            </select></label>
            <label>API Base URL<input value={epUrl} onChange={e => setEpUrl(e.target.value)} required /></label>
            <label>DPAPI Credential Slot (optional)<input value={epCredRef} onChange={e => setEpCredRef(e.target.value)} placeholder="model_endpoint_<id>_api_key" /></label>
          </div>
          <div className="action-row">
            <label className="check"><input type="checkbox" checked={epTransferApproved} onChange={e => setEpTransferApproved(e.target.checked)} /><span>Approve model data transfer scope</span></label>
            <button type="submit" className="primary" disabled={busy}>Save endpoint</button>
          </div>
        </form>

        <h4>Versioned Model Profiles &amp; Empirical Capability Matrix</h4>
        <div className="table-wrap"><table>
          <thead><tr><th scope="col">Profile</th><th scope="col">Model</th><th scope="col">Role</th><th scope="col">Status</th><th scope="col">Verified Capabilities</th><th scope="col">Actions</th></tr></thead>
          <tbody>{modelOverviewQuery.data.profiles.map(p => {
            const caps = (p.verified_capabilities as Record<string, string>) ?? {}
            return <tr key={String(p.profile_id)}>
              <td><strong>{String(p.profile_id)}</strong> (v{String(p.profile_version)})</td>
              <td><code>{String(p.exact_model_id)}</code> @ {String(p.endpoint_id)}</td>
              <td>{String(p.role)}</td>
              <td><span className="badge">{String(p.availability)}</span></td>
              <td>{Object.entries(caps).map(([ck, cv]) => `${ck}:${cv}`).join(' | ')}</td>
              <td className="action-row">
                <button type="button" className="outline" disabled={busy} onClick={() => probeProfile(String(p.profile_id))}>Probe Capabilities</button>
                <button type="button" className="outline" disabled={busy} onClick={() => bindRole(p.role as Schema['ModelRoleAssignInput']['role'], String(p.profile_id))}>Set Role Active</button>
              </td>
            </tr>
          })}</tbody>
        </table></div>

        <form className="form-stack" onSubmit={saveProfile}>
          <div className="fields">
            <label>Profile ID<input value={profId} onChange={e => setProfId(e.target.value)} required pattern="^[a-z0-9_-]{2,64}$" /></label>
            <label>Endpoint ID<select value={profEpId} onChange={e => setProfEpId(e.target.value)}>
              {modelOverviewQuery.data.endpoints.map(ep => <option key={String(ep.endpoint_id)} value={String(ep.endpoint_id)}>{String(ep.endpoint_id)}</option>)}
            </select></label>
            <label>Exact Model ID<input value={profModelId} onChange={e => setProfModelId(e.target.value)} required /></label>
            <label>Role<select value={profRole} onChange={e => setProfRole(e.target.value as typeof profRole)}>
              <option value="primary_controller">primary_controller</option>
              <option value="structured_extraction">structured_extraction</option>
              <option value="lightweight_classification">lightweight_classification</option>
              <option value="domain_healthcare">domain_healthcare</option>
              <option value="visual_understanding">visual_understanding</option>
              <option value="compatible_extraction_fallback">compatible_extraction_fallback</option>
            </select></label>
            <label>Context bound<input type="number" min={512} max={262144} value={profCtx} onChange={e => setProfCtx(Number(e.target.value))} /></label>
            <label>Output limit<input type="number" min={64} max={8192} value={profOut} onChange={e => setProfOut(Number(e.target.value))} /></label>
          </div>
          <div className="action-row">
            <button type="submit" className="primary" disabled={busy}>Save model profile</button>
          </div>
        </form>
      </div>}
      <div className="panel">
        <h3>Configured engines, models &amp; search providers ({providers.length})</h3>
        <div className="table-wrap"><table>
          <thead><tr><th scope="col">Provider</th><th scope="col">Category</th><th scope="col">Status</th><th scope="col">Verification</th><th scope="col">Detail</th></tr></thead>
          <tbody>{providers.map(p => <tr key={String(p.id)}>
            <td><strong>{String(p.id)}</strong></td>
            <td>{String(p.category)}</td>
            <td><span className="badge">{String(p.status)}</span></td>
            <td>{String(p.verification_tier)}</td>
            <td>{String(p.detail ?? '')}</td>
          </tr>)}</tbody>
        </table></div>
      </div>

      <div className="panel">
        <h3>Windows DPAPI encrypted credential vault</h3>
        <p className="muted">Secrets are stored user-bound in DPAPI ciphertext (`secrets/vault.dpapi.json`). Plaintext values are never returned to the browser or written to backups.</p>
        <div className="table-wrap"><table>
          <thead><tr><th scope="col">Slot</th><th scope="col">Source</th><th scope="col">Masked preview</th><th scope="col">Legacy env</th><th scope="col">Actions</th></tr></thead>
          <tbody>{creds.map(c => <tr key={c.name}>
            <td><strong>{c.name}</strong></td>
            <td><span className="badge">{c.source}</span></td>
            <td>{c.masked_preview ?? '—'}</td>
            <td>{c.legacy_env_present ? c.legacy_env_names.join(', ') : 'None'}</td>
            <td className="action-row">
              <button type="button" className="outline" disabled={busy} onClick={() => validateSlot(c.name)}>Validate</button>
              {c.source === 'vault' && <button type="button" className="outline" disabled={busy} onClick={() => deleteSlot(c.name)}>Clear</button>}
            </td>
          </tr>)}</tbody>
        </table></div>
        <form className="form-stack" onSubmit={saveSecret}>
          <div className="fields">
            <label>Credential slot<select value={slotName} onChange={e => setSlotName(e.target.value)}>
              {creds.map(c => <option key={c.name} value={c.name}>{c.name}</option>)}
            </select></label>
            <label>Or custom endpoint slot<input value={customSlotName} onChange={e => setCustomSlotName(e.target.value)} placeholder="model_endpoint_<id>_api_key" /></label>
            <label>New secret value<input type="password" value={secretVal} onChange={e => setSecretVal(e.target.value)} minLength={4} maxLength={512} required placeholder="Enter secret cleanly" /></label>
          </div>
          <div className="action-row">
            <button type="submit" className="primary" disabled={busy || !secretVal.trim()}>Encrypt &amp; save secret</button>
            <label className="check"><input type="checkbox" checked={removeEnv} onChange={e => setRemoveEnv(e.target.checked)} /><span>Remove HKCU env after migration</span></label>
            <button type="button" className="outline" disabled={busy} onClick={migrateEnv}>Migrate Windows env keys</button>
          </div>
        </form>
      </div>

      <div className="panel form-stack">
        <h3>Runtime preferences</h3>
        <dl className="metrics">
          <div><dt>Retention days</dt><dd>{String(prefs.retention_days ?? 90)}</dd></div>
          <div><dt>Default search provider</dt><dd>{String(prefs.default_search_provider ?? 'tavily')}</dd></div>
          <div><dt>External search default</dt><dd>{String(Boolean(prefs.allow_external_search_default))}</dd></div>
          <div><dt>Cloud AI transfer default</dt><dd>{String(Boolean(prefs.allow_cloud_ai_default))}</dd></div>
          <div><dt>Shared GPU slot lock</dt><dd>{String(prefs.local_inference_shared_slot ?? 1)}</dd></div>
        </dl>
        <div className="action-row">
          <button type="button" className="outline" disabled={busy} onClick={() => updatePref('retention_days', prefs.retention_days === 30 ? 90 : 30)}>
            Toggle retention ({prefs.retention_days === 30 ? '90d' : '30d'})
          </button>
          <button type="button" className="outline" disabled={busy} onClick={() => updatePref('allow_external_search_default', !prefs.allow_external_search_default)}>
            Toggle external search default
          </button>
        </div>
      </div>
    </>}
  </section>
}

export function FutureAuth({ recovery }: { recovery?: boolean }) {
  return <section className="page">
    <h1 id="page-title" tabIndex={-1}>{recovery ? 'Password recovery' : 'Operator account provisioning'}</h1>
    <div className="panel">
      <p>Single-operator passwords are generated locally by an administrator via <code>.venv\Scripts\python.exe -m api.config</code> and set in <code>DATAMINE_API_PASSWORD_HASH</code>.</p>
      <Link className="primary" to="/login">Return to operator sign in</Link>
    </div>
  </section>
}

export type Notification = { id: string; text: string; read: boolean; timestamp?: string }
export function Notifications({ records, markRead, settings }: { records: Notification[]; markRead: (id: string) => void; settings?: React.ReactNode }) {
  return <div className="panel">
    <h2>Operational notifications</h2>
    {records.length ? <ul className="record-list">{records.map(r => <li key={r.id}>
      <span>{r.text}</span>
      {r.timestamp && <span className="muted">{r.timestamp}</span>}
      {!r.read && <button type="button" className="outline" onClick={() => markRead(r.id)}>Mark read</button>}
    </li>)}</ul> : <p className="muted">No unread alerts.</p>}
    {settings}
  </div>
}

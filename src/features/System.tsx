import { useQuery } from '@tanstack/react-query'
import { Link, NavLink, useParams } from 'react-router-dom'
import { api, payload } from '../services/api'
import { availability, useCapabilities } from '../services/capabilities'
import { Empty, ErrorMessage, Page } from '../shared/ui'
import { RequireOperator } from './Auth'

export function Monitor() {
  return <Page title="Engine Monitor" intro="Current health, queue activity and provider availability from DeepOSINT."><RequireOperator><Telemetry /></RequireOperator></Page>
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

const sections = ['general', 'profile', 'models', 'integrations', 'crawling', 'privacy', 'api'] as const
export function SettingsPage() {
  const { section } = useParams()
  return <Page title="Settings"><nav className="tabs" aria-label="Settings sections">
    {sections.map(item => <NavLink key={item} to={'/settings/' + item}>{item === 'api' ? 'API' : item[0].toUpperCase() + item.slice(1)}</NavLink>)}
  </nav>
    {section === 'general' || section === 'crawling' ? <RequireOperator><EngineSettings /></RequireOperator>
      : section === 'api' ? <section className="panel"><h2>API access</h2><p>The frontend uses the same-origin <code>/api/v1</code> gateway and operator sign-in.</p><Link to="/monitor">Check gateway telemetry</Link></section>
        : <Empty title="Settings unavailable"><p>This section requires a product settings service.</p></Empty>}
  </Page>
}
function EngineSettings() {
  const data = useQuery({ queryKey: ['engine-settings'], queryFn: async ({ signal }) => payload(await api.GET('/api/v1/settings/engine', { signal })) })
  return <section className="panel"><h2>Read-only engine settings</h2><ErrorMessage error={data.error} />
    {data.isPending && <p role="status">Loading engine settings…</p>}
    {data.data && <dl className="key-values">{Object.entries(data.data).map(([key, value]) => <div key={key}><dt>{key.replaceAll('_', ' ')}</dt><dd>{Array.isArray(value) ? value.join(', ') || 'No configured origins' : String(value)}</dd></div>)}</dl>}
  </section>
}

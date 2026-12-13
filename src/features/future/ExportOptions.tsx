import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useParams, useSearchParams } from 'react-router-dom'
import { useSession } from '../../services/capabilities'
import { workspaceApi } from '../../services/workspaceApi'
import { Empty, ErrorMessage } from '../../shared/ui'
import { ServicePage } from './Workspace'

export type ExportField = { id: string; label: string }

const FORMATS = [
  ['json', 'Canonical JSON (structured records & entities)'],
  ['csv', 'Formula-safe CSV table'],
  ['xlsx', 'Multi-sheet Excel XLSX workbook (Records, Evidence & Conflicts)'],
  ['graphml', 'GraphML XML network topology'],
  ['evidence_manifest', 'Audited evidence & OCR provenance manifest'],
] as const

export function ExportOptions({ fields = [] }: { fields?: ExportField[] }) {
  const { runId } = useParams()
  const [searchParams] = useSearchParams()
  const signedIn = useSession()
  const [selectedDataset, setSelectedDataset] = useState(searchParams.get('dataset') ?? runId ?? '')
  const [search, setSearch] = useState('')
  const [selectedField, setSelectedField] = useState('')
  const [busyFmt, setBusyFmt] = useState<string | null>(null)
  const [statusMsg, setStatusMsg] = useState<string>()
  const [error, setError] = useState<unknown>()

  const datasetsQuery = useQuery({
    queryKey: ['datasets'],
    enabled: signedIn,
    queryFn: () => workspaceApi.listDatasets('', 0, 25),
  })
  const activeDataset = selectedDataset || (datasetsQuery.data?.items[0]?.dataset_id ?? '')

  async function handleExport(fmt: typeof FORMATS[number][0]) {
    if (!activeDataset || busyFmt) return
    setBusyFmt(fmt); setError(undefined); setStatusMsg(undefined)
    try {
      await workspaceApi.downloadDatasetExport(activeDataset, fmt, search, selectedField)
      setStatusMsg(`Downloaded ${fmt.toUpperCase()} export for dataset ${activeDataset}.`)
    } catch (e) { setError(e) } finally { setBusyFmt(null) }
  }

  return <ServicePage service="exports" title="Dataset Export Manager">
    <ErrorMessage error={datasetsQuery.error || error} />
    {statusMsg && <p className="notice" role="status">{statusMsg}</p>}
    {signedIn ? <div className="panel form-stack">
      <label>Dataset<select value={activeDataset} onChange={e => setSelectedDataset(e.target.value)}>
        {(datasetsQuery.data?.items ?? []).map(d => <option key={d.dataset_id} value={d.dataset_id}>
          {d.dataset_id} ({d.record_count ?? 0} records · {d.entity_count} entities · {d.conflict_count} conflicts)
        </option>)}
      </select></label>
      <div className="fields">
        <label>Filter query (optional)<input value={search} onChange={e => setSearch(e.target.value)} placeholder="Entity or field value filter" /></label>
        <label>Filter field ID (optional)
          {fields.length ? <select value={selectedField} onChange={e => setSelectedField(e.target.value)}>
            <option value="">All fields</option>
            {fields.map(f => <option key={f.id} value={f.id}>{f.label}</option>)}
          </select> : <input value={selectedField} onChange={e => setSelectedField(e.target.value)} placeholder="e.g. product.price" />}
        </label>
      </div>
      <div className="action-row">
        {FORMATS.map(([fmt, label]) => <button key={fmt} type="button" className={fmt === 'xlsx' ? 'primary' : 'outline'} disabled={!activeDataset || Boolean(busyFmt)} onClick={() => handleExport(fmt)}>
          {busyFmt === fmt ? `Exporting ${fmt.toUpperCase()}…` : label}
        </button>)}
      </div>
    </div> : <Empty title="Sign in required"><p>Sign in with your operator password to generate verified exports.</p></Empty>}
  </ServicePage>
}

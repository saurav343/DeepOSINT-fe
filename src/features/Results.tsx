import { useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import Markdown from 'react-markdown'
import { api, download, pagePayload, payload, type Schema } from '../services/api'
import { Empty, ErrorMessage, Modal } from '../shared/ui'
import { failureCodeLabel, formatDuration } from '../shared/diagnostics'
import { Pagination } from '../shared/Pagination'

export function Results({ id, active, state }: { id: string; active: boolean; state: string }) {
  const [offset, setOffset] = useState(0)
  const [hiddenFields, setHiddenFields] = useState<string[]>([])
  const [selection, setSelection] = useState<number[]>([])
  const [selected, select] = useState<Schema['Result']>()
  const data = useQuery({
    queryKey: ['results', id, offset, state],
    refetchInterval: active ? 5000 : false,
    queryFn: async ({ signal }) => pagePayload(await api.GET('/api/v1/jobs/{job_id}/results', {
      params: { path: { job_id: id }, query: { offset, limit: 20 } }, signal,
    })),
  })
  if (data.isPending) return <p role="status">Loading results…</p>
  if (data.isError) return <ErrorMessage error={data.error} />
  const allFields = [...new Set(data.data.items.flatMap(item => Object.keys(item.fields ?? {})))].slice(0, 8)
  const columns = allFields.filter(field => !hiddenFields.includes(field))
  return <section className="panel"><h2>Job-scoped results</h2>
    {allFields.length > 0 && <details><summary>Visible extraction fields</summary><div className="fields">{allFields.map(field => <label key={field} className="check"><input type="checkbox" checked={!hiddenFields.includes(field)}
      onChange={event => setHiddenFields(event.target.checked ? hiddenFields.filter(item => item !== field) : [...hiddenFields, field])} />{field}</label>)}</div></details>}
    <p className="muted" role="status">{selection.length} selected on this page</p>
    {!data.data.items.length ? <Empty title="No results on this page" /> : <div className="table-wrap" tabIndex={0} role="region" aria-label="Results table">
      <table><thead><tr>{['Select', 'Result', 'Source URL', 'Status', 'HTTP', 'Provider', 'Diagnostic', ...columns].map((column, index) => <th scope="col" key={index}>{column}</th>)}</tr></thead>
        <tbody>{data.data.items.map(item => <tr key={item.task_id}><td><input type="checkbox" aria-label={'Select result ' + (item.title || item.source_url)} checked={selection.includes(item.task_id)} onChange={event => setSelection(event.target.checked ? [...selection, item.task_id] : selection.filter(id => id !== item.task_id))} /></td><td><button className="text-button" onClick={() => select(item)}>{item.title || 'View result'}</button></td>
          <td>{item.source_url}</td><td>{item.status}</td><td>{item.http_status ?? item.status_code ?? 'Unknown'}</td><td>{item.selected_provider || item.provider || 'Unknown'}</td>
          <td>{item.error_code ? `${failureCodeLabel(item.error_code)}${item.error_explanation ? ': ' + item.error_explanation : ''}` : (item.status === 'failed' ? 'Failed' : '—')}</td>
          {columns.map(key => <td key={key}>{fieldValue(item.fields, key)}</td>)}</tr>)}</tbody></table>
    </div>}
    <Pagination offset={offset} next={data.data.next_offset} go={next => { setOffset(next); setSelection([]) }} />
    {selected && <Modal title="Crawl result" onClose={() => select(undefined)}><ResultDetail id={id} result={selected} /></Modal>}
  </section>
}

function ResultDetail({ id, result }: { id: string; result: Schema['Result'] }) {
  const file = useMutation({
    mutationFn: async ({ artifact, save }: { artifact: Schema['Artifact']; save: boolean }) => {
      const response = await api.GET('/api/v1/jobs/{job_id}/artifacts/{artifact_id}', {
        params: { path: { job_id: id, artifact_id: artifact.id } }, parseAs: 'blob',
      })
      const blob = payload(response)
      if (save) {
        const extension = ({ 'text/markdown': 'md', 'text/html': 'html', 'image/png': 'png' } as Record<string, string>)[artifact.media_type] ?? 'bin'
        download(blob, artifact.id + '.' + extension)
        return null
      }
      if (blob.size > 512 * 1024) throw new Error('This artifact exceeds the inline preview limit. Download it to inspect the full file.')
      if (artifact.media_type === 'image/png') {
        const png = new Blob([blob], { type: 'image/png' })
        return { format: 'image', content: await blobAsDataUrl(png) }
      }
      return { format: artifact.media_type, content: await blob.text() }
    },
  })
  const attributes = {
    'Source URL': result.source_url, 'Final URL': result.final_url, 'Observed at': result.observed_at,
    'Provider': result.selected_provider || result.provider, 'Adapter version': result.adapter_version, 'Extractor': result.extractor,
    'Status': result.status, 'HTTP status': result.http_status ?? result.status_code,
    'Duration': formatDuration(result.duration_seconds),
    'Confidence': result.confidence, 'Error category': result.error_category,
    'Failure code': result.error_code, 'Failure stage': result.failure_stage,
    'Target page fetched': result.target_dispatched == null ? 'Unknown' : (result.target_dispatched ? 'Yes' : 'No'),
    'Explanation': result.error_explanation,
    'Retryable': result.retryable,
  }
  return <div className="form-stack"><h3>{result.title || 'Untitled result'}</h3>
    <dl className="key-values">{Object.entries(attributes).map(([key, value]) => <div key={key}><dt>{key}</dt><dd>{value == null ? 'Unknown' : String(value)}</dd></div>)}</dl>
    <details><summary>Extracted fields</summary><pre>{JSON.stringify(result.fields, null, 2)}</pre></details>
    <details><summary>XPath values</summary><pre>{JSON.stringify(result.xpath, null, 2)}</pre></details>
    <h3>Artifacts</h3>
    {result.artifacts.length === 0 && <p className="muted">No artifacts returned.</p>}
    {result.artifacts.map(artifact => <div className="action-row" key={artifact.id}>
      <span>{artifact.media_type} · {artifact.size_bytes} bytes</span>
      {['text/markdown', 'text/html', 'image/png'].includes(artifact.media_type) && <button className="outline" disabled={file.isPending} onClick={() => file.mutate({ artifact, save: false })}>{artifact.media_type === 'text/html' ? 'Preview HTML source' : 'Preview ' + (artifact.media_type === 'image/png' ? 'PNG' : 'Markdown')}</button>}
      <button className="outline" disabled={file.isPending} onClick={() => file.mutate({ artifact, save: true })}>Download {artifact.media_type}</button>
    </div>)}
    <ErrorMessage error={file.error} />
    {file.data && <div className="artifact-preview" aria-label="Artifact preview">{file.data.format === 'image' ? <img src={file.data.content} alt="Captured page" />
      : file.data.format === 'text/markdown' ? <Markdown skipHtml components={{ img: () => null, a: ({ children }) => <span>{children}</span> }}>{file.data.content}</Markdown>
        : <pre>{file.data.content}</pre>}</div>}
  </div>
}

function blobAsDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error('Invalid image response.'))
    reader.onerror = () => reject(new Error('The image could not be read.'))
    reader.readAsDataURL(blob)
  })
}

function fieldValue(fields: unknown, key: string) {
  const value: unknown = fields && typeof fields === 'object' && Object.hasOwn(fields, key) ? Reflect.get(fields, key) : null
  return value == null ? 'Unknown' : JSON.stringify(value)
}
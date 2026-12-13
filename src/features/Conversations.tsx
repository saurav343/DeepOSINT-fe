import { useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { conversationApi } from '../services/conversationApi'
import type { Schema } from '../services/api'
import { ErrorMessage, Page } from '../shared/ui'
import { RequireOperator } from './Auth'

export function Conversations() {
  return <RequireOperator><ConversationList /></RequireOperator>
}

function ConversationList() {
  const [title, setTitle] = useState('')
  const [offset, setOffset] = useState(0)
  const [error, setError] = useState<unknown>()
  const [busy, setBusy] = useState(false)
  const navigate = useNavigate()
  const cache = useQueryClient()
  const index = useQuery({ queryKey: ['conversations', offset], queryFn: () => conversationApi.list(offset) })
  return <Page title="Conversations">
    <form className="panel form-stack" onSubmit={async event => {
      event.preventDefault()
      setBusy(true)
      setError(undefined)
      try {
        const created = await conversationApi.create(title)
        await cache.invalidateQueries({ queryKey: ['conversations'] })
        navigate('/conversations/' + created.id)
      } catch (failure) { setError(failure) } finally { setBusy(false) }
    }}>
      <label>Conversation title<input value={title} onChange={e => setTitle(e.target.value)} required maxLength={160} /></label>
      <button className="primary" disabled={busy}>Create conversation</button>
    </form>
    <ErrorMessage error={error ?? index.error} />
    <ul className="record-list">{index.data?.items.map(item => <li key={item.id}>
      <Link to={'/conversations/' + item.id}>{item.title}</Link>{item.archived ? ' (archived)' : ''}
    </li>)}</ul>
    <div className="action-row">
      <button disabled={!offset} onClick={() => setOffset(offset - 20)}>Previous conversations</button>
      <button disabled={index.data?.next_offset == null} onClick={() => setOffset(index.data?.next_offset ?? 0)}>Next conversations</button>
    </div>
    <Link to="/chats">Legacy workspace jobs</Link>
  </Page>
}

export function ConversationRoute() {
  const { conversationId } = useParams()
  return <RequireOperator>{conversationId && <ConversationDetail key={conversationId} id={conversationId} />}</RequireOperator>
}

function ConversationDetail({ id }: { id: string }) {
  const cache = useQueryClient()
  const [message, setMessage] = useState('')
  const [operation, setOperation] = useState<Schema['ConversationTurn']['operation'] | 'agent'>('note')
  const [mode, setMode] = useState<NonNullable<Schema['SavedHtmlRunInput']['mode']>>('agent')
  const [objective, setObjective] = useState('')
  const [seeds, setSeeds] = useState('')
  const [maxPages, setMaxPages] = useState(1)
  const [url, setUrl] = useState('')
  const [selected, setSelected] = useState<string[]>([])
  const [savedSource, setSavedSource] = useState('')
  const [savedUrl, setSavedUrl] = useState('')
  const [savedFile, setSavedFile] = useState<File>()
  const savedInput = useRef<HTMLInputElement>(null)
  const [messageStack, setMessageStack] = useState([0])
  const [eventStack, setEventStack] = useState([0])
  const [error, setError] = useState<unknown>()
  const [busy, setBusy] = useState(false)
  const pending = useRef<{ fingerprint: string; key: string } | null>(null)
  const query = useQuery({ queryKey: ['conversation', id], queryFn: () => conversationApi.get(id), refetchInterval: 2500 })
  const after = messageStack.at(-1) ?? 0
  const eventsAfter = eventStack.at(-1) ?? 0
  const history = useQuery({ queryKey: ['conversation-messages', id, after], queryFn: () => conversationApi.messages(id, after), refetchInterval: 2500 })
  const events = useQuery({ queryKey: ['conversation-events', id, eventsAfter], queryFn: () => conversationApi.events(id, eventsAfter), refetchInterval: 2500 })
  const attachments = useQuery({ queryKey: ['conversation-attachments', id], queryFn: () => conversationApi.attachments(id) })
  const agentCapability = useQuery({
    queryKey: ['saved-html-agent-capability'], queryFn: conversationApi.agentCapability, retry: false,
  })
  const data = query.data
  const active = data?.turns.find(item => ['awaiting_approval', 'running', 'queued', 'awaiting_review'].includes(item.state))
  const agentTurn = data?.turns.slice().reverse().find(item => item.operation === 'agent')
  const agent = useQuery({
    queryKey: ['conversation-agent', id, agentTurn?.id],
    queryFn: () => conversationApi.agentRun(id, agentTurn!.id),
    enabled: !!agentTurn && !!agentCapability.data?.enabled, refetchInterval: 2500,
  })
  const lastObjective = data?.turns.slice().reverse().find(item => item.objective)?.objective
  const nextOrigins = active?.origins.filter(origin => !data?.approved_origins.includes(origin)) ?? []
  const availableSources = attachments.data?.items.filter(item => item.kind === 'html' || (mode !== 'agent' && item.kind === 'url')) ?? []
  const canSubmitAgent = availableSources.some(source => source.id === savedSource)
    && (mode === 'agent' || objective.trim().length > 0) && agentCapability.data?.native_ready

  async function action(work: () => Promise<unknown>) {
    if (busy) return
    setBusy(true)
    setError(undefined)
    try {
      await work()
      await Promise.all(['conversation', 'conversation-messages', 'conversation-events', 'conversation-attachments', 'conversation-agent']
        .map(key => cache.invalidateQueries({ queryKey: [key, id] })))
    } catch (failure) { setError(failure) } finally { setBusy(false) }
  }

  return <Page title={data?.title ?? 'Conversation'}>
    <ErrorMessage error={error ?? query.error ?? history.error ?? events.error ?? attachments.error ?? agent.error} />
    {data && <>
      <p>Dataset <Link to={'/datasets/' + data.dataset_id}>{data.dataset_id}</Link> · {data.pages_remaining} source pages remaining</p>
      {data.approved_origins.length > 0 && <p>Approved origins: {data.approved_origins.join(', ')}</p>}
      <section className="panel" aria-label="Message history">
        <h2>Messages</h2>
        <ol className="record-list">{history.data?.items.map(item => <li key={item.sequence}>
          <strong>{item.role === 'user' ? 'You' : 'DataMine AI'}</strong>
          <p>{item.content}</p>
          {item.refs.dataset_id && <Link to={'/datasets/' + item.refs.dataset_id}>Open research dataset</Link>}
          {item.refs.exports && <Link to={'/exports?dataset=' + data.dataset_id}>Download current dataset</Link>}
        </li>)}</ol>
        <div className="action-row">
          <button disabled={messageStack.length === 1} onClick={() => setMessageStack(messageStack.slice(0, -1))}>Previous messages</button>
          <button disabled={!history.data?.has_more} onClick={() => setMessageStack([...messageStack, history.data?.next_cursor ?? after])}>Next messages</button>
        </div>
      </section>
      {active && <section className="panel" aria-label="Current research">
        <h2>Research {active.state.replaceAll('_', ' ')}</h2>
        {active.job_id && <Link to={'/chats/' + active.job_id}>View acquisition and extraction status</Link>}
        {active.state === 'awaiting_approval' && <>
          <p>Approve new origins for objective revision {active.revision}.</p>
          <ul>{nextOrigins.map(origin => <li key={origin}>{origin}</li>)}</ul>
          <button disabled={busy || !nextOrigins.length} onClick={() => void action(() => conversationApi.approve(id, active, nextOrigins))}>Approve listed origins</button>
        </>}
        <button disabled={busy} onClick={() => void action(() => conversationApi.cancel(id, active))}>Cancel research turn</button>
      </section>}
      {agent.data && <section className="panel form-stack" aria-label="Saved-HTML agent activity">
        <h2>Research execution</h2>
        <p>Mode {agent.data.mode}</p>
        <p role="status">{agent.data.state.replaceAll('_', ' ')}
          {agent.data.reason ? ' · ' + agent.data.reason.replaceAll('_', ' ') : ''}</p>
        {agent.data.activity.length > 0 && <ul className="record-list">
          {agent.data.activity.map(item => <li key={item.sequence}>
            {item.name.replaceAll('_', ' ')} · {item.state}
            {item.code ? ' · ' + item.code.replaceAll('_', ' ') : ''}
            {item.decision_source && <small> · {item.decision_source}</small>}
          </li>)}
        </ul>}
        {agent.data.objective && <AgentObjectiveReview
          run={agent.data}
          busy={busy}
          onReview={body => void action(() => conversationApi.reviewAgent(id, agent.data!.id, body))}
        />}
        {agent.data.state === 'completed' && <Link to={'/datasets/' + data.dataset_id}>Open published records and evidence</Link>}
      </section>}
      {!data.archived && <form className="panel form-stack" onSubmit={event => {
        event.preventDefault()
        void action(async () => {
          if (operation === 'agent') {
            const body: Schema['SavedHtmlRunInput'] = { source_id: savedSource, revision: data.revision, message, mode }
            if (mode !== 'agent') body.objective = JSON.parse(objective) as Schema['MiningObjective']
            const fingerprint = JSON.stringify(body)
            if (pending.current?.fingerprint !== fingerprint) {
              pending.current = { fingerprint, key: crypto.randomUUID() }
            }
            await conversationApi.submitAgent(id, body, pending.current.key)
            pending.current = null
            setMessage('')
            return
          }
          const body: Schema['ConversationTurn'] = { operation, revision: data.revision, message, attachment_ids: selected, max_pages: maxPages }
          if (operation === 'research') {
            body.objective = objective.trim() ? JSON.parse(objective) as Schema['MiningObjective'] : null
            body.seeds = seeds.trim().split(/\s+/).filter(Boolean)
          }
          const fingerprint = JSON.stringify(body)
          if (pending.current?.fingerprint !== fingerprint) pending.current = { fingerprint, key: crypto.randomUUID() }
          await conversationApi.submit(id, body, pending.current.key)
          pending.current = null
          setMessage('')
        })
      }}>
        <h2>Send a turn</h2>
        <label>Operation<select value={operation} onChange={e => setOperation(e.target.value as typeof operation)}>
          <option value="note">Save clarification</option><option value="research">Reviewed research</option><option value="export">Request export</option>
          {agentCapability.data?.enabled && <option value="agent">Shared research</option>}
        </select></label>
        <label>Instruction<textarea required maxLength={operation === 'agent' ? 2000 : 4096} value={message} onChange={e => setMessage(e.target.value)} /></label>
        {operation === 'research' && <>
          <label>Seed URLs<textarea value={seeds} onChange={e => setSeeds(e.target.value)} /></label>
          <label>Source page budget<input type="number" min={1} max={20} value={maxPages} onChange={e => setMaxPages(e.target.valueAsNumber)} /></label>
          <label>Explicit objective JSON<textarea rows={10} maxLength={24000} value={objective} onChange={e => setObjective(e.target.value)} /></label>
          {lastObjective && <button type="button" onClick={() => setObjective(JSON.stringify(lastObjective, null, 2))}>Copy prior objective</button>}
        </>}
        {operation === 'agent' && <>
          <label>Execution mode<select value={mode} onChange={e => setMode(e.target.value as typeof mode)}>
            <option value="agent">Agent</option><option value="native">Native</option><option value="hybrid">Hybrid</option>
          </select></label>
          {mode !== 'native' && <p>{agentCapability.data?.primary_profile_registered
            ? 'Primary profile registered. Admission is checked during execution.'
            : 'Primary model profile unavailable.'}</p>}
          {mode !== 'agent' && <>
            <label>Research objective JSON<textarea required rows={10} maxLength={24000} value={objective}
              onChange={e => setObjective(e.target.value)} /></label>
            {lastObjective && <button type="button" onClick={() => setObjective(JSON.stringify(lastObjective, null, 2))}>Copy prior objective</button>}
          </>}
          <label>Research source<select required value={savedSource} onChange={e => setSavedSource(e.target.value)}>
            <option value="">Choose an attachment</option>
            {availableSources.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
          </select></label>
        </>}
        {operation !== 'agent' && attachments.data?.items.filter(item => item.kind !== 'html').map(item => <label key={item.id}>
          <input type="checkbox" checked={selected.includes(item.id)} onChange={e => setSelected(e.target.checked ? [...selected, item.id] : selected.filter(key => key !== item.id))} />
          {item.label}
        </label>)}
        <button className="primary" disabled={busy || !!active || (operation === 'agent' && !canSubmitAgent)}>Submit turn</button>
      </form>}
      {!data.archived && <section className="panel form-stack" aria-label="Attach research inputs">
        <label>Attach URL<input type="url" value={url} onChange={e => setUrl(e.target.value)} /></label>
        <button disabled={busy || !url.trim()} onClick={() => void action(async () => {
          const source = await conversationApi.attach(id, { kind: 'url', url })
          if (operation === 'agent' && mode !== 'agent') setSavedSource(source.id)
          setUrl('')
        })}>Attach URL</button>
        <label>Attach CSV or XLSX<input type="file" accept=".csv,.xlsx" disabled={busy} onChange={e => {
          const file = e.currentTarget.files?.[0]
          e.currentTarget.value = ''
          if (!file) return
          void action(async () => {
            if (file.size > 32768) throw new Error('Attachment exceeds 32 KiB.')
            const raw = new Uint8Array(await file.arrayBuffer())
            await conversationApi.attach(id, { kind: file.name.toLowerCase().endsWith('.xlsx') ? 'xlsx' : 'csv',
              filename: file.name, content_base64: btoa(String.fromCharCode(...raw)) })
          })
        }} /></label>
        {agentCapability.data?.enabled && <>
          <label>Saved HTML source URL<input type="url" value={savedUrl} onChange={e => setSavedUrl(e.target.value)} /></label>
          <label>Saved HTML file<input ref={savedInput} type="file" accept=".html,.htm,text/html" disabled={busy}
            onChange={e => setSavedFile(e.target.files?.[0])} /></label>
          <button disabled={busy || !savedFile || !savedUrl.trim()} onClick={() => void action(async () => {
            if (!savedFile || savedFile.size > 2 * 1024 * 1024) throw new Error('Choose an HTML file up to 2 MiB.')
            const bytes = new Uint8Array(await savedFile.arrayBuffer())
            let binary = ''
            for (let i = 0; i < bytes.length; i += 8192) {
              binary += String.fromCharCode(...bytes.subarray(i, i + 8192))
            }
            const source = await conversationApi.attachSavedHtml(id, { source_url: savedUrl, content_base64: btoa(binary) })
            setSavedSource(source.id)
            setOperation('agent')
            setSavedFile(undefined)
            setSavedUrl('')
            if (savedInput.current) savedInput.current.value = ''
          })}>Attach saved HTML</button>
        </>}
      </section>}
      <section className="panel" aria-label="Research events">
        <h2>Research events</h2>
        <ul className="record-list">{events.data?.items.map(event => <li key={event.sequence}>{event.kind.replaceAll('_', ' ')}</li>)}</ul>
        <div className="action-row">
          <button disabled={eventStack.length === 1} onClick={() => setEventStack(eventStack.slice(0, -1))}>Previous events</button>
          <button disabled={!events.data?.has_more} onClick={() => setEventStack([...eventStack, events.data?.next_cursor ?? eventsAfter])}>Next events</button>
        </div>
      </section>
    </>}
  </Page>
}

function AgentObjectiveReview({ run, busy, onReview }: {
  run: Schema['AgentRunView']
  busy: boolean
  onReview: (body: Schema['AgentReviewInput']) => void
}) {
  const [confirmed, setConfirmed] = useState('')
  const objective = run.objective
  const digest = run.preview_digest
  if (!objective || !digest) return null
  return <div className="form-stack">
    <h3>Review objective before publishing</h3>
    <p>Your instruction</p>
    <blockquote>{run.instruction}</blockquote>
    <p>Research source {run.source_urls.join(', ')}</p>
    <p>{objective.cardinality} records · Key fields {objective.primary_key_fields?.join(', ')}</p>
    <ul>{objective.fields?.map(field => <li key={field.field_id}>{field.labels.join(', ')} · {field.kind}</li>)}</ul>
    <p>{String(run.coverage?.accepted ?? 0)} rows with required field evidence</p>
    <details>
      <summary>View proposed schema and extraction selectors</summary>
      <pre>{JSON.stringify(objective, null, 2)}</pre>
    </details>
    <label><input type="checkbox" checked={confirmed === digest}
      onChange={e => setConfirmed(e.target.checked ? digest : '')} />
      I checked the proposed fields, identity, and scope against my instruction
    </label>
    <button disabled={busy || confirmed !== digest} onClick={() => onReview({ revision: run.revision, preview_digest: digest })}>
      Approve and publish records
    </button>
  </div>
}

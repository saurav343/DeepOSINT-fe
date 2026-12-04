import { useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { Building2, ChevronDown, FileText, Layers, Link2, Network, Paperclip, Search, Send, Settings, SlidersHorizontal, Table2, X } from 'lucide-react'
import { availability, useCapabilities } from '../services/capabilities'
import { ErrorMessage, Modal } from '../shared/ui'
import { CrawlLimits } from './CrawlLimits'
import { clearDraft, parseUrls, updateDraft, useDraft, type Mode } from './draft'

const modeCards = [
  { id: 'url', label: 'Prompt + URL', summary: 'Give a task and a URL (e.g., startup directory)', icon: Link2, capability: 'ai_planning' },
  { id: 'bulk', label: 'Bulk Target', summary: 'Upload CSV/Excel with multiple URLs', icon: FileText, capability: 'csv_xlsx_import' },
  { id: 'discovery', label: 'Discovery (No URL)', summary: 'Just give a topic and let AI find targets', icon: Search, capability: 'zero_url_discovery' },
] as const
const examples = [
  ['url', Building2, 'Crawl a startup directory and extract companies, founders and vendors'],
  ['discovery', Search, 'Find all FinTech startups in Delhi NCR and their CEOs'],
  ['url', Network, "Map a company’s service providers and their founders (depth 2)"],
] as const

export function Home() {
  const draft = useDraft()
  const location = useLocation()
  const navigate = useNavigate()
  const capabilities = useCapabilities()
  const [advanced, setAdvanced] = useState(false)
  const [dialog, setDialog] = useState<'urls' | 'submit'>()
  const [urlText, setUrlText] = useState('')
  const [feedback, setFeedback] = useState<unknown>()
  const fileInput = useRef<HTMLInputElement>(null)
  const promptInput = useRef<HTMLTextAreaElement>(null)
  const mode = modeCards.find(item => item.id === draft.mode)!
  const service = capabilities.isSuccess && !capabilities.isError ? availability(capabilities.data[mode.capability]) : 'Unverified'
  const reset = location.state?.reset

  useEffect(() => {
    if (!reset) return
    clearDraft()
    setAdvanced(false)
    setFeedback(undefined)
    setDialog(undefined)
    promptInput.current?.focus()
    navigate('/', { replace: true })
  }, [reset, navigate])

  function selectMode(mode: Mode) {
    updateDraft({ mode })
    setFeedback(undefined)
  }

  function closeDialog() { setDialog(undefined); setFeedback(undefined) }

  function attachFile(file?: File) {
    setFeedback(undefined)
    if (!file) return
    if (!/\.(csv|xlsx|xls)$/i.test(file.name) || file.size === 0 || file.size > 10 * 1024 * 1024) {
      setFeedback(new Error('Choose a non-empty CSV, XLSX or XLS file up to 10 MB.'))
      return
    }
    updateDraft({ file, mode: 'bulk' })
  }

  function submit() {
    if (draft.prompt.trim()) { setFeedback(undefined); setDialog('submit') }
    else if (draft.mode === 'url' && draft.urls.length) navigate('/planner')
  }

  return <section className="home" aria-labelledby="page-title">
    <section className="welcome">
      <Layers className="welcome-mark" strokeWidth={1.55} aria-hidden="true" />
      <h1 id="page-title">What do you want to <em>explore</em> today?</h1>
      <p>Find, crawl and map companies, people, socials, vendors and more — with a simple prompt.</p>
    </section>
    <fieldset className="mode-list"><legend className="sr-only">Input mode</legend>
      {modeCards.map(({ id, label, summary, icon: Icon }) => <label className="mode-card" key={id}>
        <input type="radio" name="mode" checked={draft.mode === id} onChange={() => selectMode(id)} />
        <span className="mode-icon"><Icon aria-hidden="true" /></span><span className="mode-text"><strong>{label}</strong><small>{summary}</small></span><span className="radio" aria-hidden="true" />
      </label>)}
    </fieldset>
    <form className="composer" onSubmit={e => { e.preventDefault(); submit() }}>
      <textarea ref={promptInput} aria-label="Data mining task" maxLength={12000} value={draft.prompt}
        placeholder={draft.mode === 'discovery' ? 'Describe your research topic…' : 'Describe your data mining task...'}
        onChange={e => updateDraft({ prompt: e.target.value })}
        onKeyDown={e => {
          if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && e.keyCode !== 229) {
            e.preventDefault()
            submit()
          }
        }} />
      {draft.mode === 'url' && draft.urls.length > 0 && <ul className="attachments">{draft.urls.map(url => <li key={url}>{url}<button type="button" aria-label={'Remove ' + url} onClick={() => updateDraft({ urls: draft.urls.filter(item => item !== url) })}><X size={15} /></button></li>)}</ul>}
      {draft.mode === 'bulk' && draft.file && <ul className="attachments"><li>{draft.file.name} · selected locally<button type="button" aria-label="Remove file" onClick={() => updateDraft({ file: null })}><X size={15} /></button></li></ul>}
      {!dialog && <ErrorMessage error={feedback} />}
      <div className="composer-bar">
        <div className="attach-buttons">
          {draft.mode === 'url' && <button type="button" className="outline" onClick={() => { setUrlText(draft.urls.join('\n')); setFeedback(undefined); setDialog('urls') }}><Paperclip />Attach URL</button>}
          {draft.mode !== 'discovery' && <button type="button" className="outline" onClick={() => fileInput.current?.click()}><Table2 />Upload CSV/Excel</button>}
          <input hidden type="file" accept=".csv,.xls,.xlsx" ref={fileInput} onChange={e => { attachFile(e.target.files?.[0]); e.target.value = '' }} />
        </div>
        <button type="button" className="icon-button" aria-label="Advanced settings" aria-expanded={advanced} aria-controls="advanced-options" onClick={() => setAdvanced(!advanced)}><SlidersHorizontal /></button>
        <button className="send" aria-label="Review task" disabled={!draft.prompt.trim() && !(draft.mode === 'url' && draft.urls.length)}><Send size={19} /></button>
      </div>
    </form>
    <div className="advanced">
      <button type="button" aria-expanded={advanced} aria-controls="advanced-options" onClick={() => setAdvanced(!advanced)}>
        <Settings aria-hidden="true" /><span>Advanced Options <small>(Depth, Data Fields, Budget, Models)</small></span><ChevronDown className={advanced ? 'turn' : ''} aria-hidden="true" />
      </button>
      <div id="advanced-options" className="advanced-body" hidden={!advanced}>
        <p>{mode.label} service: {service}.</p>
        <div className="fields draft-limits"><CrawlLimits limits={draft.limits} change={limits => updateDraft({ limits })} /></div>
        <p>Review authorized origins and select an available engine in the manual planner.</p>
        <Link className="outline" to="/planner">Open manual crawl planner</Link>
      </div>
    </div>
    <section className="examples" aria-labelledby="examples-title"><h2 id="examples-title">Try an example:</h2>
      <div>{examples.map(([id, Icon, example]) => <button key={example} onClick={() => { selectMode(id); updateDraft({ prompt: example }); promptInput.current?.focus() }}><Icon aria-hidden="true" /><span>{example}</span></button>)}</div>
    </section>
    {dialog === 'urls' && <Modal title="Attach URLs" onClose={closeDialog}>
      <form className="form-stack" onSubmit={e => {
        e.preventDefault()
        try { updateDraft({ urls: parseUrls(urlText) }); closeDialog(); promptInput.current?.focus() }
        catch (error) { setFeedback(error) }
      }}>
        <label>Seed URLs<textarea autoFocus rows={5} placeholder="https://example.com/" value={urlText} onChange={e => setUrlText(e.target.value)} /></label>
        <p className="muted">Enter up to 20 authorized URLs, one per line.</p>
        <ErrorMessage error={feedback} /><button className="primary">Attach URLs</button>
      </form>
    </Modal>}
    {dialog === 'submit' && <Modal title={mode.label} onClose={closeDialog}>
      <p>{mode.label} service: {service}. Your draft is still in this workspace.</p>
      {draft.mode === 'url' && <><p>The manual planner runs a structured crawl using the seeds and settings you review there. It leaves your natural-language draft here.</p><Link className="primary" to="/planner">Open manual crawl planner</Link></>}
      {draft.mode === 'bulk' && <p>File selection stays in this browser session. Import preview and URL column mapping require an import service.</p>}
      {draft.mode === 'discovery' && <p>Target review requires a configured discovery service.</p>}
    </Modal>}
  </section>
}

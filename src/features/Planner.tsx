import { useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { Link, useNavigate } from 'react-router-dom'
import { api, payload, queryClient, type Schema } from '../services/api'
import { availability, useCapabilities, useSession } from '../services/capabilities'
import { ErrorMessage, Page } from '../shared/ui'
import { parseUrls, useDraft } from './draft'
import { CrawlLimits } from './CrawlLimits'

type Input = Schema['JobInput']
export function Planner() {
  const draft = useDraft()
  const navigate = useNavigate()
  const signedIn = useSession()
  const capabilities = useCapabilities()
  const [seeds, setSeeds] = useState(draft.urls.join('\n'))
  const [provider, setProvider] = useState<NonNullable<Input['provider']>>('auto')
  const [limits, setLimits] = useState(draft.limits)
  const [confirmed, setConfirmed] = useState(false)
  const [error, setError] = useState<unknown>()
  const [review, setReview] = useState<{ input: Input; details: Schema['Validation']; key: string }>()
  let urls: string[] = []
  try { urls = parseUrls(seeds) } catch { /* Validate on submit. */ }
  const origins = [...new Set(urls.map(url => new URL(url).origin))]
  const options = (['http', 'scrapy', 'browser'] as const).filter(item => capabilities.isSuccess && availability(capabilities.data[item]) === 'Available')
  const permitted = signedIn && options.length > 0 && (provider === 'auto' || options.includes(provider))

  function resetReview() { setReview(undefined); setError(undefined) }
  const validate = useMutation({
    mutationFn: async (input: Input) => payload(await api.POST('/api/v1/jobs/validate', { body: input })),
  })
  const create = useMutation({
    mutationFn: async (selection: NonNullable<typeof review>) => payload(await api.POST('/api/v1/jobs', {
      body: selection.input, headers: { 'Idempotency-Key': selection.key },
    })),
    onSuccess(job) { void queryClient.invalidateQueries({ queryKey: ['jobs'] }); navigate('/runs/' + job.id) },
  })
  const busy = validate.isPending || create.isPending
  return <Page title="Manual crawl planner" intro="Review authorized seeds, set limits and validate the structured request with DeepOSINT.">
    <form className="panel form-stack" onSubmit={async event => {
      event.preventDefault()
      if (!permitted || !confirmed || busy) return
      resetReview()
      try {
        const input: Input = { ...limits, seeds: parseUrls(seeds), authorized_origins: origins, provider }
        const details = await validate.mutateAsync(input)
        if (details.valid !== true || !Array.isArray(details.seeds) || !Array.isArray(details.authorized_origins)) throw new Error('The gateway did not validate this plan.')
        setReview({ input, details, key: crypto.randomUUID() })
      } catch (failure) { setError(failure) }
    }}>
      {draft.prompt.trim() && <p className="notice">Your natural-language instructions are saved in the workspace. This planner uses the structured fields below.</p>}
      {!signedIn && <p className="notice"><Link to="/login" state={{ from: '/planner' }}>Operator sign in</Link> is required to validate or create a run.</p>}
      {signedIn && !permitted && <p className="notice">{capabilities.isPending ? 'Checking engine capabilities…' : 'A supported crawl engine must be available before validation.'}</p>}
      <label>Seed URLs<textarea rows={4} value={seeds} placeholder="https://example.com/" onChange={e => { setSeeds(e.target.value); setConfirmed(false); resetReview() }} disabled={busy} required /></label>
      <div><strong>Authorized origins</strong><p className="muted">{origins.length ? origins.join(', ') : 'Origins appear when you enter valid URLs.'}</p></div>
      <label className="check"><input type="checkbox" checked={confirmed} onChange={e => { setConfirmed(e.target.checked); resetReview() }} disabled={busy || !origins.length} />I have permission to crawl these origins.</label>
      <details><summary>Crawl settings</summary><div className="fields">
        <label>Engine<select aria-label="Engine" value={provider} disabled={busy} onChange={e => { setProvider(e.target.value as typeof provider); resetReview() }}>
          <option value="auto">Automatic</option>{options.map(item => <option value={item} key={item}>{item}</option>)}
        </select></label>
        <CrawlLimits limits={limits} change={value => { setLimits(value); resetReview() }} disabled={busy} />
      </div></details>
      <ErrorMessage error={error} />
      <button className="primary" disabled={!permitted || !confirmed || busy || !!review}>{validate.isPending ? 'Validating…' : 'Validate crawl plan'}</button>
    </form>
    <p><Link to="/plans">Draft advanced extraction requirements</Link></p>
    {review && <section className="panel form-stack"><h2>Validated crawl plan</h2><p>Gateway-approved origins: {review.details.authorized_origins.join(', ')}</p>
      <ul>{review.details.seeds.map(url => <li key={url}>{url}</li>)}</ul>
      <p>Creating a run saves the plan. Start it from Runs & Activity when ready.</p>
      <ErrorMessage error={create.error} /><button className="primary" disabled={busy || !permitted || !confirmed} onClick={() => create.mutate(review)}>{create.isPending ? 'Creating…' : 'Create run'}</button>
    </section>}
  </Page>
}

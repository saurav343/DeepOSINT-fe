import { useState } from 'react'

type SelectorKind = 'css' | 'xpath'
type ExtractionMode = 'text' | 'attr' | 'nested'
type ValueType = 'str' | 'int' | 'float' | 'bool' | 'date' | 'list' | 'url' | 'json'
export type ExtractionField = {
  key: string
  field_id: string
  selector: string
  selector_type: SelectorKind
  extract: ExtractionMode
  attribute: string
  multiple: boolean
  required: boolean
  value_type: ValueType
  pattern: string
  nested_fields: ExtractionField[]
}

const makeField = (): ExtractionField => ({ key: crypto.randomUUID(), field_id: '', selector: '', selector_type: 'css', extract: 'text', attribute: '', multiple: false, required: false, value_type: 'str', pattern: '', nested_fields: [] })
const ACTIONS = ['navigate', 'wait_for_selector', 'click', 'expand_section', 'switch_tab', 'scroll', 'paginate', 'extract_visible', 'capture_screenshot'] as const
type WorkflowAction = typeof ACTIONS[number]
type WorkflowStep = { key: string; action: WorkflowAction; target_url: string; selector: string; attribute: string; tab_index: string; scroll_steps: number; pagination_selector: string; max_pages: number; screenshot_mode: 'off' | 'viewport' | 'full'; timeout_seconds: number }
const makeStep = (): WorkflowStep => ({ key: crypto.randomUUID(), action: 'navigate', target_url: '', selector: '', attribute: '', tab_index: '', scroll_steps: 1, pagination_selector: '', max_pages: 1, screenshot_mode: 'viewport', timeout_seconds: 5 })

function validateSelector(selector: string, method: SelectorKind, nonDestructive = false) {
  if (!selector.trim()) throw new Error('Selector is required.')
  if (selector.length > 512) throw new Error('Selector must be 512 characters or fewer.')
  try {
    if (method === 'css') document.querySelector(selector)
    else document.createExpression(selector)
  } catch { throw new Error('Enter a valid ' + (method === 'css' ? 'CSS' : 'XPath') + ' selector.') }
  const normalized = selector.toLowerCase().replace(/\s+/g, '')
  const restrictedTokens = ['<script', 'javascript:', 'input[type=', '[type=password', '[type=file', '[type=submit', 'type="submit"', "type='submit'", 'type=submit', 'type="password"', "type='password'", 'type="file"', "type='file'"]
  if (nonDestructive && (restrictedTokens.some(token => normalized.includes(token)) || /(^|[\s>+~,(])(form|input|select|textarea)(?=$|\W)/i.test(selector))) {
    throw new Error('Browser actions are restricted to non-destructive content selectors.')
  }
}

function validateFields(fields: ExtractionField[]): string[] {
  const errors: string[] = []
  let count = 0
  const visit = (items: ExtractionField[], depth: number) => {
    if (depth > 5) errors.push('Nested extraction can be at most five levels deep.')
    const siblingIds = new Set<string>()
    for (const field of items) {
      count += 1
      const id = field.field_id.trim()
      if (!/^[A-Za-z0-9_.-]{1,64}$/.test(id)) errors.push('Field identifiers must use letters, numbers, dots, underscores or hyphens (up to 64 characters).')
      if (siblingIds.has(id)) errors.push('Duplicate field identifier “' + id + '” at the same level.')
      siblingIds.add(id)
      try { validateSelector(field.selector, field.selector_type) } catch (error) { errors.push((id || 'Unnamed field') + ': ' + (error instanceof Error ? error.message : 'Invalid selector.')) }
      if (field.extract === 'attr' && !field.attribute.trim()) errors.push((id || 'Unnamed field') + ': attribute name is required for attribute extraction.')
      if (field.extract === 'nested' && field.nested_fields.length === 0) errors.push((id || 'Unnamed field') + ': nested extraction needs at least one child field.')
      if (field.extract !== 'nested' && field.nested_fields.length) errors.push((id || 'Unnamed field') + ': child fields require nested extraction mode.')
      if (field.pattern) { try { new RegExp(field.pattern) } catch { errors.push((id || 'Unnamed field') + ': validation pattern is not a valid regular expression.') } }
      visit(field.nested_fields, depth + 1)
    }
    if (items.length > (depth === 0 ? 32 : 16)) errors.push(depth === 0 ? 'A schema can have at most 32 top-level fields.' : 'A field can have at most 16 child fields.')
  }
  visit(fields, 1)
  if (count > 128) errors.push('A schema can have at most 128 fields in total.')
  return [...new Set(errors)]
}

function FieldEditor({ field, path, siblings, update, remove }: { field: ExtractionField; path: string; siblings: ExtractionField[]; update: (next: ExtractionField[]) => void; remove: () => void }) {
  const patch = (changes: Partial<ExtractionField>) => update(siblings.map(item => item.key === field.key ? { ...item, ...changes } : item))
  const selectorError = field.selector ? (() => { try { validateSelector(field.selector, field.selector_type); return '' } catch (error) { return error instanceof Error ? error.message : 'Invalid selector.' } })() : ''
  return <fieldset className="schema-field">
    <legend>Field {path}{field.field_id ? ' · ' + field.field_id : ''}</legend>
    <div className="fields">
      <label>Field identifier<input aria-label={'Field identifier ' + path} maxLength={64} value={field.field_id} onChange={event => patch({ field_id: event.target.value })} /></label>
      <label>Selector type<select value={field.selector_type} onChange={event => patch({ selector_type: event.target.value as SelectorKind })}><option value="css">CSS</option><option value="xpath">XPath</option></select></label>
      <label className="wide-field">Selector<input aria-label={'Extraction selector ' + path} maxLength={512} value={field.selector} onChange={event => patch({ selector: event.target.value })} aria-invalid={!!selectorError} aria-describedby={selectorError ? 'selector-' + field.key : undefined} /></label>
      {selectorError && <p className="notice error wide-field" id={'selector-' + field.key}>{selectorError}</p>}
      <label>Extraction mode<select value={field.extract} onChange={event => patch({ extract: event.target.value as ExtractionMode, nested_fields: event.target.value === 'nested' ? field.nested_fields : [], attribute: event.target.value === 'attr' ? field.attribute : '' })}><option value="text">Text</option><option value="attr">Attribute</option><option value="nested">Nested fields</option></select></label>
      <label>Value type<select value={field.value_type} onChange={event => patch({ value_type: event.target.value as ValueType })}><option value="str">String</option><option value="int">Integer</option><option value="float">Float</option><option value="bool">Boolean</option><option value="date">Date</option><option value="list">List</option><option value="url">URL</option><option value="json">JSON</option></select></label>
      {field.extract === 'attr' && <label>Attribute name<input maxLength={64} value={field.attribute} onChange={event => patch({ attribute: event.target.value })} /></label>}
      <label>Validation pattern (optional)<input maxLength={256} value={field.pattern} onChange={event => patch({ pattern: event.target.value })} /></label>
      <label className="check"><input type="checkbox" checked={field.required} onChange={event => patch({ required: event.target.checked })} />Required</label>
      <label className="check"><input type="checkbox" checked={field.multiple} onChange={event => patch({ multiple: event.target.checked })} />Multiple values</label>
    </div>
    <div className="action-row"><button type="button" className="outline" onClick={remove}>Remove field</button>
      {field.extract === 'nested' && <button type="button" className="outline" disabled={field.nested_fields.length >= 16} onClick={() => patch({ nested_fields: [...field.nested_fields, makeField()] })}>Add child field</button>}</div>
    {!!field.nested_fields.length && <div className="nested-fields" aria-label={'Child fields for ' + (field.field_id || `field ${path}`)}>
      {field.nested_fields.map((child, childIndex) => <FieldEditor key={child.key} field={child} path={`${path}.${childIndex + 1}`} siblings={field.nested_fields} update={nested_fields => patch({ nested_fields })} remove={() => patch({ nested_fields: field.nested_fields.filter(item => item.key !== child.key) })} />)}
    </div>}
  </fieldset>
}

export function ExtractionSchemaEditor({ fields, setFields }: { fields: ExtractionField[]; setFields: (fields: ExtractionField[]) => void }) {
  const errors = validateFields(fields)
  return <section className="form-stack" aria-labelledby="extraction-schema-title">
    <div><h2 id="extraction-schema-title">Extraction schema</h2><p>Build a field specification validated locally and sent with the gateway mining plan.</p></div>
    {fields.map((field, index) => <FieldEditor key={field.key} field={field} path={String(index + 1)} siblings={fields} update={setFields} remove={() => setFields(fields.filter(item => item.key !== field.key))} />)}
    <button type="button" className="outline" disabled={fields.length >= 32} onClick={() => setFields([...fields, makeField()])}>Add extraction field</button>
    <div aria-live="polite">{errors.length ? <ul className="notice error" aria-label="Extraction schema validation errors">{errors.map((error, index) => <li key={index}>{error}</li>)}</ul> : <p className="notice">{fields.length ? 'Extraction schema is valid.' : 'Add at least one field to validate the schema.'}</p>}</div>
  </section>
}

function validateWorkflow(steps: WorkflowStep[], maxTotal: number, workflowId: string) {
  const errors: string[] = []
  if (!/^[A-Za-z0-9_.-]{1,64}$/.test(workflowId)) errors.push('Workflow identifier must use letters, numbers, dots, underscores or hyphens (up to 64 characters).')
  if (!steps.length) errors.push('Add at least one workflow step.')
  if (steps.length > 25) errors.push('A workflow can have at most 25 steps.')
  if (!Number.isFinite(maxTotal) || maxTotal <= 0) errors.push('Maximum workflow duration must be greater than zero.')
  if (steps.reduce((sum, step) => sum + step.timeout_seconds, 0) > maxTotal) errors.push('The sum of step timeouts exceeds the workflow duration limit.')
  steps.forEach((step, index) => {
    const label = 'Step ' + (index + 1) + ': '
    if (!Number.isFinite(step.timeout_seconds) || step.timeout_seconds <= 0) errors.push(label + 'timeout must be greater than zero.')
    if (['navigate', 'switch_tab'].includes(step.action) && step.target_url) { try { const url = new URL(step.target_url); if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) throw new Error() } catch { errors.push(label + 'enter a credential-free HTTP or HTTPS URL.') } }
    if (step.action === 'navigate' && !step.target_url.trim()) errors.push(label + 'navigation needs a target URL.')
    if (['wait_for_selector', 'click', 'expand_section'].includes(step.action)) { try { validateSelector(step.selector, 'css', true) } catch (error) { errors.push(label + (error instanceof Error ? error.message : 'Selector is invalid.')) } }
    if (step.action === 'paginate') {
      try { validateSelector(step.pagination_selector || step.selector, 'css', true) } catch (error) { errors.push(label + 'pagination: ' + (error instanceof Error ? error.message : 'Selector is invalid.')) }
      if (!Number.isInteger(step.max_pages) || step.max_pages < 1 || step.max_pages > 10) errors.push(label + 'maximum pages must be a whole number from 1 to 10.')
    }
    if (step.action === 'switch_tab' && !step.target_url.trim() && (!step.tab_index || Number(step.tab_index) < 0)) errors.push(label + 'provide a non-negative tab index or approved HTTP(S) URL.')
    if (step.action === 'switch_tab' && step.tab_index !== '' && (!Number.isInteger(Number(step.tab_index)) || Number(step.tab_index) < 0)) errors.push(label + 'tab index must be a non-negative whole number.')
    if (step.action === 'scroll' && (!Number.isInteger(step.scroll_steps) || step.scroll_steps < 1 || step.scroll_steps > 12)) errors.push(label + 'scroll steps must be a whole number from 1 to 12.')
    if (step.action === 'capture_screenshot' && step.screenshot_mode === 'off') errors.push(label + 'choose viewport or full page screenshot mode.')
  })
  return errors
}

function toActionPayload(step: WorkflowStep) {
  const { action, target_url, selector, attribute, tab_index, scroll_steps, pagination_selector, max_pages, screenshot_mode, timeout_seconds } = step
  return {
    action,
    timeout_seconds,
    ...(target_url ? { target_url } : {}),
    ...(selector ? { selector } : {}),
    ...(attribute ? { attribute } : {}),
    ...(tab_index !== '' ? { tab_index: Number(tab_index) } : {}),
    ...(action === 'scroll' ? { scroll_steps } : {}),
    ...(action === 'paginate' ? { pagination_selector, max_pages } : {}),
    ...(action === 'capture_screenshot' ? { screenshot_mode } : {}),
  }
}

export function BrowserWorkflowEditor() {
  const [steps, setSteps] = useState<WorkflowStep[]>([])
  const [maxTotal, setMaxTotal] = useState(25)
  const [workflowId, setWorkflowId] = useState('default')
  const [review, setReview] = useState(false)
  const errors = validateWorkflow(steps, maxTotal, workflowId)
  const change = (step: WorkflowStep, fields: Partial<WorkflowStep>) => setSteps(current => current.map(item => item.key === step.key ? { ...item, ...fields } : item))
  return <section className="form-stack workflow-editor" aria-labelledby="browser-workflow-title">
    <div><h2 id="browser-workflow-title">Browser workflow</h2><p>Non-destructive, local-only draft based on the engine domain schema. Execution remains gated until the gateway publishes a compatible contract.</p></div>
    <div className="fields">
      <label>Workflow identifier<input maxLength={64} value={workflowId} onChange={event => setWorkflowId(event.target.value)} /></label>
      <label>Maximum total duration (seconds)<input type="number" min="0.1" step="0.1" value={maxTotal} onChange={event => setMaxTotal(Number(event.target.value))} /></label>
    </div>
    {steps.map((step, index) => <fieldset className="schema-field" key={step.key}><legend>Step {index + 1}</legend>
      <div className="fields">
        <label>Workflow action<select value={step.action} onChange={event => change(step, { action: event.target.value as WorkflowAction })}>{ACTIONS.map(action => <option key={action} value={action}>{action.replaceAll('_', ' ')}</option>)}</select></label>
        <label>Timeout (seconds)<input type="number" min="0.1" step="0.1" value={step.timeout_seconds} onChange={event => change(step, { timeout_seconds: Number(event.target.value) })} /></label>
        {['navigate', 'switch_tab'].includes(step.action) && <label>Approved target URL<input type="url" maxLength={2048} value={step.target_url} onChange={event => change(step, { target_url: event.target.value })} placeholder="https://example.com" /></label>}
        {step.action === 'switch_tab' && <label>Tab index (optional)<input type="number" min="0" step="1" value={step.tab_index} onChange={event => change(step, { tab_index: event.target.value })} /></label>}
        {['wait_for_selector', 'click', 'expand_section', 'paginate'].includes(step.action) && <label>CSS selector<input maxLength={512} value={step.selector} onChange={event => change(step, { selector: event.target.value })} placeholder="main article" /></label>}
        {step.action === 'extract_visible' && <label>Attribute (optional)<input maxLength={64} value={step.attribute} onChange={event => change(step, { attribute: event.target.value })} /></label>}
        {['scroll', 'paginate'].includes(step.action) && <label>{step.action === 'scroll' ? 'Scroll steps' : 'Maximum pages'}<input type="number" min="1" max={step.action === 'scroll' ? 12 : 10} step="1" value={step.action === 'scroll' ? step.scroll_steps : step.max_pages} onChange={event => change(step, step.action === 'scroll' ? { scroll_steps: Number(event.target.value) } : { max_pages: Number(event.target.value) })} /></label>}
        {step.action === 'paginate' && <label>Pagination CSS selector<input maxLength={512} value={step.pagination_selector} onChange={event => change(step, { pagination_selector: event.target.value })} placeholder="a[rel=next]" /></label>}
        {step.action === 'capture_screenshot' && <label>Screenshot mode<select value={step.screenshot_mode} onChange={event => change(step, { screenshot_mode: event.target.value as WorkflowStep['screenshot_mode'] })}><option value="viewport">Viewport</option><option value="full">Full page</option><option value="off">Off</option></select></label>}
      </div>
      <div className="action-row">
        <button type="button" className="outline" disabled={index === 0} onClick={() => setSteps(current => { const next = [...current]; [next[index - 1], next[index]] = [next[index], next[index - 1]]; return next })}>Move up</button>
        <button type="button" className="outline" disabled={index === steps.length - 1} onClick={() => setSteps(current => { const next = [...current]; [next[index + 1], next[index]] = [next[index], next[index + 1]]; return next })}>Move down</button>
        <button type="button" className="outline" onClick={() => setSteps(current => current.filter(item => item.key !== step.key))}>Remove step</button>
      </div>
    </fieldset>)}
    <button type="button" className="outline" disabled={steps.length >= 25} onClick={() => setSteps(current => [...current, makeStep()])}>Add workflow step</button>
    {errors.length > 0 && <ul className="notice error" aria-label="Workflow validation errors">{errors.map((error, index) => <li key={index}>{error}</li>)}</ul>}
    {errors.length === 0 && steps.length > 0 && <p className="notice" role="status">Workflow draft is valid. It is not submitted or executable through the current gateway.</p>}
    <button type="button" className="outline" disabled={errors.length > 0} onClick={() => setReview(value => !value)}>{review ? 'Hide workflow review' : 'Review workflow draft'}</button>
    {review && errors.length === 0 && <pre className="artifact-preview" aria-label="Workflow draft JSON">{JSON.stringify({ workflow_id: workflowId, max_total_seconds: maxTotal, require_interaction_provider: false, actions: steps.map(toActionPayload) }, null, 2)}</pre>}
  </section>
}

export function validateExtractionFields(fields: ExtractionField[]) { return validateFields(fields) }

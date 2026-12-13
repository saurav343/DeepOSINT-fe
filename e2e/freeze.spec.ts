import { mkdir } from 'node:fs/promises'
import { test, expect } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { followEvents, parseEventJson, readEventFrames } from '../src/services/eventStream'

test('future workspaces expose drafts and keep service operations gated', async ({ page }) => {
  await mkdir('docs/freeze/screenshots', { recursive: true })
  await page.setViewportSize({ width: 1440, height: 900 })
  const routes = ['/projects', '/projects/example', '/chats/example', '/plans', '/imports', '/discovery', '/graphs', '/entities/example', '/runs', '/planner', '/datasets', '/exports', '/monitor', '/settings/models', '/settings/notifications', '/login', '/register', '/forgot-password']
  for (const route of routes) {
    await page.goto(route)
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(1440)
    await page.screenshot({ path: 'docs/freeze/screenshots/' + route.slice(1).replaceAll('/', '-') + '.png', fullPage: true })
  }
  await page.goto('/imports')
  await page.getByLabel('Choose CSV or Excel file').setInputFiles({ name: 'targets.csv', mimeType: 'text/csv', buffer: Buffer.from('url\nhttps://example.com') })
  await expect(page.getByText(/targets.csv.*selected locally/)).toBeVisible()
  await expect(page.getByRole('button', { name: 'Upload and validate' })).toBeDisabled()
  await page.goto('/plans')
  await page.getByLabel('Seed URLs').fill('https://example.com')
  await page.getByRole('button', { name: 'Add extraction field' }).click()
  await page.getByRole('textbox', { name: 'Field identifier 1' }).fill('Product')
  await page.getByRole('textbox', { name: 'Extraction selector 1' }).fill('article')
  await page.getByLabel('Extraction mode').selectOption('nested')
  await page.getByRole('button', { name: 'Add child field' }).click()
  await page.getByRole('textbox', { name: 'Field identifier 1.1' }).fill('Title')
  await page.getByRole('textbox', { name: 'Extraction selector 1.1' }).fill('h1')
  await page.getByRole('button', { name: 'Add child field' }).click()
  await page.getByRole('textbox', { name: 'Field identifier 1.2' }).fill('Title')
  await page.getByRole('textbox', { name: 'Extraction selector 1.2' }).fill('h2')
  await expect(page.getByRole('list', { name: 'Extraction schema validation errors' })).toContainText('Duplicate field identifier')
  await page.getByRole('textbox', { name: 'Field identifier 1.2' }).fill('Summary')
  await expect(page.getByText('Extraction schema is valid.')).toBeVisible()
  await page.getByRole('button', { name: 'Validate local draft' }).click()
  await expect(page.getByRole('status').filter({ hasText: 'Local draft validated' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Approve with gateway' })).toBeDisabled()
  await page.getByRole('button', { name: 'Add workflow step' }).click()
  await page.getByLabel('Workflow action').selectOption('click')
  await page.getByLabel('CSS selector').fill('button[type=submit]')
  await expect(page.getByRole('list', { name: 'Workflow validation errors' })).toContainText('non-destructive')
  await page.getByLabel('CSS selector').fill('main article')
  await page.getByRole('button', { name: 'Add workflow step' }).click()
  await page.getByLabel('Approved target URL').fill('https://example.com')
  await page.getByRole('button', { name: 'Move up' }).nth(1).click()
  await page.getByRole('button', { name: 'Review workflow draft' }).click()
  await expect(page.getByLabel('Workflow draft JSON')).toHaveText(/"actions": \[\s*\{\s*"action": "navigate"/)
  await expect(page.getByLabel('Workflow draft JSON')).toContainText('"action": "click"')
  await page.getByRole('button', { name: 'Remove step' }).first().click()
  await page.getByRole('button', { name: 'Remove field' }).nth(2).click()
  await page.getByRole('button', { name: 'Remove field' }).nth(1).click()
  await page.getByRole('button', { name: 'Remove field' }).click()
  await page.setViewportSize({ width: 360, height: 800 })
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(360)
  expect((await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze()).violations).toEqual([])
})

test('event reconciliation is ordered, bounded and abortable', async () => {
  const applied: number[] = []
  const controller = new AbortController()
  await followEvents({
    cursor: 0, signal: controller.signal,
    async *source() {
      yield { id: 'one', sequence: 1, value: 'first' }
      yield { id: 'one', sequence: 1, value: 'duplicate' }
      yield { id: 'three', sequence: 3, value: 'third' }
      yield { id: 'four', sequence: 4, value: 'late' }
    },
    snapshot: async () => 2,
    apply: event => { applied.push(event.sequence); if (event.sequence === 3) controller.abort() },
    fallback: () => { throw new Error('Cancelled streams should not enable fallback.') },
  })
  expect(applied).toEqual([1, 3])
  expect(() => parseEventJson('{"id":"x","sequence":"invalid"}', value => value)).toThrow()
  expect(parseEventJson('{"id":"x","sequence":2,"value":"ok"}', value => String(value)).value).toBe('ok')
})

test('bounded graph component supports filters and source evidence', async ({ page }) => {
  await page.goto('/e2e/fixtures/graph.html')
  await expect(page.getByLabel('Entity relationships')).toBeVisible()
  await page.getByLabel('Inspect node').selectOption('a')
  await page.getByRole('button', { name: 'Collapse branch (1 entity)' }).click()
  await page.getByRole('button', { name: 'Expand branch (1 entity)' }).click()
  await page.getByRole('button', { name: 'references evidence' }).click()
  await expect(page.getByRole('dialog')).toContainText('Fixture reference')
  await page.keyboard.press('Escape')
  await page.getByLabel('Entity type').selectOption('Website')
  await expect(page.getByLabel('Inspect node').locator('option')).toHaveCount(2)
  await page.getByLabel('Find entity').fill('Unknown')
  await expect(page.getByRole('heading', { name: 'No entity relationships to display' })).toBeVisible()
})

test('SSE framing accepts split CRLF and multiline data', async () => {
  async function* chunks() {
    yield ': heartbeat\r\ndata: {"id":"a",\r'
    yield '\ndata: "sequence":1,"value":"ready"}\r\n\r\n'
  }
  const events = []
  for await (const event of readEventFrames(chunks(), value => String(value), new AbortController().signal)) events.push(event)
  expect(events).toEqual([{ id: 'a', sequence: 1, value: 'ready' }])
})

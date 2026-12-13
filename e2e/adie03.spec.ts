import { execFileSync, spawn, type ChildProcess } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { expect, test } from '@playwright/test'

const schema = (ratings: boolean) => ({
  cardinality: 'multiple', primary_key_fields: ['id'],
  fields: [
    { field_id: 'id', kind: 'text', labels: ['id'] },
    { field_id: 'title', kind: 'text', labels: ['title'] },
    { field_id: 'price', kind: 'price', labels: ['price'] },
    ...(ratings ? [{ field_id: 'rating', kind: 'integer', labels: ['rating'] }] : []),
  ],
  selectors: {
    record_selector: 'article.card',
    fields: [
      { field_id: 'id', selector: 'a', attribute: 'data-id' },
      { field_id: 'title', selector: 'a', attribute: 'title' },
      { field_id: 'price', selector: 'p.price' },
      ...(ratings ? [{ field_id: 'rating', selector: 'p.rating' }] : []),
    ],
  },
})

test('authenticated conversation persists through an interrupted job, enrichment, export and reopening', async ({ page }) => {
  const state = mkdtempSync(path.join(os.tmpdir(), 'adie03-browser-'))
  const processes: ChildProcess[] = []
  const launch = async () => {
    const child = spawn('..\\DeepOSINT-be\\.venv\\Scripts\\python.exe', ['e2e/run_adie03_backend.py'], {
      env: { ...process.env, ADIE03_E2E_STATE: state }, stdio: 'ignore',
    })
    processes.push(child)
    await expect.poll(async () => {
      try { return (await fetch('http://127.0.0.1:18783/health/ready', { signal: AbortSignal.timeout(1000) })).status }
      catch { return 0 }
    }, { timeout: 15_000 }).toBe(200)
    return child
  }
  const stop = (child: ChildProcess) => {
    if (!child.pid || child.exitCode !== null) return
    execFileSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' })
  }
  const login = async () => {
    await page.getByLabel('Operator password').fill('adie03-fixture-operator')
    await page.getByRole('button', { name: 'Sign in', exact: true }).click()
    await expect(page.getByRole('button', { name: 'Engine: Ready' })).toBeVisible()
  }
  try {
    const first = await launch()
    await page.goto('/login')
    await login()
    await page.getByRole('button', { name: 'New Chat' }).click()
    await page.getByLabel('Conversation title').fill('Catalogue session')
    await page.getByRole('button', { name: 'Create conversation' }).click()
    await expect(page.getByRole('heading', { name: 'Catalogue session' })).toBeVisible()
    const conversationUrl = page.url()
    await page.getByLabel('Operation').selectOption('research')
    await page.getByLabel('Instruction').fill('Collect titles and prices')
    await page.getByLabel('Seed URLs').fill('https://example.com/')
    await page.getByLabel('Explicit objective JSON').fill(JSON.stringify(schema(false)))
    await page.getByRole('button', { name: 'Submit turn' }).click()
    await expect(page.getByRole('button', { name: 'Approve listed origins' })).toBeVisible()
    expect(existsSync(path.join(state, 'interruption-marker'))).toBe(false)
    await page.getByRole('button', { name: 'Approve listed origins' }).click()
    await expect.poll(() => existsSync(path.join(state, 'interruption-marker')), { timeout: 12_000 }).toBe(true)
    stop(first)
    await launch()
    await page.goto(conversationUrl)
    await page.getByRole('link', { name: 'Operator sign in' }).click()
    await login()
    await expect(page.getByText('Research completed. Records with verified fields in this turn: 2.')).toBeVisible({ timeout: 25_000 })
    const region = page.getByRole('region', { name: 'Message history' })
    const dataset = await region.getByRole('link', { name: 'Open research dataset' }).getAttribute('href')
    await page.getByLabel('Operation').selectOption('research')
    await page.getByLabel('Instruction').fill('Add ratings to the existing books')
    await page.getByLabel('Explicit objective JSON').fill(JSON.stringify(schema(true)))
    await page.getByRole('button', { name: 'Submit turn' }).click()
    await expect(region.getByRole('link', { name: 'Open research dataset' })).toHaveCount(2, { timeout: 25_000 })
    expect(await region.getByRole('link', { name: 'Open research dataset' }).last().getAttribute('href')).toBe(dataset)
    await page.getByLabel('Operation').selectOption('export')
    await page.getByLabel('Instruction').fill('Export the current catalogue')
    await page.getByRole('button', { name: 'Submit turn' }).click()
    await region.getByRole('link', { name: 'Download current dataset' }).click()
    const [file] = await Promise.all([
      page.waitForEvent('download'), page.getByRole('button', { name: /Canonical JSON/ }).click(),
    ])
    const exported = JSON.parse(readFileSync((await file.path())!, 'utf8'))
    expect(exported.canonical_records).toHaveLength(2)
    expect(exported.canonical_records[0].fields).toEqual(expect.arrayContaining([
      expect.objectContaining({ field_id: 'rating', status: 'verified' }),
      expect.objectContaining({ field_id: 'price', status: 'verified' }),
    ]))
    await page.getByRole('link', { name: 'Catalogue session' }).click()
    await page.reload()
    await page.getByRole('link', { name: 'Operator sign in' }).click()
    await login()
    await expect(page.getByText('Export the current catalogue')).toBeVisible()
    expect(page.url()).toBe(conversationUrl)
  } finally {
    for (const child of processes) stop(child)
  }
})

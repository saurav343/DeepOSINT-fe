import { execFileSync, spawn, type ChildProcess } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { expect, test, type Page } from '@playwright/test'

const catalogue = `<main>
  <article class="card"><h3><a title="One" href="/one">First</a></h3><p class="rating">3</p></article>
  <article class="card"><h3><a title="Two" href="/two">Second</a></h3><p class="rating">5</p></article>
</main>`

function backend(nativeOnly = false) {
  const directory = mkdtempSync(path.join(os.tmpdir(), 'adie04-browser-'))
  const processes: ChildProcess[] = []
  const start = async () => {
    const child = spawn('..\\DeepOSINT-be\\.venv\\Scripts\\python.exe', ['e2e/run_adie04_backend.py'], {
      env: { ...process.env, ADIE04_E2E_STATE: directory, ADIE04_E2E_NATIVE_ONLY: nativeOnly ? '1' : '0' },
      stdio: 'ignore', windowsHide: true,
    })
    processes.push(child)
    await expect.poll(async () => {
      if (child.exitCode !== null) return 0
      try { return (await fetch('http://127.0.0.1:18784/health/ready', { signal: AbortSignal.timeout(1000) })).status }
      catch { return 0 }
    }, { timeout: 15_000 }).toBe(200)
    return child
  }
  const stop = (child: ChildProcess) => {
    if (child.pid && child.exitCode === null && child.signalCode === null) {
      execFileSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true })
    }
  }
  return { directory, start, stop, stopAll: () => processes.forEach(stop) }
}

async function signIn(page: Page) {
  await page.getByLabel('Operator password').fill('adie04-fixture-operator')
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Engine: Ready' })).toBeVisible()
}

async function reopen(page: Page, conversation: string) {
  await page.goto(conversation)
  await page.getByRole('link', { name: 'Operator sign in' }).click()
  await signIn(page)
}

async function ended(child: ChildProcess) {
  await new Promise<void>(resolve => child.exitCode !== null || child.signalCode !== null
    ? resolve() : child.once('exit', () => resolve()))
}

test('saved HTML can be reviewed, published, exported and recovered after interruption', async ({ page }) => {
  const { directory, start, stop, stopAll } = backend()
  try {
    const first = await start()
    await page.goto('/login')
    await signIn(page)
    await page.getByRole('button', { name: 'New Chat' }).click()
    await page.getByLabel('Conversation title').fill('Saved catalogue')
    await page.getByRole('button', { name: 'Create conversation' }).click()
    await expect(page.getByRole('heading', { name: 'Saved catalogue' })).toBeVisible()
    const conversation = page.url()
    await page.getByLabel('Saved HTML source URL').fill('https://example.com/list')
    await page.getByLabel('Saved HTML file').setInputFiles({
      name: 'fixture.html', mimeType: 'text/html', buffer: Buffer.from(catalogue),
    })
    await page.getByRole('button', { name: 'Attach saved HTML' }).click()
    await expect(page.getByLabel('Operation')).toHaveValue('agent')
    await page.getByLabel('Instruction').fill('Collect the full title and product URL for each item.')
    await page.getByRole('button', { name: 'Submit turn' }).click()
    await page.getByRole('button', { name: 'Approve listed origins' }).click()
    await expect(page.getByRole('heading', { name: 'Review objective before publishing' })).toBeVisible({ timeout: 15_000 })
    await expect(page.getByText('inspect · completed · inspected · model', { exact: true })).toBeVisible()
    await expect(page.getByText('extract · completed · extracted · model', { exact: true })).toBeVisible()
    await page.getByLabel('I checked the proposed fields, identity, and scope against my instruction').check()
    await page.getByRole('button', { name: 'Approve and publish records' }).click()
    await expect(page.getByRole('link', { name: 'Open published records and evidence' })).toBeVisible()
    await page.getByLabel('Instruction').fill('Check the same catalogue once more.')
    await page.getByRole('button', { name: 'Submit turn' }).click()
    await expect.poll(() => existsSync(path.join(directory, 'inference-pending')), { timeout: 10_000 }).toBe(true)
    stop(first)
    await ended(first)
    await start()
    await reopen(page, conversation)
    await expect(page.getByText('The prior run was interrupted before publication.', { exact: true })).toBeVisible()
    await expect(page.getByText('primary controller · interrupted · model', { exact: true })).toBeVisible()
    await page.getByRole('link', { name: 'Download current dataset' }).click()
    const [file] = await Promise.all([
      page.waitForEvent('download'), page.getByRole('button', { name: /Canonical JSON/ }).click(),
    ])
    const result = JSON.parse(readFileSync((await file.path())!, 'utf8'))
    expect(result.canonical_records).toHaveLength(2)
    expect(new Set(result.canonical_records.map((row: { record_id: string }) => row.record_id)).size).toBe(2)
  } finally {
    stopAll()
  }
})

const nativeObjective = JSON.stringify({
  cardinality: 'multiple',
  primary_key_fields: ['product_url'],
  fields: [
    { field_id: 'title', labels: ['Full title'] },
    { field_id: 'product_url', labels: ['Product URL'], kind: 'url' },
  ],
  selectors: { record_selector: 'article.card', fields: [
    { field_id: 'title', selector: 'h3 a', attribute: 'title' },
    { field_id: 'product_url', selector: 'h3 a', attribute: 'href', transform: 'resolve_url' },
  ] },
})

test('native research stays usable without a primary model and fences an interrupted tool', async ({ page }) => {
  const { directory, start, stop, stopAll } = backend(true)
  try {
    const first = await start()
    await page.goto('/login')
    await signIn(page)
    await page.getByRole('button', { name: 'New Chat' }).click()
    await page.getByLabel('Conversation title').fill('Native catalogue')
    await page.getByRole('button', { name: 'Create conversation' }).click()
    await expect(page.getByRole('heading', { name: 'Native catalogue' })).toBeVisible()
    const conversation = page.url()
    await page.getByLabel('Saved HTML source URL').fill('https://example.com/list')
    await page.getByLabel('Saved HTML file').setInputFiles({
      name: 'fixture.html', mimeType: 'text/html', buffer: Buffer.from(catalogue),
    })
    await page.getByRole('button', { name: 'Attach saved HTML' }).click()
    await expect(page.getByText('Primary model profile unavailable.', { exact: true })).toBeVisible()
    await page.getByLabel('Execution mode').selectOption('native')
    await page.getByLabel('Research objective JSON').fill(nativeObjective)
    await page.getByLabel('Instruction').fill('Run the reviewed title and URL objective.')
    await page.getByRole('button', { name: 'Submit turn' }).click()
    await page.getByRole('button', { name: 'Approve listed origins' }).click()
    await expect(page.getByText('extract · completed · extracted · native', { exact: true })).toBeVisible()
    await page.getByLabel('I checked the proposed fields, identity, and scope against my instruction').check()
    await page.getByRole('button', { name: 'Approve and publish records' }).click()
    await expect(page.getByRole('link', { name: 'Open published records and evidence' })).toBeVisible()

    writeFileSync(path.join(directory, 'arm-native-pause'), '')
    await page.getByLabel('Instruction').fill('Run the same explicit objective again.')
    await page.getByRole('button', { name: 'Submit turn' }).click()
    await expect.poll(() => existsSync(path.join(directory, 'native-extract-pending'))).toBe(true)
    stop(first)
    await ended(first)
    const recovered = await start()
    await reopen(page, conversation)
    await expect(page.getByText('extract · interrupted · native', { exact: true })).toBeVisible()
    await expect(page.getByText('The prior run was interrupted before publication.', { exact: true })).toBeVisible()
    await page.getByRole('link', { name: 'Download current dataset' }).click()
    const [file] = await Promise.all([
      page.waitForEvent('download'), page.getByRole('button', { name: /Canonical JSON/ }).click(),
    ])
    const output = JSON.parse(readFileSync((await file.path())!, 'utf8'))
    expect(output.canonical_records).toHaveLength(2)
    for (const row of output.canonical_records) {
      expect(row.fields).toEqual(expect.arrayContaining([
        expect.objectContaining({ field_id: 'title', status: 'verified', evidence: expect.any(Array) }),
      ]))
    }

    await reopen(page, conversation)
    await page.getByLabel('Operation').selectOption('agent')
    await page.getByLabel('Execution mode').selectOption('native')
    await page.getByLabel('Research source').selectOption({ label: 'https://example.com/list' })
    const enriched = JSON.parse(nativeObjective)
    enriched.fields.push({ field_id: 'rating', labels: ['Rating'], kind: 'integer' })
    enriched.selectors.fields.push({ field_id: 'rating', selector: 'p.rating' })
    await page.getByLabel('Research objective JSON').fill(JSON.stringify(enriched))
    await page.getByLabel('Instruction').fill('Add ratings while keeping the two existing fields.')
    await page.getByRole('button', { name: 'Submit turn' }).click()
    await expect(page.getByRole('heading', { name: 'Review objective before publishing' })).toBeVisible()
    writeFileSync(path.join(directory, 'arm-publication-pause'), '')
    const confirm = page.getByLabel('I checked the proposed fields, identity, and scope against my instruction')
    await confirm.check()
    await page.getByRole('button', { name: 'Approve and publish records' }).click()
    await expect.poll(() => existsSync(path.join(directory, 'native-publication-pending'))).toBe(true)
    stop(recovered)
    await ended(recovered)
    await start()
    await reopen(page, conversation)
    await expect(page.getByRole('heading', { name: 'Review objective before publishing' })).toBeVisible()
    await expect(page.getByText('Reviewed saved-HTML records were published.', { exact: true })).toHaveCount(1)
    await confirm.check()
    await page.getByRole('button', { name: 'Approve and publish records' }).click()
    await expect(page.getByText('Reviewed saved-HTML records were published.', { exact: true })).toHaveCount(2)
    await page.getByRole('link', { name: 'Download current dataset' }).last().click()
    const [updatedFile] = await Promise.all([
      page.waitForEvent('download'), page.getByRole('button', { name: /Canonical JSON/ }).click(),
    ])
    const updated = JSON.parse(readFileSync((await updatedFile.path())!, 'utf8'))
    expect(updated.canonical_records).toHaveLength(2)
    for (const row of updated.canonical_records) {
      expect(row.fields).toEqual(expect.arrayContaining([
        expect.objectContaining({ field_id: 'rating', status: 'verified', evidence: expect.any(Array) }),
      ]))
    }
  } finally {
    stopAll()
  }
})

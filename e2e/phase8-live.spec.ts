import { test, expect } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'

test('Prompt + URL automatically shows structured page fields with artifact evidence', async ({ page }) => {
  await page.goto('/login')
  await page.getByLabel('Operator password').fill('disposable-test-operator-credential')
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Engine: Ready' })).toBeVisible()
  await page.getByRole('radio', { name: /Prompt \+ URL/ }).check()
  await page.getByRole('textbox', { name: 'Data mining task' }).fill(
    'Extract the page title, main heading, description and all visible links. Return structured data with source evidence.',
  )
  await page.getByRole('button', { name: 'Attach URL', exact: true }).click()
  await page.getByRole('textbox', { name: 'Seed URLs' }).fill('https://example.com/')
  await page.getByRole('button', { name: 'Attach URLs', exact: true }).click()
  await page.getByRole('button', { name: 'Advanced Options' }).click()
  await page.getByLabel('Maximum pages', { exact: true }).fill('1')
  await page.getByLabel('Crawl depth', { exact: true }).fill('0')
  const planned = page.waitForResponse(response => response.url().endsWith('/workspace/plan'))
  await page.getByRole('button', { name: 'Review task' }).click()
  const plan = (await (await planned).json()).data
  expect(plan.valid).toBe(true)
  expect(plan.interpreted_objective.fields.map((field: { field_id: string }) => field.field_id).sort()).toEqual(
    ['page.description', 'page.heading', 'page.links', 'page.title'],
  )
  await page.waitForURL(/\/chats\/app_/)
  await expect(page.getByText(/Extraction complete/)).toBeVisible({ timeout: 45_000 })
  await expect(page.locator('dl').filter({ hasText: 'Accepted entities' })).toContainText('Accepted entities0')
  const response = page.waitForResponse(res => /\/datasets\/[^/]+\/records\?/.test(res.url()))
  await page.getByRole('link', { name: 'Browse records & evidence' }).click()
  const recordsResponse = await response
  expect(recordsResponse.status()).toBe(200)
  const { structured_items: [record], items } = (await recordsResponse.json()).data
  expect(items).toEqual([])
  expect(record.source_url).toBe('https://example.com/')
  expect(record.fields).toHaveLength(4)
  const panel = page.getByRole('region', { name: 'Structured extraction' })
  for (const label of ['Page title', 'Main heading', 'Description', 'Visible links']) {
    await expect(panel.getByText(label, { exact: true })).toBeVisible()
  }
  for (const field of record.fields) {
    if (field.status === 'missing') {
      expect(field.value).toBeNull()
      expect(field.evidence).toEqual([])
    } else {
      expect(field.evidence.length).toBeGreaterThan(0)
      expect(field.evidence[0].artifact_sha256).toBe(record.artifact_sha256)
    }
  }
  const title = record.fields.find((field: { field_id: string }) => field.field_id === 'page.title')
  const description = record.fields.find((field: { field_id: string }) => field.field_id === 'page.description')
  expect(title.value).toBeTruthy()
  expect(description.value).toBeTruthy()
  await expect(panel.getByText(description.value, { exact: true })).toBeVisible()
  if (record.fields.some((field: { status: string }) => field.status === 'missing')) {
    await expect(panel.getByText(/No verified value/).first()).toBeVisible()
  }
  if (process.env.DATAMINE_E2E_BROWSER === '1') {
    expect(plan.provider).toBe('browser')
    const links = record.fields.find((field: { field_id: string }) => field.field_id === 'page.links')
    expect(links.value.length).toBeGreaterThan(0)
    await expect(panel.getByText(links.value[0].text, { exact: true })).toBeVisible()
  }
  await panel.getByText('Page title source evidence', { exact: true }).click()
  await expect(panel.getByText(title.evidence[0].quote, { exact: true })).toBeVisible()
  const download = page.waitForEvent('download')
  await panel.getByRole('button', { name: 'Download source artifact' }).click()
  expect((await download).suggestedFilename()).toContain(record.artifact_sha256)
})

test('Phase 8 live integrated UI: Mode A, B, C, Graph, Evidence, Exports, DPAPI Vault & Backup Ops', async ({ page }) => {
  test.setTimeout(120_000)
  await page.goto('/login')
  await page.getByLabel('Operator password').fill('disposable-test-operator-credential')
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Engine: Ready' })).toBeVisible()

  // 1. Mode A from home composer through automatic extraction.
  await page.getByRole('radio', { name: /Prompt \+ URL/ }).check()
  await page.getByRole('textbox', { name: 'Data mining task' }).fill('Extract company name and product name')
  await page.getByRole('button', { name: 'Attach URL', exact: true }).click()
  await page.getByRole('textbox', { name: 'Seed URLs' }).fill('https://example.com/')
  await page.getByRole('button', { name: 'Attach URLs', exact: true }).click()
  await page.getByRole('button', { name: 'Review task' }).click()
  await page.waitForURL(/\/chats\/app_/, { timeout: 15_000 })
  await expect(page.getByText(/Extraction complete|No requested fields verified/).first()).toBeVisible({ timeout: 35_000 })

  // 2. Mode B Bulk CSV upload via sidebar SPA navigation (preserves in-memory bearer session)
  await page.getByRole('link', { name: 'Bulk Import', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Bulk URL & Spreadsheet Import' })).toBeVisible()
  const csvSample = [
    'Company,Website',
    '"=CMD|\'/c calc\'!A0",https://example.com/',
    'Outside Co,https://outside.invalid/item-2',
  ].join('\n')
  await page.getByLabel('Choose CSV or Excel file').setInputFiles({
    name: 'targets.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from(csvSample),
  })
  await page.getByRole('button', { name: 'Upload and validate' }).click()
  await expect(page.getByRole('heading', { name: /Import preview/ })).toBeVisible()
  await expect(page.getByText(/Unapproved origins excluded.*outside\.invalid/)).toBeVisible()
  await expect(page.locator('table')).toContainText("'=CMD")
  expect((await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze()).violations).toEqual([])
  await page.getByRole('button', { name: /Submit 1 authorized targets/ }).click()
  await page.waitForURL(/\/chats\/app_/, { timeout: 15_000 })

  await expect(page.getByText(/completed/).first()).toBeVisible({ timeout: 20_000 })

  // 3. Mode C executes through the discovery workspace without external search
  await page.getByRole('link', { name: 'Discovery', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Zero-URL Autonomous Discovery' })).toBeVisible()
  await page.getByLabel('Optional seed URLs').fill('https://example.com/')
  await page.getByRole('button', { name: 'Create discovery plan' }).click()
  await expect(page.getByRole('status').first()).toContainText('Discovery plan created')
  const discoveryRun = page.waitForResponse(response => response.request().method() === 'POST' && /\/discovery\/jobs\/[^/]+\/run$/.test(response.url()), { timeout: 100_000 })
  await page.getByRole('button', { name: 'Run Discovery', exact: true }).click()
  const discoveryResponse = await discoveryRun
  expect(discoveryResponse.ok()).toBeTruthy()
  const discoveryState = (await discoveryResponse.json()).data.state
  expect(discoveryState.pages_acquired).toBeGreaterThan(0)
  expect(discoveryState.search_spend_microusd).toBe(0)
  await expect(page.getByRole('status').first()).toContainText('finished')
  expect((await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze()).violations).toEqual([])

  // 4. Datasets (Data Explorer), Interactive Entity Graph (@xyflow/react), and Dataset Exports
  await page.getByRole('link', { name: 'Data Explorer', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Datasets' })).toBeVisible()
  expect((await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze()).violations).toEqual([])

  await page.getByRole('link', { name: 'Entity Graph', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Knowledge Graph Explorer' })).toBeVisible()
  expect((await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze()).violations).toEqual([])

  await page.getByRole('link', { name: 'Reports & Exports', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Dataset Export Manager' })).toBeVisible()
  const exportBtn = page.getByRole('button', { name: /Structured JSON/ })
  if (await exportBtn.isEnabled()) {
    const dlPromise = page.waitForEvent('download')
    await exportBtn.click()
    const dl = await dlPromise
    expect(dl.suggestedFilename()).toMatch(/\.json$/)
  }
  expect((await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze()).violations).toEqual([])

  // 5. Providers & DPAPI Credential Vault (masked preview verified, raw value never leaked)
  await page.getByRole('link', { name: 'Settings', exact: true }).click()
  await page.getByRole('link', { name: 'Models', exact: true }).click()
  await expect(page.getByText('Windows DPAPI encrypted credential vault')).toBeVisible()
  await page.getByLabel('New secret value').fill('tvly-e2e-mask-secret-887766')
  await page.getByRole('button', { name: /Encrypt & save secret/i }).click()
  await expect(page.getByRole('status').first()).toContainText('Saved tavily_api_key')
  expect(await page.locator('body').innerText()).not.toContain('887766')
  await page.getByRole('button', { name: 'Clear' }).first().click()
  await expect(page.getByRole('status').first()).toContainText('Deleted vault entry')
  expect((await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze()).violations).toEqual([])

  // 6. Operational Diagnostics, Coordinated Backup & Isolated Restore Verification
  await page.getByRole('link', { name: 'Engine Monitor', exact: true }).click()
  await expect(page.getByText(/Live host & dependency diagnostics/)).toBeVisible()
  await page.getByRole('button', { name: 'Create coordinated backup' }).click()
  await expect(page.getByRole('status').first()).toContainText('Created hot backup')
  await page.getByRole('button', { name: 'Verify SHA-256' }).first().click()
  await expect(page.getByRole('status').first()).toContainText('SHA-256 checksums verified')
  await page.getByRole('button', { name: 'Isolated restore test' }).first().click()
  await expect(page.getByRole('status').first()).toContainText('Isolated restore test passed')
  expect((await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze()).violations).toEqual([])
})

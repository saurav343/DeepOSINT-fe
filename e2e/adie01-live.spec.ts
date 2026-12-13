import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { test, expect, type Page } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'

const OPERATOR_PASS = 'adie01-e2e-operator-passphrase'

async function addSchemaField(
  page: Page,
  indexOneBased: number,
  fieldId: string,
  selector: string,
  valueType: 'str' | 'int' | 'float' | 'bool' | 'json',
  required: boolean,
) {
  await page.getByRole('button', { name: 'Add extraction field' }).click()
  const idx = String(indexOneBased)
  await page.getByLabel(`Field identifier ${idx}`, { exact: true }).fill(fieldId)
  await page.getByLabel(`Extraction selector ${idx}`, { exact: true }).fill(selector)
  const fieldset = page.locator('fieldset.schema-field').nth(indexOneBased - 1)
  await fieldset.getByLabel('Value type').selectOption(valueType)
  const reqBox = fieldset.getByLabel('Required')
  if (required) {
    await reqBox.check()
  } else {
    await reqBox.uncheck()
  }
}

test('D01-06: Authenticated Mode A submit -> auto extraction -> evidence & 3 parsed exports + API/error states', async ({ page, request }) => {
  // 1. Authenticate through login UI
  await page.goto('/login')
  await page.getByLabel('Operator password').fill(OPERATOR_PASS)
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Engine: Ready' })).toBeVisible()

  // Direct API token for HTTP edge-case verification (limit=25 accepted vs limit=26 rejected 422)
  const loginRes = await request.post('http://127.0.0.1:18767/api/v1/auth/login', {
    data: { password: OPERATOR_PASS },
  })
  const { access_token: token } = await loginRes.json()
  const authHeaders = { Authorization: `Bearer ${token}` }

  // 2. Navigate client-side to /plans so in-memory bearer token remains active (no full page reload)
  await page.getByRole('button', { name: /Advanced Options/ }).click()
  await page.getByRole('link', { name: 'Open manual crawl planner' }).click()
  await page.getByRole('link', { name: 'Draft advanced extraction requirements' }).click()
  await page.waitForURL(/\/plans/)
  await page.getByLabel('Natural-language extraction requirements').fill('Extract vendor record with boolean, zero, empty string, json, and optional missing field.')
  await page.getByLabel('Dataset identifier').fill('ds_adie01_e2e')
  await page.getByLabel('Seed URLs').fill('https://example.com/vendor-single.html')
  await page.getByLabel('Extraction schema identifier').fill('vendor_profile_v1')

  await addSchemaField(page, 1, 'page.title', 'title', 'str', true)
  await addSchemaField(page, 2, 'page.heading', 'h1', 'str', true)
  await addSchemaField(page, 3, 'vendor_name', 'dl dd', 'str', true)
  await addSchemaField(page, 4, 'is_active', 'dl dd', 'bool', false)
  await addSchemaField(page, 5, 'open_issues', 'dl dd', 'int', false)
  await addSchemaField(page, 6, 'notes', 'dl dd', 'str', false)
  await addSchemaField(page, 7, 'summary_json', 'dl dd', 'json', false)
  await addSchemaField(page, 8, 'contact_phone', 'dl dd', 'str', false)

  const planRespPromise = page.waitForResponse(r => r.url().endsWith('/workspace/plan'))
  await page.getByRole('button', { name: 'Approve with gateway' }).click()
  const planJson = await (await planRespPromise).json()
  expect(planJson.data.valid).toBe(true)
  expect(planJson.data.interpreted_objective.schema_id).toBe('vendor_profile_v1')

  // Launch workspace job immediately (automatic crawl + automatic extraction, no manual extract click)
  await page.getByRole('button', { name: /Create & start workspace job/ }).click()
  await page.waitForURL(/\/chats\/app_/)

  await expect(page.getByTestId('job-extraction-status')).toContainText('Extraction complete', { timeout: 30_000 })
  await expect(page.getByTestId('job-acquisition-status')).toContainText('completed')
  await expect(page.getByTestId('job-coverage-status')).toContainText('Required complete (optional absent)')
  await expect(page.getByTestId('job-record-count')).toContainText('1')
  await expect(page.locator('dl').filter({ hasText: 'Accepted entities' })).toContainText('Accepted entities0')

  // 3. Open dataset view & inspect exact canonical fields, falsy/empty/missing values, and source evidence
  const recordsReq = page.waitForResponse(r => /\/datasets\/ds_adie01_e2e\/records\?/.test(r.url()))
  await page.getByRole('link', { name: 'Browse records & evidence' }).click()
  await page.waitForURL(/\/datasets\/ds_adie01_e2e/)
  expect((await recordsReq).status()).toBe(200)

  await expect(page.getByTestId('dataset-record-count')).toHaveText('1')
  const panel = page.getByTestId('structured-records-panel')
  await expect(panel.getByTestId('structured-record-card')).toHaveCount(1)

  const activeRow = panel.locator('[data-field-id="is_active"]')
  await expect(activeRow).toHaveAttribute('data-field-status', 'verified')
  await expect(activeRow).toContainText('false')

  const issuesRow = panel.locator('[data-field-id="open_issues"]')
  await expect(issuesRow).toHaveAttribute('data-field-status', 'verified')
  await expect(issuesRow).toContainText('0')

  const notesRow = panel.locator('[data-field-id="notes"]')
  await expect(notesRow).toHaveAttribute('data-field-status', 'verified')
  await expect(notesRow).toContainText('(empty string "")')

  const phoneRow = panel.locator('[data-field-id="contact_phone"]')
  await expect(phoneRow).toHaveAttribute('data-field-status', 'missing')
  await expect(phoneRow).toContainText('No verified value')

  // Inspect source evidence quote and trigger real source artifact download
  const vendorRow = panel.locator('[data-field-id="vendor_name"]')
  await vendorRow.locator('summary').click()
  await expect(vendorRow).toContainText('Vendor Name: Apex Boreal Labs')
  await expect(vendorRow).toContainText('https://example.com/vendor-single.html')
  const [artifactDownload] = await Promise.all([
    page.waitForEvent('download'),
    vendorRow.getByRole('button', { name: 'Download source artifact' }).click(),
  ])
  const artPath = await artifactDownload.path()
  expect(artPath).toBeTruthy()
  const artBytes = readFileSync(artPath!)
  expect(artBytes.toString('utf8')).toContain('Precision thermal sensors')

  // Accessibility check on dataset records main region (0 critical/serious issues)
  const axe = await new AxeBuilder({ page })
    .include('main')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
    .analyze()
  expect(axe.violations.filter(v => v.impact === 'critical' || v.impact === 'serious')).toEqual([])

  // 4. Download JSON, CSV, and XLSX exports from UI and parse downloaded bytes
  await page.getByRole('link', { name: /Export JSON \/ CSV \/ XLSX/ }).click()
  await page.waitForURL(/\/exports/)

  const [dlJson] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: /Canonical JSON/ }).click(),
  ])
  const parsedJson = JSON.parse(readFileSync((await dlJson.path())!, 'utf8'))
  expect(parsedJson.canonical_records).toHaveLength(1)
  const jsonFields = Object.fromEntries(parsedJson.canonical_records[0].fields.map((f: { field_id: string }) => [f.field_id, f]))
  expect(jsonFields.is_active.value).toBe(false)
  expect(jsonFields.open_issues.value).toBe(0)
  expect(jsonFields.notes.value).toBe('')
  expect(jsonFields.summary_json.value).toEqual({ voltage: 12, nested: { ip: 'IP67' } })
  expect(jsonFields.contact_phone.status).toBe('missing')
  expect(jsonFields.contact_phone.value).toBeNull()

  const [dlCsv] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: /Formula-safe CSV/ }).click(),
  ])
  const csvText = readFileSync((await dlCsv.path())!, 'utf8').trim()
  const csvLines = csvText.split(/\r?\n/)
  expect(csvLines).toHaveLength(2)
  expect(csvLines[0]).toContain('is_active')
  expect(csvLines[0]).toContain('contact_phone__status')
  expect(csvLines[1]).toContain('Apex Boreal Labs')
  expect(csvLines[1]).toContain(',false,verified,')
  expect(csvLines[1]).toContain(',0,verified,')
  expect(csvLines[1]).toContain(',missing,')

  const [dlXlsx] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: /Multi-sheet Excel XLSX/ }).click(),
  ])
  const xlsxPath = (await dlXlsx.path())!
  const xlsxBytes = readFileSync(xlsxPath)
  expect(xlsxBytes.subarray(0, 2).toString('utf8')).toBe('PK')
  expect(xlsxBytes.length).toBeGreaterThan(1000)
  const pyParsed = execFileSync(
    '..\\DeepOSINT-be\\.venv\\Scripts\\python.exe',
    [
      '-c',
      'import json, sys; from pathlib import Path; sys.path.insert(0, "..\\\\DeepOSINT-be"); from engine.ingestion.xlsx import read_xlsx_sheets; print(json.dumps(read_xlsx_sheets(Path(sys.argv[1]).read_bytes())))',
      xlsxPath,
    ],
    { encoding: 'utf8' },
  )
  const sheets = JSON.parse(pyParsed) as Record<string, string[][]>
  expect(Object.keys(sheets)).toEqual(expect.arrayContaining(['Records', 'Evidence', 'Conflicts']))
  expect(sheets.Records).toHaveLength(2)
  const xMap = Object.fromEntries(sheets.Records[0].map((h, i) => [h, sheets.Records[1][i]]))
  expect(xMap.vendor_name).toBe('Apex Boreal Labs')
  expect(xMap.is_active).toBe('false')
  expect(xMap.open_issues).toBe('0')
  expect(xMap.contact_phone__status).toBe('missing')
  expect(sheets.Evidence.length).toBeGreaterThanOrEqual(2)

  // 5. Verify API pagination bounds, empty dataset state, and 404 unknown dataset UI error (via client-side SPA navigation)
  const pageOk = await request.get('http://127.0.0.1:18767/api/v1/datasets/ds_adie01_e2e/records?limit=25', { headers: authHeaders })
  expect(pageOk.status()).toBe(200)
  const pageTooLarge = await request.get('http://127.0.0.1:18767/api/v1/datasets/ds_adie01_e2e/records?limit=26', { headers: authHeaders })
  expect(pageTooLarge.status()).toBe(422)

  await page.getByRole('link', { name: 'Data Explorer' }).click()
  await page.getByRole('link', { name: 'ds_adie01_empty' }).click()
  await expect(page.getByTestId('dataset-record-count')).toHaveText('0')
  await expect(page.getByTestId('structured-records-panel')).toContainText('No structured records on this page.')

  await page.evaluate(() => {
    window.history.pushState({}, '', '/datasets/ds_nonexistent_404')
    window.dispatchEvent(new PopStateEvent('popstate'))
  })
  await expect(page.getByRole('alert')).toBeVisible()
})

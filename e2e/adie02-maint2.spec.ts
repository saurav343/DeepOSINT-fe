import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'

const objective = 'Extract all book listings from the first catalogue page. For each book, collect its full title, price, currency, availability, star rating and product URL. Create one separate structured record per book. Preserve source evidence for each field. Do not invent missing values.'
const fields = { title: 'text', price: 'price', currency: 'text', availability: 'text', rating: 'integer', product_url: 'url' }
const explicit = {
  cardinality: 'multiple',
  primary_key_fields: ['product_url'],
  fields: Object.entries(fields).map(([field_id, kind]) => ({ field_id, labels: [field_id], kind })),
  selectors: {
    record_selector: 'article.product_pod',
    fields: [
      { field_id: 'title', selector: 'h3 a', attribute: 'title' },
      { field_id: 'price', selector: 'p.price_color' },
      { field_id: 'currency', selector: 'p.price_color', transform: 'currency' },
      { field_id: 'availability', selector: 'p.availability' },
      { field_id: 'rating', selector: 'p.star-rating', attribute: 'class', transform: 'token_map',
        tokens: { One: '1', Two: '2', Three: '3', Four: '4', Five: '5' } },
      { field_id: 'product_url', selector: 'h3 a', attribute: 'href', transform: 'resolve_url' },
    ],
  },
}

test('reviews unresolved requirements and exports source-verified records from the archived catalogue', async ({ page, request }) => {
  await page.goto('/login')
  await page.getByLabel('Operator password').fill('adie02-maint2-fixture-operator')
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Engine: Ready' })).toBeVisible()
  await page.evaluate(() => {
    window.history.pushState({}, '', '/plans')
    window.dispatchEvent(new PopStateEvent('popstate'))
  })
  await page.getByLabel('Natural-language extraction requirements').fill(objective)
  await page.getByLabel('Dataset identifier').fill('ds_maint2_books')
  await page.getByLabel('Seed URLs').fill('https://books.toscrape.com/')
  await page.getByRole('button', { name: 'Approve with gateway' }).click()
  await expect(page.getByText('Unresolved requirements from the original draft')).toBeVisible()
  await expect(page.getByText('product.price · price · Required')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Create & start workspace job' })).toHaveCount(0)
  await expect(page.getByLabel('Natural-language extraction requirements')).toHaveValue(objective)

  await page.getByLabel('Explicit objective JSON').fill(JSON.stringify(explicit))
  await page.getByRole('button', { name: 'Approve with gateway' }).click()
  await expect(page.getByText('Strategy: Offline CSS selectors.', { exact: false })).toBeVisible()
  await page.getByRole('button', { name: 'Create & start workspace job' }).click()
  await expect(page.getByTestId('job-record-count')).toHaveText('20')
  await expect(page.getByLabel('Record coverage')).toContainText('Detected 20 · Processed 20 · Rejected 0 · Unprocessed 0')
  await page.getByRole('link', { name: 'ds_maint2_books' }).click()
  await expect(page.getByTestId('structured-record-card')).toHaveCount(20)
  const firstCard = page.getByTestId('structured-record-card').filter({ hasText: 'A Light in the Attic' })
  await firstCard.getByText('Title source evidence').click()
  await expect(firstCard.locator('[data-field-id="title"]').getByText(/Artifact characters/)).toBeVisible()

  await page.getByRole('link', { name: /Export JSON \/ CSV \/ XLSX/ }).click()
  const download = async (name: RegExp) => {
    const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name }).click()])
    return (await file.path())!
  }
  const parsed = JSON.parse(readFileSync(await download(/Canonical JSON/), 'utf8'))
  const truth = JSON.parse(readFileSync('../DeepOSINT-be/reports/adie/ADIE-02/evidence/books_uat_root_cause.json', 'utf8'))
  expect(parsed.canonical_records).toHaveLength(20)
  type Row = { fields: Array<{ field_id: string; value: unknown; evidence: Array<{ offset_basis: string }> }> }
  for (const record of parsed.canonical_records as Row[]) {
    const values = Object.fromEntries(record.fields.map(field => [field.field_id, field.value]))
    const golden = truth.ground_truth.find((entry: { values: { product_url: string } }) => entry.values.product_url === values.product_url)
    expect(golden).toBeTruthy()
    expect(values).toEqual({ ...golden.values, price: { amount: golden.values.price, currency: 'GBP' } })
    expect(record.fields.every(field => field.evidence[0]?.offset_basis === 'artifact_utf8_chars')).toBe(true)
  }
  const csv = await download(/Formula-safe CSV/)
  const xlsx = await download(/Multi-sheet Excel XLSX/)
  const decoded = execFileSync('..\\DeepOSINT-be\\.venv\\Scripts\\python.exe', [
    '-X', 'utf8', '-c',
    'import csv,json,sys; from pathlib import Path; sys.path.insert(0,"../DeepOSINT-be"); from engine.ingestion.xlsx import read_xlsx_sheets; s=read_xlsx_sheets(Path(sys.argv[2]).read_bytes()); print(json.dumps([list(csv.DictReader(open(sys.argv[1],encoding="utf-8-sig",newline=""))),[dict(zip(s["Records"][0],r)) for r in s["Records"][1:]],len(s["Evidence"])-1]))',
    csv, xlsx,
  ], { encoding: 'utf8' })
  const [csvRows, xlsxRows, evidenceCount] = JSON.parse(decoded)
  expect(csvRows).toHaveLength(20)
  expect(xlsxRows).toEqual(csvRows)
  expect(evidenceCount).toBe(120)
  expect(new Set(csvRows.map((row: { product_url: string }) => row.product_url)).size).toBe(20)
  expect((await request.get('/api/v1/datasets/ds_maint2_books/records')).status()).toBe(401)
})

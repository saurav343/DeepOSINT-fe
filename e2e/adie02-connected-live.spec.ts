import { execFileSync, spawn, type ChildProcess } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { expect, test, type Page } from '@playwright/test'

const OPERATOR_PASS = 'adie02-live-e2e-operator'
const SECRET_VALUE = 'adie02-live-dpapi-secret-4321'
const BACKEND_PORT = 18770
const BACKEND_URL = `http://127.0.0.1:${BACKEND_PORT}`

async function waitReady(): Promise<void> {
  for (let i = 0; i < 60; i++) {
    try {
      const r = await fetch(`${BACKEND_URL}/health/ready`)
      if (r.ok) return
    } catch {
      // retry until FastAPI listens
    }
    await new Promise(res => setTimeout(res, 500))
  }
  throw new Error('Connected ADIE-02 FastAPI backend did not become ready in time')
}

function startBackend(tmpDir: string): ChildProcess {
  return spawn('..\\DeepOSINT-be\\.venv\\Scripts\\python.exe', ['e2e/run_adie02_connected_backend.py'], {
    env: { ...process.env, DEEPOSINT_TEST_TMP: tmpDir },
    stdio: 'pipe',
  })
}

async function stopBackend(proc: ChildProcess | null): Promise<void> {
  if (!proc || proc.killed) return
  if (process.platform === 'win32' && proc.pid) {
    try {
      execFileSync('taskkill', ['/PID', String(proc.pid), '/T', '/F'], { stdio: 'ignore' })
    } catch {
      // already exited
    }
  } else {
    proc.kill('SIGTERM')
  }
  await new Promise(res => setTimeout(res, 800))
}

async function addSchemaField(page: Page, indexOneBased: number, fieldId: string, selector: string, required: boolean) {
  await page.getByRole('button', { name: 'Add extraction field' }).click()
  const idx = String(indexOneBased)
  await page.getByLabel(`Field identifier ${idx}`, { exact: true }).fill(fieldId)
  await page.getByLabel(`Extraction selector ${idx}`, { exact: true }).fill(selector)
  const fieldset = page.locator('fieldset.schema-field').nth(indexOneBased - 1)
  await fieldset.getByLabel('Value type').selectOption('str')
  if (required) {
    await fieldset.getByLabel('Required').check()
  } else {
    await fieldset.getByLabel('Required').uncheck()
  }
}

test('Section 4: Real FE -> FastAPI -> DPAPI restart -> Ollama discovery/probe/role -> live ModelGateway extraction & exports', async ({ page, request }) => {
  const tmpDir = mkdtempSync(path.join(os.tmpdir(), 'adie02-connected-'))
  let backend = startBackend(tmpDir)
  try {
    await waitReady()

    // 1-2. Authenticate & navigate to Model Settings
    await page.goto('/login')
    await page.getByLabel('Operator password').fill(OPERATOR_PASS)
    await page.getByRole('button', { name: 'Sign in', exact: true }).click()
    await expect(page.getByRole('button', { name: 'Engine: Ready' })).toBeVisible()

    await page.getByRole('link', { name: 'Settings' }).click()
    await page.getByRole('link', { name: 'Models' }).click()
    await page.waitForURL(/\/settings\/models/)

    // 10. Unavailable owner-reported roles remain explicitly unavailable
    const roleTable = page.locator('table').first()
    const lightRow = roleTable.locator('tr', { hasText: 'lightweight_classification' })
    await expect(lightRow).toContainText('unavailable')
    await expect(lightRow).toContainText('Qwen 3B')

    // 10. Invalid endpoint SSRF / non-loopback HTTP rejection
    await page.getByRole('textbox', { name: 'Endpoint ID' }).fill('bad_ssrf_ep')
    await page.getByLabel('Display name').fill('Bad SSRF')
    await page.getByLabel('Environment').selectOption('company_production')
    await page.getByLabel('API Base URL').fill('http://169.254.169.254/latest')
    await page.getByRole('button', { name: 'Save endpoint' }).click()
    await expect(page.getByRole('alert')).toBeVisible()

    // 3-4. Save DPAPI secret & valid local OpenAI-compat endpoint pointing at real Ollama 11434/v1
    await page.getByLabel('Or custom endpoint slot').fill('model_endpoint_live_oai_compat_api_key')
    await page.getByLabel('New secret value').fill(SECRET_VALUE)
    await page.getByRole('button', { name: 'Encrypt & save secret' }).click()
    await expect(page.getByRole('status')).toContainText('dpapi', { ignoreCase: true })

    await page.getByRole('textbox', { name: 'Endpoint ID' }).fill('live_oai_compat')
    await page.getByLabel('Display name').fill('Live Ollama OpenAI Compat')
    await page.getByLabel('Environment').selectOption('local_dev')
    await page.getByLabel('Protocol').selectOption('openai_compatible')
    await page.getByLabel('API Base URL').fill('http://127.0.0.1:11434/v1')
    await page.getByLabel('DPAPI Credential Slot (optional)').fill('model_endpoint_live_oai_compat_api_key')
    await page.getByLabel('Approve model data transfer scope').check()
    await page.getByRole('button', { name: 'Save endpoint' }).click()
    await expect(page.getByRole('status')).toContainText('Saved model endpoint live_oai_compat')

    // 5. Real Ollama model discovery on local_ollama & live_oai_compat
    await page.locator('tr', { hasText: 'local_ollama' }).first().getByRole('button', { name: 'Test Connection' }).click()
    await expect(page.getByRole('status')).toContainText('discovered 4 model(s)')
    await expect(page.getByRole('list').getByText('qwen3.8:27b')).toBeVisible()
    await expect(page.getByRole('list').getByText('qwen3:4b')).toBeVisible()

    // 6-8. Save versioned profile connected_qwen3_4b -> real capability probe -> role assignment
    await page.getByLabel('Profile ID').fill('connected_qwen3_4b')
    await page.getByRole('combobox', { name: 'Endpoint ID' }).selectOption('local_ollama')
    await page.getByLabel('Exact Model ID').fill('qwen3:4b')
    await page.getByLabel('Role').selectOption('structured_extraction')
    await page.getByLabel('Output limit').fill('512')
    await page.getByRole('button', { name: 'Save model profile' }).click()
    await expect(page.getByRole('status')).toContainText('Saved versioned profile connected_qwen3_4b')

    const profRow = page.locator('tr', { hasText: 'connected_qwen3_4b' })
    await profRow.getByRole('button', { name: 'Probe Capabilities' }).click()
    await expect(page.getByRole('status')).toContainText('availability=available', { timeout: 60_000 })
    await expect(profRow).toContainText('text_generation:verified')
    await expect(profRow).toContainText('structured_json:verified')

    await profRow.getByRole('button', { name: 'Set Role Active' }).click()
    await expect(page.getByRole('status')).toContainText('Assigned structured_extraction -> connected_qwen3_4b')
    await expect(roleTable.locator('tr', { hasText: 'structured_extraction' })).toContainText('verified')

    // 11. Secret never exposed
    await expect(page.locator('body')).not.toContainText(SECRET_VALUE)

    // 9. Restart FastAPI process on SAME disposable DB & vault -> verify persistence
    await stopBackend(backend)
    backend = startBackend(tmpDir)
    await waitReady()

    await page.goto('/login')
    await page.getByLabel('Operator password').fill(OPERATOR_PASS)
    await page.getByRole('button', { name: 'Sign in', exact: true }).click()
    await expect(page.getByRole('button', { name: 'Engine: Ready' })).toBeVisible()
    await page.getByRole('link', { name: 'Settings' }).click()
    await page.getByRole('link', { name: 'Models' }).click()
    await page.waitForURL(/\/settings\/models/)

    await expect(page.locator('tr', { hasText: 'live_oai_compat' }).first()).toBeVisible()
    await expect(page.locator('tr', { hasText: 'connected_qwen3_4b' }).last()).toContainText('available')
    await expect(roleTable.locator('tr', { hasText: 'structured_extraction' })).toContainText('verified')
    await expect(roleTable.locator('tr', { hasText: 'structured_extraction' })).toContainText('connected_qwen3_4b')
    await expect(page.locator('body')).not.toContainText(SECRET_VALUE)

    // Verify API response also redacts secret
    const loginRes = await request.post(`${BACKEND_URL}/api/v1/auth/login`, { data: { password: OPERATOR_PASS } })
    const { access_token: token } = await loginRes.json()
    const authHeaders = { Authorization: `Bearer ${token}` }
    const overviewRes = await request.get(`${BACKEND_URL}/api/v1/models/overview`, { headers: authHeaders })
    const overviewText = await overviewRes.text()
    expect(overviewRes.status()).toBe(200)
    expect(overviewText).not.toContain(SECRET_VALUE)
    expect(overviewText).toContain('live_oai_compat')

    // 12. Real extraction workflow consuming saved connected_qwen3_4b over ModelGateway -> JSON/CSV/XLSX
    await page.evaluate(() => {
      window.history.pushState({}, '', '/plans')
      window.dispatchEvent(new PopStateEvent('popstate'))
    })
    await page.waitForURL(/\/plans/)
    await page.getByLabel('Natural-language extraction requirements').fill('Extract organization founding year and products from Helios page prose.')
    await page.getByLabel('Dataset identifier').fill('ds_adie02_live')
    await page.getByLabel('Seed URLs').fill('https://example.com/company-prose.html')
    await page.getByLabel('Extraction schema identifier').fill('helios_prose_v1')

    await addSchemaField(page, 1, 'page.title', 'title', true)
    await addSchemaField(page, 2, 'organization.founded', 'founded date', false)
    await addSchemaField(page, 3, 'organization.products', 'offered products', false)

    await page.getByRole('button', { name: 'Approve with gateway' }).click()
    await expect(page.getByRole('button', { name: /Create & start workspace job/ })).toBeEnabled()
    await page.getByRole('button', { name: /Create & start workspace job/ }).click()
    await page.waitForURL(/\/chats\/app_/)

    await expect(page.getByTestId('job-extraction-status')).toContainText('Extraction complete', { timeout: 60_000 })
    await page.getByRole('link', { name: 'Browse records & evidence' }).click()
    await page.waitForURL(/\/datasets\/ds_adie02_live/)

    const foundedRow = page.locator('[data-field-id="organization.founded"]')
    await expect(foundedRow).toHaveAttribute('data-field-status', 'verified')
    await expect(foundedRow).toContainText('2019-05-14')

    // Confirm real inference accounting in /api/v1/models/overview for ds_adie02_live
    const afterOverview = await (await request.get(`${BACKEND_URL}/api/v1/models/overview`, { headers: authHeaders })).json()
    const dsUsage = (afterOverview.data.recent_usage as Array<Record<string, unknown>>).filter(u => u.dataset_scope === 'ds_adie02_live')
    expect(dsUsage.length).toBeGreaterThanOrEqual(1)
    expect(dsUsage[0].profile_id).toBe('connected_qwen3_4b')
    expect(dsUsage[0].usage_source).toBe('provider_reported')

    // Verify JSON, CSV, and XLSX exports from UI
    await page.getByRole('link', { name: /Export JSON \/ CSV \/ XLSX/ }).click()
    await page.waitForURL(/\/exports/)

    const [dlJson] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: /Canonical JSON/ }).click()])
    const parsedJson = JSON.parse(readFileSync((await dlJson.path())!, 'utf8'))
    expect(parsedJson.canonical_records.length).toBeGreaterThanOrEqual(1)
    const jFields = Object.fromEntries(parsedJson.canonical_records[0].fields.map((f: { field_id: string }) => [f.field_id, f]))
    expect(String(jFields['organization.founded'].value)).toContain('2019-05-14')

    const [dlCsv] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: /Formula-safe CSV/ }).click()])
    const csvText = readFileSync((await dlCsv.path())!, 'utf8')
    expect(csvText).toContain('2019-05-14')

    const [dlXlsx] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: /Multi-sheet Excel XLSX/ }).click()])
    const xlsxBytes = readFileSync((await dlXlsx.path())!)
    expect(xlsxBytes.subarray(0, 2).toString('utf8')).toBe('PK')

    // 13. Probe visual_understanding profile in UI and verify vision gateway linkage consumes saved profile cleanly
    await page.getByRole('link', { name: 'Settings' }).click()
    await page.getByRole('link', { name: 'Models' }).click()
    await page.waitForURL(/\/settings\/models/)
    const vRow = page.locator('tr', { hasText: 'local_qwen2_5vl_7b' }).last()
    await vRow.getByRole('button', { name: 'Probe Capabilities' }).click()
    await expect(page.getByRole('status')).toContainText('availability=available', { timeout: 60_000 })
    await expect(vRow).toContainText('image_input:verified')
    await vRow.getByRole('button', { name: 'Set Role Active' }).click()
    await expect(roleTable.locator('tr', { hasText: 'visual_understanding' })).toContainText('verified')

    // Verify visual inference path consumes the saved UI profile via ModelGateway -> real qwen2.5vl:7b (provisional unverified)
    const visJson = execFileSync(
      '..\\DeepOSINT-be\\.venv\\Scripts\\python.exe',
      [
        '-c',
        [
          'import asyncio, io, json, sys',
          'from pathlib import Path',
          'from PIL import Image, ImageDraw, ImageFont',
          'sys.path.insert(0, "..\\\\DeepOSINT-be")',
          'from engine.core.config import load_config',
          'from engine.core.contracts import AccessPolicy',
          'from engine.models.gateway import ModelGateway',
          'from engine.models.registry import ModelGatewayRegistry',
          'from engine.multimodal.vision import propose',
          'from engine.storage.artifacts import ArtifactStore',
          'from engine.storage.frontier import Frontier',
          'tmp = Path(sys.argv[1])',
          'cfg = load_config(environ={"DEEPOSINT_DATA_DIRECTORY": str(tmp / "data"), "DEEPOSINT_LOG_DIRECTORY": str(tmp / "logs"), "DEEPOSINT_MIN_AVAILABLE_RAM_BYTES": str(256 * 1024 * 1024)})',
          'frontier = Frontier(cfg.data_directory / "engine.sqlite3")',
          'reg = ModelGatewayRegistry(frontier, cfg)',
          'gw = ModelGateway(reg, cfg)',
          'store = ArtifactStore(cfg.data_directory / "artifacts", cfg.max_artifact_bytes)',
          'im = Image.new("RGB", (340, 90), "white")',
          'ImageDraw.Draw(im).text((12, 20), "Model: BX-900", fill="black")',
          'buf = io.BytesIO(); im.save(buf, "PNG"); dig = store.put(buf.getvalue())',
          'res = asyncio.run(propose(store, AccessPolicy(authorized_origins=("https://example.com/",)), "https://example.com/bx900.png", dig, gateway=gw))',
          'print(json.dumps({"status": res["status"], "model": res["model"], "proposal": res["proposal"]}))',
        ].join('; '),
        tmpDir,
      ],
      { encoding: 'utf8' },
    )
    const visParsed = JSON.parse(visJson)
    expect(visParsed.status).toBe('unverified')
    expect(visParsed.model).toBe('qwen2.5vl:7b')
    expect(String(visParsed.proposal?.transcription || '').toUpperCase()).toContain('BX-900')
  } finally {
    await stopBackend(backend)
    try {
      rmSync(tmpDir, { recursive: true, force: true })
    } catch {
      // best effort cleanup
    }
  }
})

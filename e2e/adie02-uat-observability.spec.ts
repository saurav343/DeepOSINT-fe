import { execFileSync, spawn, type ChildProcess } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { expect, test } from '@playwright/test'

const OPERATOR_PASS = 'adie02-maint-e2e-operator'
const BACKEND_PORT = 18772
const BACKEND_URL = `http://127.0.0.1:${BACKEND_PORT}`

async function waitReady(): Promise<void> {
  for (let i = 0; i < 60; i++) {
    try {
      const r = await fetch(`${BACKEND_URL}/health/ready`)
      if (r.ok) return
    } catch {
      // wait for FastAPI listener
    }
    await new Promise(res => setTimeout(res, 500))
  }
  throw new Error('Maintenance E2E FastAPI backend did not become ready in time')
}

function startBackend(tmpDir: string): ChildProcess {
  return spawn('..\\DeepOSINT-be\\.venv\\Scripts\\python.exe', ['e2e/run_adie02_maint_backend.py'], {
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
      // ignore if exited
    }
  } else {
    proc.kill('SIGTERM')
  }
  await new Promise(res => setTimeout(res, 600))
}

test('M08/M09/M10 Browser E2E: robots 403 observability in Workspace, Runs, Activity, Results, sub-second duration, browser capability, tracking normalization', async ({ page, request }) => {
  const tmpDir = mkdtempSync(path.join(os.tmpdir(), 'adie02-maint-e2e-'))
  const backend = startBackend(tmpDir)
  try {
    await waitReady()

    // 1. Authenticate in real UI
    await page.goto('/login')
    await page.getByLabel('Operator password').fill(OPERATOR_PASS)
    await page.getByRole('button', { name: 'Sign in', exact: true }).click()
    await expect(page.getByRole('button', { name: 'Engine: Ready' })).toBeVisible()

    // Direct API token for checking capabilities & seeding via workspace API if needed
    const loginRes = await request.post(`${BACKEND_URL}/api/v1/auth/login`, {
      data: { password: OPERATOR_PASS },
    })
    expect(loginRes.ok()).toBeTruthy()
    const token = (await loginRes.json()).access_token as string
    const authHeaders = { Authorization: `Bearer ${token}` }

    // Verify browser capability is enabled & available cleanly
    const caps = await (await request.get(`${BACKEND_URL}/api/v1/capabilities`, { headers: authHeaders })).json()
    expect(caps.features.browser.configured).toBe(true)
    expect(caps.features.browser.health).toBe('available')

    // 2. Submit Prompt+URL workspace job via /plans with utm_source tracking param + meaningful ?page=2
    await page.evaluate(() => {
      window.history.pushState({}, '', '/plans')
      window.dispatchEvent(new PopStateEvent('popstate'))
    })
    await page.waitForURL(/\/plans/)
    await page.getByLabel('Natural-language extraction requirements').fill('Extract organization details.')
    await page.getByLabel('Dataset identifier').fill('ds_maint_e2e')
    await page.getByLabel('Seed URLs').fill('https://blocked-waf.example/about/?utm_source=chatgpt.com&page=2')
    await page.getByRole('button', { name: 'Add extraction field' }).click()
    await page.getByLabel('Field identifier 1', { exact: true }).fill('page.title')
    await page.getByLabel('Extraction selector 1', { exact: true }).fill('title')

    await page.getByRole('button', { name: 'Approve with gateway' }).click()
    await expect(page.getByRole('button', { name: /Create & start workspace job/ })).toBeEnabled()
    await page.getByRole('button', { name: /Create & start workspace job/ }).click()
    await page.waitForURL(/\/chats\/app_/)

    // 3. Verify Workspace job renders failure diagnostics, blocked stage, ms duration, 0/1 success, and zero raw body leakage
    const panel = page.getByTestId('acquisition-failure-panel')
    await expect(panel).toBeVisible({ timeout: 20_000 })
    await expect(page.getByTestId('workspace-job-stage')).toHaveText('Acquisition blocked')
    await expect(page.getByTestId('workspace-job-stage')).not.toHaveText('acquired')
    await expect(page.getByTestId('workspace-job-successful')).toContainText('0 / 1')
    await expect(page.getByTestId('workspace-job-elapsed')).toContainText('ms')
    await expect(page.getByTestId('workspace-job-blocked')).toHaveText('1')
    await expect(panel).toContainText('robots_authorization_unavailable')
    await expect(panel).toContainText('robots_check')
    await expect(panel).toContainText('403')
    await expect(panel).toContainText('No (blocked before target fetch)')
    await expect(panel).toContainText('https://blocked-waf.example/about/?page=2')
    await expect(panel).not.toContainText('utm_source')
    await expect(page.locator('body')).not.toContainText('SECRET_RAW_BODY_DO_NOT_LEAK')

    // Grab crawl_job_id from API for direct navigation checks
    const appJobId = page.url().split('/chats/')[1]
    const wsData = (await (await request.get(`${BACKEND_URL}/api/v1/workspace/jobs/${appJobId}`, { headers: authHeaders })).json()).data
    const crawlJobId = wsData.crawl_job_id as string
    expect(crawlJobId).toBeTruthy()

    // 4. Verify Runs & Activity index renders sub-second duration & failure code badge
    await page.getByRole('link', { name: 'Runs' }).click()
    await page.waitForURL(/\/runs$/)
    await expect(page.locator('body')).toContainText('Acquisition blocked')
    await expect(page.locator('body')).toContainText('ms')
    await expect(page.locator('body')).toContainText('Robots authorization unavailable')

    // 5. Verify Crawl Run detail page & Task Activity list
    await page.locator(`a[href="/runs/${crawlJobId}"]`).click()
    await page.waitForURL(new RegExp(`/runs/${crawlJobId}`))
    await expect(page.getByRole('status').first()).toContainText('ms elapsed')
    await expect(page.getByTestId('run-failure-summary')).toContainText('Robots authorization unavailable')
    await expect(page.getByTestId('run-failure-summary')).toContainText('HTTP 403')
    await expect(page.getByTestId('run-failure-summary')).toContainText('Target fetched: No')
    await expect(page.locator('#activity-title').locator('..')).toContainText('HTTP 403')
    await expect(page.locator('#activity-title').locator('..')).toContainText('https://blocked-waf.example/about/?page=2')
    await expect(page.locator('body')).not.toContainText('SECRET_RAW_BODY_DO_NOT_LEAK')

    // 6. Verify Results page & ResultDetail modal
    await page.getByRole('link', { name: 'Open results' }).click()
    await page.waitForURL(new RegExp(`/datasets/${crawlJobId}`))
    const row = page.locator('tbody tr').first()
    await expect(row).toContainText('failed')
    await expect(row).toContainText('403')
    await expect(row).toContainText('Robots authorization unavailable')
    await row.getByRole('button', { name: 'View result' }).click()
    const dialog = page.getByRole('dialog', { name: 'Crawl result' })
    await expect(dialog).toBeVisible()
    await expect(dialog).toContainText('robots_authorization_unavailable')
    await expect(dialog).toContainText('robots_check')
    await expect(dialog).toContainText('No')
    await expect(dialog).not.toContainText('SECRET_RAW_BODY_DO_NOT_LEAK')
  } finally {
    await stopBackend(backend)
    rmSync(tmpDir, { recursive: true, force: true })
  }
})

import { expect, test } from '@playwright/test'

const OPERATOR_PASS = 'adie02-e2e-operator-pass'
const MOCK_SECRET = 'adie02-e2e-vault-secret-9876'

test('D02-06: Authenticated AI Models & Providers settings UI — DPAPI secret, endpoint test, capability probe & secret redaction', async ({ page }) => {
  await page.goto('/login')
  await page.getByLabel('Operator password').fill(OPERATOR_PASS)
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Engine: Ready' })).toBeVisible()

  await page.getByRole('link', { name: 'Settings' }).click()
  await page.getByRole('link', { name: 'Models' }).click()
  await page.waitForURL(/\/settings\/models/)

  await expect(page.getByRole('heading', { name: 'AI Models & Self-Hosted Gateway' })).toBeVisible()
  await expect(page.getByRole('cell', { name: 'structured_extraction' })).toBeVisible()

  // Store endpoint credential in DPAPI vault via custom slot (never reflected as plaintext)
  await page.getByLabel('Or custom endpoint slot').fill('model_endpoint_local_custom_oai_api_key')
  await page.getByLabel('New secret value').fill(MOCK_SECRET)
  await page.getByRole('button', { name: 'Encrypt & save secret' }).click()
  await expect(page.getByRole('status')).toContainText('Encrypted cleanly in DPAPI vault'.toLowerCase(), { ignoreCase: true })

  // Configure local OpenAI-compatible endpoint pointing at disposable mock port 18769
  await page.getByLabel('API Base URL').fill('http://127.0.0.1:18769/v1')
  await page.getByLabel('DPAPI Credential Slot (optional)').fill('model_endpoint_local_custom_oai_api_key')
  await page.getByLabel('Approve model data transfer scope').check()
  await page.getByRole('button', { name: 'Save endpoint' }).click()
  await expect(page.getByRole('status')).toContainText('Saved model endpoint local_custom_oai')

  // Test connection -> discovers qwen3-e2e-compat
  const epRow = page.locator('tr', { hasText: 'local_custom_oai' })
  await epRow.getByRole('button', { name: 'Test Connection' }).click()
  await expect(page.getByRole('status')).toContainText('discovered 1 model(s)')
  await expect(page.getByText('qwen3-e2e-compat')).toBeVisible()

  // Save versioned model profile pointing to local_custom_oai & probe live capabilities
  await page.getByLabel('Profile ID').fill('e2e_oai_compat_prof')
  await page.getByRole('combobox', { name: 'Endpoint ID' }).selectOption('local_custom_oai')
  await page.getByLabel('Exact Model ID').fill('qwen3-e2e-compat')
  await page.getByRole('button', { name: 'Save model profile' }).click()
  await expect(page.getByRole('status')).toContainText('Saved versioned profile e2e_oai_compat_prof v1')

  const profRow = page.locator('tr', { hasText: 'e2e_oai_compat_prof' })
  await expect(profRow).toContainText('unverified')
  await profRow.getByRole('button', { name: 'Probe Capabilities' }).click()
  await expect(page.getByRole('status')).toContainText('availability=available')
  await expect(profRow).toContainText('text_generation:verified')
  await expect(profRow).toContainText('native_tools:verified')
  await expect(profRow).toContainText('streaming:verified')
  await expect(profRow).toContainText('image_input:unsupported')

  // Verify raw secret never renders anywhere in DOM
  await expect(page.locator('body')).not.toContainText(MOCK_SECRET)
})

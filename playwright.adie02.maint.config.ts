import { defineConfig, devices } from '@playwright/test'

export default defineConfig({
  testDir: 'e2e',
  testMatch: ['**/adie02-uat-observability.spec.ts'],
  workers: 1,
  timeout: 120_000,
  use: { ...devices['Desktop Chrome'], baseURL: 'http://127.0.0.1:3112', trace: 'retain-on-failure' },
  webServer: [
    {
      command: 'npm run preview -- --host 127.0.0.1 --port 3112 --strictPort --bypass-lock',
      url: 'http://127.0.0.1:3112',
      env: { API_INTERNAL_URL: 'http://127.0.0.1:18772' },
    },
  ],
})

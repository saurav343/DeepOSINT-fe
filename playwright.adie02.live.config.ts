import { defineConfig, devices } from '@playwright/test'

export default defineConfig({
  testDir: 'e2e',
  testMatch: ['**/adie02-connected-live.spec.ts'],
  workers: 1,
  timeout: 240_000,
  use: { ...devices['Desktop Chrome'], baseURL: 'http://127.0.0.1:3105', trace: 'retain-on-failure' },
  webServer: [
    {
      command: 'npm run preview -- --host 127.0.0.1 --port 3105 --strictPort',
      url: 'http://127.0.0.1:3105',
      env: { API_INTERNAL_URL: 'http://127.0.0.1:18770' },
    },
  ],
})

import { defineConfig, devices } from '@playwright/test'

export default defineConfig({
  testDir: 'e2e',
  testMatch: ['**/freeze.spec.ts', '**/workspace.spec.ts'],
  workers: 1,
  timeout: 65_000,
  use: { ...devices['Desktop Chrome'], baseURL: 'http://127.0.0.1:3106', trace: 'retain-on-failure' },
  webServer: [
    {
      command: 'npx vite --config vite.isolated.e2e.mjs --host 127.0.0.1 --port 3106 --strictPort',
      url: 'http://127.0.0.1:3106',
      env: { API_INTERNAL_URL: 'http://127.0.0.1:18766' },
    },
  ],
})

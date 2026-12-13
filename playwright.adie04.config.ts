import { defineConfig, devices } from '@playwright/test'

export default defineConfig({
  testDir: 'e2e',
  testMatch: 'adie04.spec.ts',
  workers: 1,
  timeout: 80_000,
  use: { ...devices['Desktop Chrome'], baseURL: 'http://127.0.0.1:3124' },
  webServer: {
    command: 'npm.cmd run preview -- --host 127.0.0.1 --port 3124 --strictPort',
    url: 'http://127.0.0.1:3124',
    env: { API_INTERNAL_URL: 'http://127.0.0.1:18784' },
    reuseExistingServer: false,
  },
})

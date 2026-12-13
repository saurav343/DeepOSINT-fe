import { defineConfig, devices } from '@playwright/test'

export default defineConfig({
  testDir: 'e2e',
  testMatch: 'adie03.spec.ts',
  workers: 1,
  timeout: 100_000,
  use: { ...devices['Desktop Chrome'], baseURL: 'http://127.0.0.1:3123' },
  webServer: {
    command: 'npm.cmd run preview -- --host 127.0.0.1 --port 3123 --strictPort',
    url: 'http://127.0.0.1:3123',
    env: { API_INTERNAL_URL: 'http://127.0.0.1:18783' },
  },
})

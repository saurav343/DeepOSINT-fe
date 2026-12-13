import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig(({ mode }) => {
  const upstream = loadEnv(mode, process.cwd(), 'API_INTERNAL_URL').API_INTERNAL_URL
  const proxy = upstream ? { '/api/v1/': { target: upstream } } : undefined
  return {
    cacheDir: 'node_modules/.vite-isolated-e2e',
    plugins: [react()],
    server: { port: 3106, proxy },
  }
})

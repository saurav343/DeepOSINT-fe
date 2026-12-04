import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig(({ mode }) => {
  const upstream = loadEnv(mode, process.cwd(), 'API_INTERNAL_URL').API_INTERNAL_URL
  if (upstream) {
    const target = new URL(upstream)
    if (!['http:', 'https:'].includes(target.protocol) || target.pathname !== '/' || target.search || target.hash || target.username || target.password) {
      throw new Error('API_INTERNAL_URL must be an HTTP(S) origin.')
    }
  }
  const proxy = upstream ? { '/api/v1/': { target: upstream } } : undefined
  return { plugins: [react()], server: { port: 3000, proxy }, preview: { port: 3000, proxy } }
})

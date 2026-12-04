import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'

const path = 'contracts/openapi.v1.json'
const snapshot = readFileSync(path)
const digest = createHash('sha256').update(snapshot).digest('hex')
for (const file of ['integration-manifest.json', 'contract-version.json']) {
  const metadata = JSON.parse(readFileSync('contracts/' + file, 'utf8'))
  if (metadata.openapi_sha256 !== digest) throw new Error(file + ' does not match the OpenAPI snapshot.')
}
const localSchema = spawnSync(process.execPath, ['node_modules/openapi-typescript/bin/cli.js', path, '--check', '-o', 'src/services/schema.d.ts'], { stdio: 'inherit' })
if (localSchema.status !== 0) process.exit(localSchema.status ?? 1)
const inputs = spawnSync(process.execPath, ['scripts/generate-inputs.mjs', '--check'], { stdio: 'inherit' })
if (inputs.status !== 0) process.exit(inputs.status ?? 1)
const address = process.env.DATAMINE_CONTRACT_URL
if (address) {
  const response = await fetch(address, { signal: AbortSignal.timeout(10_000) })
  if (!response.ok) throw new Error('Live schema returned HTTP ' + response.status)
  const canonical = value => Array.isArray(value) ? value.map(canonical)
    : value && typeof value === 'object' ? Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])])) : value
  if (JSON.stringify(canonical(await response.json())) !== JSON.stringify(canonical(JSON.parse(snapshot)))) {
    throw new Error('Live OpenAPI differs from the committed snapshot.')
  }
  console.log('Live OpenAPI matches the versioned snapshot.')
}

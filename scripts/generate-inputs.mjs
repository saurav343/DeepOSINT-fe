import { readFileSync, writeFileSync } from 'node:fs'

const contract = JSON.parse(readFileSync('contracts/openapi.v1.json', 'utf8'))
const properties = contract.components.schemas.JobInput.properties
const inputs = Object.fromEntries(Object.entries(properties)
  .filter(([key, value]) => key.startsWith('max_') && value.type === 'integer')
  .map(([key, { minimum, maximum, default: initial }]) => [key, { minimum, maximum, default: initial }]))
const result = '// Generated from the versioned OpenAPI JobInput.\nexport const jobInputs = ' + JSON.stringify(inputs, null, 2) + ' as const\n'
const path = 'src/services/jobInputs.ts'
if (process.argv.includes('--check')) {
  if (readFileSync(path, 'utf8') !== result) throw new Error('Generated job inputs are out of date.')
} else {
  writeFileSync(path, result)
}

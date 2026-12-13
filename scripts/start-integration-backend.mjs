import { spawn } from 'node:child_process'
import { mkdtempSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'

const repository = resolve(process.env.DATAMINE_BACKEND_DIR || '../DeepOSINT-be')
const password = 'disposable-test-operator-credential'
const venv = process.platform === 'win32' ? '.venv/Scripts/python.exe' : '.venv/bin/python'
const directory = mkdtempSync(join(tmpdir(), 'datamine-browser-api-'))
const code = [
  'import os',
  'from api.config import password_hash',
  'from api.__main__ import main',
  'os.environ["DATAMINE_API_PASSWORD_HASH"] = password_hash(os.environ.pop("DATAMINE_TEST_PASSWORD"))',
  'main()',
].join('\n')
const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !/^(DEEPOSINT_|DATAMINE_API_)/i.test(name)))
const child = spawn(join(repository, venv), ['-c', code], { cwd: repository, stdio: 'inherit', env: {
  ...env, DATAMINE_TEST_PASSWORD: password, DATAMINE_API_PORT: '18765', DATAMINE_API_DATA_DIRECTORY: directory,
  DEEPOSINT_SCOPE__AUTHORIZED_ORIGINS: '["https://example.com"]',
  DEEPOSINT_BROWSER_ENABLED: process.env.DATAMINE_E2E_BROWSER === '1' ? 'true' : 'false',
} })
child.on('error', error => { console.error(error.message); process.exitCode = 1 })
child.on('exit', code => { process.exitCode = code ?? 1 })
for (const name of ['SIGINT', 'SIGTERM']) process.on(name, () => { child.kill(); })

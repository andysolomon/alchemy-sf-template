import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { describe, it } from 'node:test'
import { loadLocalEnv, parseEnv, stageFromArgv } from './env.ts'

describe('parseEnv', () => {
  it('reads comments, exports, and quotes', () => {
    const parsed = parseEnv(
      ['# comment', '', 'export APP_NAME=alchemy-sf-template', 'EXAMPLE_TOKEN="keep me"', "QUOTED='x'"].join('\n'),
      '.env',
    )
    assert.equal(parsed.get('APP_NAME'), 'alchemy-sf-template')
    assert.equal(parsed.get('EXAMPLE_TOKEN'), 'keep me')
    assert.equal(parsed.get('QUOTED'), 'x')
  })

  it('rejects a bad line without echoing the value', () => {
    assert.throws(
      () => parseEnv('EXAMPLE_TOKEN super-secret', '.env'),
      (error: unknown) => {
        assert.ok(error instanceof Error)
        assert.match(error.message, /Invalid \.env line 1/)
        assert.equal(error.message.includes('super-secret'), false)
        return true
      },
    )
  })
})

describe('loadLocalEnv', () => {
  it('does not override variables already in the environment', () => {
    const dir = mkdtempSync(resolve(tmpdir(), 'alchemy-sf-env-'))
    writeFileSync(resolve(dir, '.env'), 'FROM_FILE=file\nFROM_SHELL=file\n')
    const previousFile = process.env.FROM_FILE
    const previousShell = process.env.FROM_SHELL
    delete process.env.FROM_FILE
    process.env.FROM_SHELL = 'shell'
    try {
      loadLocalEnv(dir)
      assert.equal(process.env.FROM_FILE, 'file')
      assert.equal(process.env.FROM_SHELL, 'shell')
    } finally {
      restore('FROM_FILE', previousFile)
      restore('FROM_SHELL', previousShell)
      rmSync(dir, { recursive: true, force: true })
    }
  })
})

describe('stageFromArgv', () => {
  it('reads --stage and otherwise defaults to dev', () => {
    assert.equal(stageFromArgv(['node', 'alchemy', '--stage', 'sandbox']), 'sandbox')
    assert.equal(stageFromArgv(['node', 'alchemy']), 'dev')
  })
})

function restore(key: string, value: string | undefined): void {
  if (value === undefined) delete process.env[key]
  else process.env[key] = value
}

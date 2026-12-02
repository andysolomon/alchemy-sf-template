import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { chmodSync, mkdtempSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, resolve } from 'node:path'
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'
import { parseArgs, rewriteFiles, templateFiles } from '../scripts/init-app.ts'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')

describe('package scripts', () => {
  it('plans without deploying, and deploy and destroy pass --yes', () => {
    const pkg = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8')) as {
      scripts: Record<string, string>
    }
    const plan = pkg.scripts.plan ?? ''
    const deploy = pkg.scripts.deploy ?? ''
    const destroy = pkg.scripts.destroy ?? ''
    assert.match(plan, /alchemy plan\b/)
    assert.doesNotMatch(plan, /alchemy deploy/)
    assert.doesNotMatch(plan, /--yes/)
    assert.match(deploy, /alchemy deploy\b/)
    assert.match(deploy, /--yes/)
    assert.match(destroy, /scripts\/destroy\.ts/)
    assert.match(destroy, /alchemy destroy\b/)
    assert.match(destroy, /--yes/)
  })
})

describe('init:app', () => {
  it('rewrites names without touching alchemy-salesforce or devDependencies', () => {
    const files = Object.fromEntries(templateFiles.map((path) => [path, readFileSync(resolve(root, path), 'utf8')]))
    const stamped = rewriteFiles(files, { name: 'acme', stage: 'sandbox' })
    assert.equal(stamped.next.name, 'acme')
    assert.equal(stamped.next.stackName, 'Acme')
    assert.equal(stamped.next.stage, 'sandbox')
    assert.equal(stamped.next.hub, 'acme-hub')
    assert.equal(stamped.next.spoke, 'acme-spoke')
    assert.equal(stamped.next.devHub, 'acme-devhub')
    assert.equal(stamped.next.scratch, 'acme-scratch')

    const config = stamped.files['infra/app.config.ts'] ?? ''
    assert.match(config, /name: 'acme'/)
    assert.match(config, /stackName: 'Acme'/)
    assert.match(config, /stage: 'sandbox'/)
    assert.match(config, /hub: 'acme-hub'/)
    assert.doesNotMatch(config, /placeholder-hub/)

    const pkg = stamped.files['package.json'] ?? ''
    assert.match(pkg, /"name": "acme"/)
    assert.match(pkg, /"devDependencies"/)
    assert.match(pkg, /--stage sandbox/)
    assert.doesNotMatch(pkg, /--stage dev(?![A-Za-z0-9-])/)
    assert.match(pkg, /alchemy-salesforce/)
    assert.match(pkg, /cfc1d3e7af376524c9fd2777759b60bdb1e19471/)

    const readme = stamped.files['README.md'] ?? ''
    assert.match(readme, /acme-hub/)
    assert.doesNotMatch(readme, /placeholder-hub/)
    assert.match(readme, /alchemy-salesforce/)

    const workflow = stamped.files['.github/workflows/salesforce-plan.yml'] ?? ''
    assert.match(workflow, /"acme-hub"/)
    assert.match(workflow, /"acme-spoke"/)
    assert.doesNotMatch(workflow, /placeholder-hub/)
    assert.match(workflow, /npm run plan/)
    assert.doesNotMatch(workflow, /npm run deploy/)
    assert.doesNotMatch(workflow, /alchemy deploy/)
  })

  it('dry-run prints the new aliases and does not write', () => {
    const before = readFileSync(resolve(root, 'infra/app.config.ts'), 'utf8')
    const result = spawnSync(
      process.execPath,
      ['scripts/init-app.ts', '--name', 'acme', '--stage', 'sandbox', '--dry-run'],
      { cwd: root, encoding: 'utf8' },
    )
    assert.equal(result.status, 0, result.stderr)
    assert.match(result.stdout, /acme-hub/)
    assert.match(result.stdout, /Dry run/)
    assert.equal(readFileSync(resolve(root, 'infra/app.config.ts'), 'utf8'), before)
  })

  it('rejects a missing name', () => {
    assert.throws(() => parseArgs([]), /missing --name/)
  })
})

describe('destroy gate', () => {
  it('refuses unless ALCHEMY_DESTROY=yes', () => {
    const refused = spawnSync(process.execPath, ['scripts/destroy.ts'], {
      cwd: root,
      encoding: 'utf8',
      env: { ...process.env, ALCHEMY_DESTROY: '' },
    })
    assert.equal(refused.status, 1)
    assert.match(refused.stderr, /Refusing to destroy/)

    const allowed = spawnSync(process.execPath, ['scripts/destroy.ts'], {
      cwd: root,
      encoding: 'utf8',
      env: { ...process.env, ALCHEMY_DESTROY: 'yes' },
    })
    assert.equal(allowed.status, 0)
  })
})

describe('with-infisical', () => {
  it('keeps secret values off argv', () => {
    const dir = mkdtempSync(resolve(tmpdir(), 'alchemy-sf-infisical-'))
    const bin = resolve(dir, 'bin')
    mkdirSync(bin)
    const argvFile = resolve(dir, 'argv.txt')
    const secret = 'spoke-secret-value-not-a-real-credential'
    const projectId = '00000000-0000-0000-0000-000000000000'
    writeFileSync(
      resolve(bin, 'infisical'),
      `#!/bin/sh\nprintf '%s\\n' "$@" > '${argvFile}'\ntest "$SF_SPOKE_CLIENT_SECRET" = '${secret}'\n`,
    )
    chmodSync(resolve(bin, 'infisical'), 0o755)
    try {
      const result = spawnSync(resolve(root, 'scripts/with-infisical.sh'), ['node', '-e', 'process.exit(0)'], {
        cwd: root,
        encoding: 'utf8',
        env: {
          ...process.env,
          PATH: `${bin}:${process.env.PATH ?? ''}`,
          INFISICAL_PROJECT_ID: projectId,
          INFISICAL_ENV: 'dev',
          SF_SPOKE_CLIENT_SECRET: secret,
        },
      })
      assert.equal(result.status, 0, result.stderr)
      const argv = readFileSync(argvFile, 'utf8')
      assert.match(argv, /--projectId/)
      assert.match(argv, new RegExp(projectId))
      assert.equal(argv.includes(secret), false)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('runs the command itself when no Infisical project is set', () => {
    const result = spawnSync(
      resolve(root, 'scripts/with-infisical.sh'),
      ['node', '-e', 'process.exit(process.env.SF_SPOKE_CLIENT_SECRET === "present" ? 0 : 2)'],
      {
        cwd: root,
        encoding: 'utf8',
        env: { ...process.env, INFISICAL_PROJECT_ID: '', SF_SPOKE_CLIENT_SECRET: 'present' },
      },
    )
    assert.equal(result.status, 0, result.stderr)
  })
})

describe('placeholders', () => {
  it('keeps state local and does not commit org material', () => {
    const state = readFileSync(resolve(root, 'infra/state.ts'), 'utf8')
    assert.match(state, /export const stateMode: StateMode = 'local'/)

    const program = readFileSync(resolve(root, 'infra/alchemy.run.ts'), 'utf8')
    assert.match(program, /ExternalCredentialSecret/)
    assert.match(program, /consumerKeySha256/)
    assert.match(program, /ScratchOrg/)

    const orgId = new RegExp('00D' + '[a-zA-Z0-9]{12}')
    const banned = ['Arc' + 'Mesh', 'arc' + 'mesh', '.my.' + 'salesforce.com', 'BEGIN ' + 'PRIVATE KEY', '3MV' + 'G']
    for (const file of walk(root)) {
      if (file.endsWith('.png') || file.endsWith('.zip')) continue
      const text = readFileSync(file, 'utf8')
      if (text.includes('\0')) continue
      assert.equal(orgId.test(text), false, file)
      for (const needle of banned) {
        assert.equal(text.includes(needle), false, `${file} contains ${needle}`)
      }
    }
  })
})

function walk(dir: string): string[] {
  const out: string[] = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === '.git' || entry.name === 'dist' || entry.name === '.alchemy') {
      continue
    }
    const path = resolve(dir, entry.name)
    if (entry.isDirectory()) out.push(...walk(path))
    else out.push(path)
  }
  return out
}

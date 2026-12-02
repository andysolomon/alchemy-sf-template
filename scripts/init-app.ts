import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')

export const templateFiles = [
  'package.json',
  'infra/app.config.ts',
  'sfdx-project.json',
  'README.md',
  '.env.example',
  '.github/workflows/salesforce-plan.yml',
] as const

export interface InitOptions {
  readonly name: string
  readonly stage?: string
  readonly hub?: string
  readonly spoke?: string
  readonly devHub?: string
  readonly scratch?: string
  readonly assignee?: string
  readonly runAs?: string
  readonly email?: string
  readonly dryRun?: boolean
}

export interface StampedNames {
  readonly name: string
  readonly stackName: string
  readonly stage: string
  readonly hub: string
  readonly spoke: string
  readonly devHub: string
  readonly scratch: string
  readonly assigneeUsername: string
  readonly runAsUsername: string
  readonly contactEmail: string
}

const label = /^[a-z0-9](?:[-a-z0-9]*[a-z0-9])?$/
const email = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export function parseArgs(argv: readonly string[]): InitOptions & { readonly dryRun: boolean } {
  const map: Record<string, string> = {}
  for (let index = 0; index < argv.length; index++) {
    const token = argv[index] ?? ''
    if (!token.startsWith('--')) fail(`unexpected argument ${token}`)
    const key = token.slice(2)
    const value = argv[index + 1]
    if (value === undefined || value.startsWith('--')) {
      map[key] = 'true'
      continue
    }
    map[key] = value
    index += 1
  }
  const name = map.name
  if (name === undefined) fail('missing --name')
  return {
    name,
    stage: map.stage,
    hub: map.hub,
    spoke: map.spoke,
    devHub: map['dev-hub'],
    scratch: map.scratch,
    assignee: map.assignee,
    runAs: map['run-as'],
    email: map.email,
    dryRun: map['dry-run'] === 'true',
  }
}

export function rewriteFiles(
  files: Readonly<Record<string, string>>,
  options: InitOptions,
): { readonly files: Record<string, string>; readonly next: StampedNames } {
  const config = files['infra/app.config.ts']
  if (config === undefined) fail('missing infra/app.config.ts')
  const current = readCurrent(config)
  const next = stamp(current, options)
  const pairs: ReadonlyArray<readonly [ReplaceKind, string, string]> = [
    ['quoted', current.stackName, next.stackName],
    ['name', current.name, next.name],
    ['quoted', current.devHub, next.devHub],
    ['quoted', current.scratch, next.scratch],
    ['quoted', current.spoke, next.spoke],
    ['quoted', current.hub, next.hub],
    ['stage', current.stage, next.stage],
    ['quoted', current.assigneeUsername, next.assigneeUsername],
    ['quoted', current.runAsUsername, next.runAsUsername],
    ['quoted', current.contactEmail, next.contactEmail],
  ]
  const rewritten: Record<string, string> = {}
  for (const [path, text] of Object.entries(files)) {
    rewritten[path] = swap(text, pairs)
  }
  return { files: rewritten, next }
}

export function pascal(value: string): string {
  const parts = value.split(/[^a-z0-9]+/).filter((part) => part.length > 0)
  const words = parts.map((part) => part.charAt(0).toUpperCase() + part.slice(1))
  return words.join('') || 'App'
}

type ReplaceKind = 'quoted' | 'name' | 'stage'

function stamp(current: StampedNames, options: InitOptions): StampedNames {
  assertLabel(options.name, 'name', 40)
  const next: StampedNames = {
    name: options.name,
    stackName: pascal(options.name),
    stage: options.stage ?? current.stage,
    hub: options.hub ?? `${options.name}-hub`,
    spoke: options.spoke ?? `${options.name}-spoke`,
    devHub: options.devHub ?? `${options.name}-devhub`,
    scratch: options.scratch ?? `${options.name}-scratch`,
    assigneeUsername: options.assignee ?? current.assigneeUsername,
    runAsUsername: options.runAs ?? current.runAsUsername,
    contactEmail: options.email ?? current.contactEmail,
  }
  assertLabel(next.stage, 'stage', 50)
  assertLabel(next.hub, 'hub', 50)
  assertLabel(next.spoke, 'spoke', 50)
  assertLabel(next.devHub, 'dev-hub', 50)
  assertLabel(next.scratch, 'scratch', 50)
  const aliases = [next.hub, next.spoke, next.devHub, next.scratch]
  if (new Set(aliases).size !== aliases.length) {
    fail('hub, spoke, dev hub, and scratch aliases must differ')
  }
  assertEmail(next.assigneeUsername, 'assignee')
  assertEmail(next.runAsUsername, 'run-as')
  assertEmail(next.contactEmail, 'email')
  return next
}

function readCurrent(config: string): StampedNames {
  return {
    name: field(config, 'name'),
    stackName: field(config, 'stackName'),
    stage: field(config, 'stage'),
    hub: field(config, 'hub'),
    spoke: field(config, 'spoke'),
    devHub: field(config, 'devHub'),
    scratch: field(config, 'scratch'),
    assigneeUsername: field(config, 'assigneeUsername'),
    runAsUsername: field(config, 'runAsUsername'),
    contactEmail: field(config, 'contactEmail'),
  }
}

function swap(text: string, pairs: ReadonlyArray<readonly [ReplaceKind, string, string]>): string {
  let next = text
  const sentinels: Array<readonly [string, string]> = []
  pairs.forEach(([kind, from, to], index) => {
    if (from === to) return
    const sentinel = `\u0000${index}\u0000`
    next = replaceKind(next, kind, from, sentinel)
    sentinels.push([sentinel, to])
  })
  for (const [sentinel, to] of sentinels) {
    next = next.replaceAll(sentinel, to)
  }
  return next
}

function replaceKind(text: string, kind: ReplaceKind, from: string, to: string): string {
  // Stage names are short (`dev`). Replacing every "dev" would rewrite
  // "devDependencies". Only the config field, the CLI flag, and a backtick
  // code span are renamed.
  if (kind === 'stage') {
    const flag = new RegExp(`--stage ${escapeRegExp(from)}(?![A-Za-z0-9-])`, 'g')
    return text
      .replaceAll(`stage: '${from}'`, `stage: '${to}'`)
      .replace(flag, `--stage ${to}`)
      .replaceAll(`\`${from}\``, `\`${to}\``)
  }
  let next = text
    .replaceAll(`'${from}'`, `'${to}'`)
    .replaceAll(`"${from}"`, `"${to}"`)
    .replaceAll(`\`${from}\``, `\`${to}\``)
  if (kind === 'name') {
    next = next.replaceAll(`@${from}/`, `@${to}/`)
  }
  return next
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function field(text: string, name: string): string {
  const found = new RegExp(`(?:^|[^A-Za-z])${name}: '([^']*)'`).exec(text)
  const value = found?.[1]
  if (value === undefined) fail(`could not find ${name} in infra/app.config.ts`)
  return value
}

function assertLabel(value: string, labelName: string, max: number): void {
  if (!label.test(value) || value.length > max) {
    fail(`${labelName} must be a lowercase DNS label of at most ${max} characters`)
  }
}

function assertEmail(value: string, labelName: string): void {
  if (!email.test(value)) fail(`${labelName} must be an email address`)
}

function fail(message: string): never {
  throw new Error(`init-app: ${message}`)
}

function main(argv: readonly string[]): void {
  try {
    const options = parseArgs(argv)
    const files: Record<string, string> = {}
    for (const relative of templateFiles) {
      files[relative] = readFileSync(resolve(root, relative), 'utf8')
    }
    const stamped = rewriteFiles(files, options)
    if (!options.dryRun) {
      for (const [relative, text] of Object.entries(stamped.files)) {
        if (text === files[relative]) continue
        writeFileSync(resolve(root, relative), text)
      }
    }
    const next = stamped.next
    console.log(next.name)
    console.log(`  stack   ${next.stackName}`)
    console.log(`  stage   ${next.stage}`)
    console.log(`  hub     ${next.hub}`)
    console.log(`  spoke   ${next.spoke}`)
    console.log(`  dev hub ${next.devHub}`)
    console.log(`  scratch ${next.scratch}`)
    console.log(options.dryRun ? 'Dry run. No files were written.' : 'Run npm install so the lockfile matches the package name.')
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    console.error(message)
    process.exit(1)
  }
}

const entry = process.argv[1]
if (entry !== undefined && resolve(entry) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2))
}

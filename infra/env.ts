import { existsSync, readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')

/**
 * Load a dotenv file into `process.env` without printing values.
 *
 * Keys already set in the environment win, so Infisical (or any other
 * injector) is not overwritten by a laptop `.env`. This does not pass
 * values on argv and it does not write them to Alchemy state.
 */
export function loadLocalEnv(cwd = repoRoot): void {
  const shellKeys = new Set(Object.keys(process.env))
  applyFile(resolve(cwd, '.env'), shellKeys)
}

export function parseEnv(text: string, file: string): ReadonlyMap<string, string> {
  const entries = new Map<string, string>()
  const lines = text.split(/\r?\n/)
  for (let index = 0; index < lines.length; index++) {
    const raw = lines[index] ?? ''
    const line = raw.trim()
    if (line === '' || line.startsWith('#')) continue
    const body = line.startsWith('export ') ? line.slice('export '.length).trim() : line
    const eq = body.indexOf('=')
    if (eq <= 0) throw new Error(`Invalid .env line ${index + 1} in ${file}`)
    const key = body.slice(0, eq).trim()
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) {
      throw new Error(`Invalid .env line ${index + 1} in ${file}`)
    }
    let value = body.slice(eq + 1)
    const quoted =
      (value.startsWith('"') && value.endsWith('"') && value.length >= 2) ||
      (value.startsWith("'") && value.endsWith("'") && value.length >= 2)
    if (quoted) value = value.slice(1, -1)
    entries.set(key, value)
  }
  return entries
}

export function stageFromArgv(argv: readonly string[] = process.argv): string {
  const index = argv.indexOf('--stage')
  const next = index === -1 ? undefined : argv[index + 1]
  if (next !== undefined && !next.startsWith('-')) return next
  return 'dev'
}

function applyFile(file: string, shellKeys: ReadonlySet<string>): void {
  if (!existsSync(file)) return
  for (const [key, value] of parseEnv(readFileSync(file, 'utf8'), file)) {
    if (shellKeys.has(key)) continue
    process.env[key] = value
  }
}

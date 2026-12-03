/**
 * Structural checks that are cheaper to run than the test suite and catch packaging mistakes:
 * a stale artifact, a vendored icon that changed bytes, an icon nothing references, a theme Orca
 * would refuse.
 *
 * Usage: node scripts/check.ts
 */

import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { countMappings, HOST_LIMITS } from '../src/core/types.ts'
import type { IconTheme } from '../src/core/types.ts'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const problems: string[] = []
const fail = (message: string): void => {
  problems.push(message)
}

/** 1. The committed artifact matches a fresh build. */
try {
  execFileSync(process.execPath, [join(ROOT, 'scripts/build.ts'), '--check'], { stdio: 'pipe' })
} catch (error) {
  const output = error instanceof Error && 'stderr' in error ? String(error.stderr) : ''
  // The build explains itself over several lines; keep them under this problem, not beside it.
  const detail = output
    .trim()
    .replace(/^\[build] /, '')
    .replaceAll('\n', '\n    ')
  fail(detail || 'icons/theme.json is out of date')
}

/** 2. Vendored icons are exactly the bytes we recorded, and nothing else is lying around. */
interface VendorSources {
  icons: { path: string; source: string; bytes: number; sha256: string; degraded?: boolean }[]
}
const sources = JSON.parse(
  readFileSync(join(ROOT, 'icons/vendor-sources.json'), 'utf8'),
) as VendorSources
const recorded = new Map(sources.icons.map((icon) => [icon.path, icon]))
const onDisk = readdirSync(join(ROOT, 'i')).map((name) => `i/${name}`)

for (const path of onDisk) {
  const entry = recorded.get(path)
  if (entry === undefined) {
    fail(`${path} is not recorded in icons/vendor-sources.json`)
    continue
  }
  const bytes = readFileSync(join(ROOT, path))
  const sha256 = createHash('sha256').update(bytes).digest('hex')
  if (sha256 !== entry.sha256) {
    fail(`${path} changed since it was imported (sha256 mismatch)`)
  }
  if (bytes.byteLength !== entry.bytes) {
    fail(`${path} is ${bytes.byteLength} bytes, recorded as ${entry.bytes}`)
  }
}
for (const path of recorded.keys()) {
  if (!onDisk.includes(path)) {
    fail(`${path} is recorded but missing on disk`)
  }
}

/** 3. Every vendored icon is referenced, and every reference resolves. */
const THEMES = ['icons/theme.json', 'icons/theme-light.json']
const referenced = new Set<string>()
for (const themePath of THEMES) {
  const theme = JSON.parse(readFileSync(join(ROOT, themePath), 'utf8')) as IconTheme
  const refs = [
    ...Object.values(theme.icons),
    ...Object.values(theme.fileNames),
    ...Object.values(theme.fileExtensions),
    ...Object.values(theme.folderNames),
    ...Object.values(theme.folderNamesExpanded),
  ]
  for (const path of refs) {
    referenced.add(path)
    if (!existsSync(join(ROOT, path))) {
      fail(`${themePath} references ${path}, which does not exist`)
    }
  }

  const mappings = countMappings(theme)
  if (mappings > HOST_LIMITS.maxMappings) {
    fail(`${themePath} has ${mappings} mappings, over the ${HOST_LIMITS.maxMappings}-mapping limit`)
  }
  const themeBytes = statSync(join(ROOT, themePath)).size
  if (themeBytes > HOST_LIMITS.maxThemeJsonBytes) {
    fail(
      `${themePath} is ${themeBytes} bytes, over the ${HOST_LIMITS.maxThemeJsonBytes}-byte limit`,
    )
  }
}
for (const path of onDisk) {
  if (!referenced.has(path)) {
    fail(`${path} is shipped but no theme references it`)
  }
}

/** 4. Size limits, counted the way the host counts them. */
let svgBytes = 0
for (const path of onDisk) {
  const size = statSync(join(ROOT, path)).size
  svgBytes += size
  if (size > HOST_LIMITS.maxSvgBytes) {
    fail(`${path} is ${size} bytes, over the ${HOST_LIMITS.maxSvgBytes}-byte limit`)
  }
}
if (svgBytes > HOST_LIMITS.maxTotalSvgBytes) {
  fail(`icons total ${svgBytes} bytes, over the ${HOST_LIMITS.maxTotalSvgBytes}-byte limit`)
}

const theme = JSON.parse(readFileSync(join(ROOT, 'icons/theme.json'), 'utf8')) as IconTheme
const mappings = countMappings(theme)
const themeBytes = statSync(join(ROOT, 'icons/theme.json')).size

/** 5. Let Orca's own validator have the last word when the CLI is available. */
function validateWithOrca(): void {
  const cli = process.env.ORCA_CLI_COMMAND ?? 'orca'
  try {
    const result = execFileSync(cli, ['plugin', 'validate', '.', '--json'], {
      cwd: ROOT,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    const parsed = JSON.parse(result) as { ok?: boolean; error?: { message?: string } }
    if (parsed.ok !== true) {
      fail(`orca plugin validate: ${parsed.error?.message ?? 'unknown error'}`)
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    if (/ENOENT/.test(message)) {
      console.log('[check] orca CLI not found; skipping plugin validate')
      return
    }
    fail(`orca plugin validate failed: ${message}`)
  }
}
validateWithOrca()

if (problems.length > 0) {
  console.error(`[check] ${problems.length} problem(s):`)
  for (const problem of problems) {
    console.error(`  - ${problem}`)
  }
  process.exit(1)
}
console.log(
  `[check] ok — ${THEMES.length} themes, ${mappings} mappings, ${themeBytes} bytes of JSON, ${onDisk.length} icons, ${(svgBytes / 1024).toFixed(0)} KiB`,
)

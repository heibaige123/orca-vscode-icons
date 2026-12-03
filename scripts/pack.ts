/**
 * Copy the runtime files of the plugin into a clean directory.
 *
 * Why: this repository is both the plugin and its build tooling, so a checkout contains
 * `node_modules/`, and Orca refuses a folder install with more than 2,000 entries. A Git install is
 * unaffected (nothing uncommitted is cloned); this command produces the same clean tree locally.
 *
 * Usage: node scripts/pack.ts [outDir]   (default: a fresh directory under the system temp dir)
 */

import { cpSync, mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')

const FILES = [
  'orca-plugin.json',
  'README.md',
  'LICENSE',
  'THIRD-PARTY-NOTICES.md',
  'ICON-LICENSES.md',
  'icon-theme.json',
  'icons/theme.json',
  'icons/theme-light.json',
  'icons/vendor-sources.json',
  'docs/ASSET-SOURCES.md',
  'images/cover.png',
  'LICENSES/CC-BY-SA-4.0.txt',
]

const DIRECTORIES = ['i']

function count(directory: string): number {
  return readdirSync(directory).reduce((total, name) => {
    const path = join(directory, name)
    return total + (statSync(path).isDirectory() ? count(path) : 1)
  }, 0)
}

const target = resolve(process.argv[2] ?? join(tmpdir(), `orca-vscode-icons-${Date.now()}`))
rmSync(target, { recursive: true, force: true })
mkdirSync(target, { recursive: true })

for (const file of FILES) {
  const destination = join(target, file)
  mkdirSync(dirname(destination), { recursive: true })
  cpSync(join(ROOT, file), destination)
}
for (const directory of DIRECTORIES) {
  cpSync(join(ROOT, directory), join(target, directory), { recursive: true })
}

const files = count(target)
if (files > 2000) {
  console.error(`[pack] ${files} files, over Orca's 2,000-entry limit`)
  process.exit(1)
}
writeFileSync(join(target, '.packed'), `${files}\n`)
console.log(`[pack] ${files} files → ${target}`)
console.log(`[pack] install it with: orca plugin install ${target}`)

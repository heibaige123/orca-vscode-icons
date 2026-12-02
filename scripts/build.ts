/**
 * Build `icons/theme.json` from the generated tables plus `icon-theme.json`.
 *
 * Usage: node scripts/build.ts [--check]
 *   --check  fail when the committed artifact differs from a fresh build (CI, `pnpm verify`)
 */

import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { parseConfig, ConfigError } from '../src/config/schema.ts'
import { buildTheme, serializeTheme, ThemeBuildError } from '../src/core/build.ts'
import {
  FILE_EXTENSIONS,
  FILE_NAMES,
  FOLDER_NAMES,
  FOLDER_NAMES_EXPANDED,
} from '../src/mappings/generated.ts'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const THEME_PATH = join(ROOT, 'icons/theme.json')
const CONFIG_PATH = join(ROOT, 'icon-theme.json')
const ICONS_DIR = join(ROOT, 'i')
const CUSTOM_DIR = join(ROOT, 'icons/custom')

function inventory(): Set<string> {
  const paths = new Set<string>(readdirSync(ICONS_DIR).map((name) => `i/${name}`))
  try {
    for (const name of readdirSync(CUSTOM_DIR)) {
      paths.add(`icons/custom/${name}`)
    }
  } catch {
    // No custom directory: nothing to add.
  }
  return paths
}

function readConfig() {
  const raw = JSON.parse(readFileSync(CONFIG_PATH, 'utf8')) as unknown
  return parseConfig(raw)
}

function main(): void {
  const check = process.argv.includes('--check')
  let output: string
  let summary: string

  try {
    const config = readConfig()
    const outcome = buildTheme({
      source: {
        fileExtensions: FILE_EXTENSIONS,
        fileNames: FILE_NAMES,
        folderNames: FOLDER_NAMES,
        folderNamesExpanded: FOLDER_NAMES_EXPANDED,
      },
      config,
      inventory: inventory(),
    })
    output = serializeTheme(outcome.theme)
    summary = [
      `${outcome.mappings} mappings (cap 512)`,
      `${(outcome.bytes / 1024).toFixed(1)} KiB (cap 16)`,
      `${Object.keys(outcome.theme.fileExtensions).length} extensions`,
      `${Object.keys(outcome.theme.fileNames).length} file names`,
      `${Object.keys(outcome.theme.folderNames).length} folders`,
      `${Object.keys(outcome.theme.folderNamesExpanded).length} expanded`,
    ].join(', ')
    for (const warning of outcome.warnings) {
      console.warn(`[build] warning: ${warning}`)
    }
  } catch (error) {
    if (error instanceof ConfigError || error instanceof ThemeBuildError) {
      console.error(`[build] ${error.message}`)
      process.exit(1)
    }
    throw error
  }

  if (check) {
    const current = readFileSync(THEME_PATH, 'utf8')
    if (current !== output) {
      console.error('[build] icons/theme.json is out of date; run `pnpm build`')
      process.exit(1)
    }
    console.log(`[build] icons/theme.json is up to date — ${summary}`)
    return
  }

  writeFileSync(THEME_PATH, output)
  console.log(`[build] wrote icons/theme.json — ${summary}`)
}

main()

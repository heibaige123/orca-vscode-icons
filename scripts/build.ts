/**
 * Build `icons/theme.json` and `icons/theme-light.json` from the generated tables plus
 * `icon-theme.json`.
 *
 * Two artifacts, one set of mappings: Orca's format has no light section, so the plugin contributes
 * a dark theme and a light one and the user picks in Settings → Appearance → Icon theme.
 *
 * Usage: node scripts/build.ts [--check]
 *   --check  fail when a committed artifact differs from a fresh build (CI, `pnpm verify`)
 */

import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { parseConfig, ConfigError } from '../src/config/schema.ts'
import { buildTheme, lightTheme, serializeTheme, ThemeBuildError } from '../src/core/build.ts'
import {
  FILE_EXTENSIONS,
  FILE_NAMES,
  FOLDER_NAMES,
  FOLDER_NAMES_EXPANDED,
  LIGHT_VARIANTS,
} from '../src/mappings/generated.ts'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const THEME_PATH = join(ROOT, 'icons/theme.json')
const LIGHT_THEME_PATH = join(ROOT, 'icons/theme-light.json')
const CONFIG_PATH = join(ROOT, 'icon-theme.json')
const ICONS_DIR = join(ROOT, 'i')
const CUSTOM_DIR = join(ROOT, 'icons/custom')

/** The dark paths that have a light drawing, counted once for the build summary. */
const VARIANT_PATHS = new Set(Object.keys(LIGHT_VARIANTS))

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
  let dark: string
  let light: string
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
    const lightOutcome = lightTheme(outcome.theme, LIGHT_VARIANTS)
    dark = serializeTheme(outcome.theme)
    light = serializeTheme(lightOutcome)
    const lightBytes = Buffer.byteLength(light, 'utf8')
    if (lightBytes > 16 * 1024) {
      throw new ThemeBuildError([
        `the light theme JSON would be ${lightBytes} bytes, over Orca's 16 KiB cap`,
      ])
    }
    summary = [
      `${outcome.mappings} mappings (cap 512)`,
      `${(outcome.bytes / 1024).toFixed(1)} KiB dark / ${(lightBytes / 1024).toFixed(1)} KiB light (cap 16)`,
      `${Object.keys(outcome.theme.fileExtensions).length} extensions`,
      `${Object.keys(outcome.theme.fileNames).length} file names`,
      `${Object.keys(outcome.theme.folderNames).length} folders`,
      `${Object.keys(outcome.theme.folderNamesExpanded).length} expanded`,
      `${Object.values(outcome.theme.fileExtensions).filter((path) => VARIANT_PATHS.has(path)).length} icons with a light drawing`,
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
    const stale = [
      ['icons/theme.json', THEME_PATH, dark],
      ['icons/theme-light.json', LIGHT_THEME_PATH, light],
    ].filter(([, path, expected]) => readFileSync(path as string, 'utf8') !== expected)
    if (stale.length > 0) {
      console.error(
        `[build] ${stale.map(([name]) => name).join(' and ')} out of date; run \`pnpm build\``,
      )
      process.exit(1)
    }
    console.log(`[build] both artifacts are up to date — ${summary}`)
    return
  }

  writeFileSync(THEME_PATH, dark)
  writeFileSync(LIGHT_THEME_PATH, light)
  console.log(`[build] wrote icons/theme.json and icons/theme-light.json — ${summary}`)
}

main()

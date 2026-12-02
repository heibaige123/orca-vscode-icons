/**
 * Invariants of the generated tables.
 *
 * `scripts/import-upstream.ts` regenerates them, so these tests are the guard against a bad import:
 * a duplicate key, a path that does not exist, or a required type quietly disappearing.
 */

import { readdirSync } from 'node:fs'
import { join, resolve } from 'node:path'

import { describe, expect, it } from 'vitest'

import {
  FILE_EXTENSIONS,
  FILE_NAMES,
  FOLDER_NAMES,
  FOLDER_NAMES_EXPANDED,
  UPSTREAM_COMMIT,
  UPSTREAM_REPOSITORY,
} from '../src/mappings/generated.ts'
import { HOST_LIMITS, isValidNameKey } from '../src/core/types.ts'
import type { Mapping } from '../src/mappings/types.ts'

const ROOT = resolve(import.meta.dirname, '..')
const icons = new Set(readdirSync(join(ROOT, 'i')).map((name) => `i/${name}`))

const tables: [name: string, rows: readonly Mapping[]][] = [
  ['fileExtensions', FILE_EXTENSIONS],
  ['fileNames', FILE_NAMES],
  ['folderNames', FOLDER_NAMES],
  ['folderNamesExpanded', FOLDER_NAMES_EXPANDED],
]

describe('generated tables', () => {
  it('records where it came from', () => {
    expect(UPSTREAM_REPOSITORY).toBe('https://github.com/vscode-icons/vscode-icons')
    expect(UPSTREAM_COMMIT).toMatch(/^[0-9a-f]{40}$/)
  })

  it.each(tables)('%s has no duplicate keys', (_name, rows) => {
    const keys = rows.map(([key]) => key)
    expect(new Set(keys).size).toBe(keys.length)
  })

  it.each(tables)('%s points at icons that exist', (_name, rows) => {
    const missing = rows
      .filter(([, path]) => !icons.has(path))
      .map(([key, path]) => `${key} → ${path}`)
    expect(missing).toEqual([])
  })

  it('uses host-compatible keys', () => {
    const badExtensions = FILE_EXTENSIONS.map(([key]) => key).filter(
      (key) => !HOST_LIMITS.extensionKeyPattern.test(key),
    )
    expect(badExtensions).toEqual([])
    const badNames = [...FILE_NAMES, ...FOLDER_NAMES, ...FOLDER_NAMES_EXPANDED]
      .map(([key]) => key)
      .filter((key) => !isValidNameKey(key))
    expect(badNames).toEqual([])
  })

  it('keeps keys lowercased, as the host lowercases them on parse', () => {
    for (const [key] of [...FILE_NAMES, ...FOLDER_NAMES, ...FOLDER_NAMES_EXPANDED]) {
      expect(key, key).toBe(key.toLowerCase())
    }
  })

  it('keeps every expanded folder backed by a closed one', () => {
    const closed = new Set(FOLDER_NAMES.map(([key]) => key))
    const orphans = FOLDER_NAMES_EXPANDED.map(([key]) => key).filter((key) => !closed.has(key))
    expect(orphans).toEqual([])
  })

  it('stays inside the mapping budget', () => {
    const total = tables.reduce((sum, [, rows]) => sum + rows.length, 0) + 3
    expect(total).toBeLessThanOrEqual(HOST_LIMITS.maxMappings)
  })
})

describe('required coverage', () => {
  const extensions = [
    'js',
    'ts',
    'jsx',
    'tsx',
    'py',
    'rs',
    'go',
    'java',
    'kt',
    'swift',
    'c',
    'cpp',
    'cs',
    'php',
    'rb',
    'dart',
    'lua',
    'zig',
    'ex',
    'hs',
    'html',
    'css',
    'scss',
    'sass',
    'less',
    'vue',
    'svelte',
    'astro',
    'graphql',
    'wasm',
    'json',
    'jsonc',
    'yaml',
    'yml',
    'toml',
    'xml',
    'ini',
    'env',
    'csv',
    'md',
    'mdx',
    'rst',
    'txt',
  ]
  const names = [
    'dockerfile',
    'docker-compose.yml',
    'makefile',
    'justfile',
    'package.json',
    'tsconfig.json',
    'vite.config.ts',
    'webpack.config.js',
    'rollup.config.mjs',
    'eslint.config.js',
    '.eslintrc',
    '.prettierrc',
    'biome.json',
    'vitest.config.ts',
    'jest.config.js',
    'playwright.config.ts',
    '.gitignore',
    '.gitattributes',
    '.npmrc',
    '.nvmrc',
    '.editorconfig',
    'readme.md',
    'license',
    'codeowners',
  ]
  const folders = [
    '.git',
    '.github',
    '.vscode',
    'node_modules',
    'src',
    'public',
    'assets',
    'components',
    'hooks',
    'services',
    'utils',
    'tests',
    'docs',
    'scripts',
    'dist',
    'build',
    'coverage',
  ]

  it('covers the file types this plugin promises', () => {
    const keys = new Set(FILE_EXTENSIONS.map(([key]) => key))
    expect(extensions.filter((key) => !keys.has(key))).toEqual([])
  })

  it('covers the special file names this plugin promises', () => {
    const keys = new Set(FILE_NAMES.map(([key]) => key))
    expect(names.filter((key) => !keys.has(key))).toEqual([])
  })

  it('covers the folder names this plugin promises', () => {
    const keys = new Set(FOLDER_NAMES.map(([key]) => key))
    expect(folders.filter((key) => !keys.has(key))).toEqual([])
  })
})

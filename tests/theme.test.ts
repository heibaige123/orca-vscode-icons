/**
 * Tests against the artifacts that ship: `icons/theme.json`, `icons/theme-light.json` and the SVGs
 * in `i/`.
 *
 * The resolver tests prove the engine; these prove the product — that the files a user actually
 * sees resolve to the icon we meant, and that Orca will accept what we built.
 */

import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'

import { describe, expect, it } from 'vitest'

import { explainFileIcon, explainFolderIcon } from '../src/core/resolver.ts'
import { countMappings, HOST_LIMITS, isValidNameKey } from '../src/core/types.ts'
import type { IconTheme } from '../src/core/types.ts'
import { LIGHT_VARIANTS } from '../src/mappings/generated.ts'

const ROOT = resolve(import.meta.dirname, '..')
const raw = readFileSync(join(ROOT, 'icons/theme.json'), 'utf8')
const lightRaw = readFileSync(join(ROOT, 'icons/theme-light.json'), 'utf8')
const theme = JSON.parse(raw) as IconTheme & { schemaVersion: number }
const lightTheme = JSON.parse(lightRaw) as IconTheme & { schemaVersion: number }
const iconFiles = readdirSync(join(ROOT, 'i'))

const file = (path: string): string | null => explainFileIcon(theme, path).icon
const folder = (path: string, expanded = false): string | null =>
  explainFolderIcon(theme, path, expanded).icon

/** Every path an artifact points at. */
const pathsOf = (candidate: IconTheme): string[] => [
  ...Object.values(candidate.icons),
  ...Object.values(candidate.fileNames),
  ...Object.values(candidate.fileExtensions),
  ...Object.values(candidate.folderNames),
  ...Object.values(candidate.folderNamesExpanded),
]

describe('shipped theme', () => {
  it('declares the artifact version Orca expects', () => {
    expect(theme.schemaVersion).toBe(1)
    expect(lightTheme.schemaVersion).toBe(1)
  })

  it('stays inside the host limits', () => {
    for (const [name, candidate, source] of [
      ['theme.json', theme, raw],
      ['theme-light.json', lightTheme, lightRaw],
    ] as const) {
      expect(countMappings(candidate), name).toBeLessThanOrEqual(HOST_LIMITS.maxMappings)
      expect(Buffer.byteLength(source, 'utf8'), name).toBeLessThanOrEqual(
        HOST_LIMITS.maxThemeJsonBytes,
      )
    }
  })

  it('references only files that exist, and references all of them', () => {
    const referenced = new Set([...pathsOf(theme), ...pathsOf(lightTheme)])
    for (const path of referenced) {
      expect(path.startsWith('i/'), `${path} lives under i/`).toBe(true)
      expect(iconFiles).toContain(path.slice(2))
    }
    const unreferenced = iconFiles.filter((name) => !referenced.has(`i/${name}`))
    expect(unreferenced, 'every vendored icon is used').toEqual([])
  })

  it('ships SVGs the renderer can draw', () => {
    // Orca's own gate: optional XML declaration, then `<svg` (`isPlausiblePluginIconSvg`).
    const plausible = /^(?:<\?xml[^>]*\?>\s*)?(?:<!--[\s\S]*?-->\s*)*<svg[\s>/]/i
    let total = 0
    for (const name of iconFiles) {
      const path = join(ROOT, 'i', name)
      const svg = readFileSync(path, 'utf8')
      total += statSync(path).size
      expect(plausible.test(svg.trimStart()), name).toBe(true)
      expect(svg.trimEnd().endsWith('</svg>'), name).toBe(true)
      expect(statSync(path).size, name).toBeLessThanOrEqual(HOST_LIMITS.maxSvgBytes)
      // Elements Orca's sanitizer removes would leave the icon half-drawn.
      expect(/<(\/)?(text|tspan|image|foreignObject|use|symbol)\b/.test(svg), name).toBe(false)
    }
    expect(total).toBeLessThanOrEqual(HOST_LIMITS.maxTotalSvgBytes)
  })

  it('uses keys the host accepts', () => {
    for (const key of Object.keys(theme.fileExtensions)) {
      expect(HOST_LIMITS.extensionKeyPattern.test(key), key).toBe(true)
    }
    for (const key of [
      ...Object.keys(theme.fileNames),
      ...Object.keys(theme.folderNames),
      ...Object.keys(theme.folderNamesExpanded),
    ]) {
      expect(isValidNameKey(key), key).toBe(true)
    }
  })
})

describe('light theme', () => {
  it('maps exactly the keys the dark theme maps', () => {
    for (const map of [
      'fileNames',
      'fileExtensions',
      'folderNames',
      'folderNamesExpanded',
    ] as const) {
      expect(Object.keys(lightTheme[map]), map).toEqual(Object.keys(theme[map]))
    }
    expect(lightTheme.icons).toEqual(theme.icons)
  })

  it('only swaps in the drawings upstream ships for a light background', () => {
    const swapped = new Set<string>()
    for (const map of [
      'fileNames',
      'fileExtensions',
      'folderNames',
      'folderNamesExpanded',
    ] as const) {
      for (const [key, path] of Object.entries(theme[map])) {
        const expected = LIGHT_VARIANTS[path] ?? path
        expect(lightTheme[map][key], `${map}.${key}`).toBe(expected)
        if (expected !== path) {
          swapped.add(path)
        }
      }
    }
    // The whole point of the second theme: something in it is actually different.
    expect(swapped.size).toBeGreaterThan(0)
  })

  it('leaves icons alone when upstream has no light drawing', () => {
    // TypeScript is one colour on either background, so both themes draw the same file.
    expect(lightTheme.fileExtensions.ts).toBe(theme.fileExtensions.ts)
  })
})

describe('file coverage', () => {
  const expected: [path: string, icon: string][] = [
    // languages
    ['src/index.ts', 'i/typescript.svg'],
    ['src/index.tsx', 'i/react-ts.svg'],
    ['src/index.js', 'i/js.svg'],
    ['src/index.jsx', 'i/react.svg'],
    ['app/main.py', 'i/python.svg'],
    ['src/lib.rs', 'i/rust.svg'],
    ['cmd/server.go', 'i/go.svg'],
    ['src/Main.java', 'i/java.svg'],
    ['src/App.kt', 'i/kotlin.svg'],
    ['src/App.swift', 'i/swift.svg'],
    ['src/main.c', 'i/c.svg'],
    ['src/main.cpp', 'i/cpp.svg'],
    ['src/Program.cs', 'i/csharp.svg'],
    ['public/index.php', 'i/php.svg'],
    ['app/models/user.rb', 'i/ruby.svg'],
    ['lib/main.dart', 'i/dart.svg'],
    ['init.lua', 'i/lua.svg'],
    ['src/main.zig', 'i/zig.svg'],
    ['lib/app.ex', 'i/elixir.svg'],
    ['src/Main.hs', 'i/haskell.svg'],
    // web
    ['index.html', 'i/html.svg'],
    ['styles/app.css', 'i/css.svg'],
    ['styles/app.scss', 'i/scss.svg'],
    ['styles/app.sass', 'i/sass.svg'],
    ['styles/app.less', 'i/less.svg'],
    ['App.vue', 'i/vue.svg'],
    ['App.svelte', 'i/svelte.svg'],
    ['src/pages/index.astro', 'i/astro.svg'],
    ['schema.graphql', 'i/graphql.svg'],
    ['lib.wasm', 'i/wasm.svg'],
    // configuration
    ['data.json', 'i/json.svg'],
    ['config.yaml', 'i/yaml.svg'],
    ['config.yml', 'i/yaml.svg'],
    ['Cargo.toml', 'i/cargo.svg'],
    ['pom.xml', 'i/xml.svg'],
    ['setup.ini', 'i/ini.svg'],
    ['notes.csv', 'i/csv.svg'],
    ['README.md', 'i/markdown.svg'],
    ['docs/guide.mdx', 'i/mdx.svg'],
    ['report.pdf', 'i/pdf.svg'],
    ['archive.tar.gz', 'i/zip.svg'],
    ['photo.png', 'i/image.svg'],
    ['song.mp3', 'i/audio.svg'],
    ['clip.mp4', 'i/video.svg'],
    ['font.woff2', 'i/font.svg'],
    // special names
    ['Dockerfile', 'i/docker.svg'],
    ['docker-compose.yml', 'i/docker.svg'],
    ['Makefile', 'i/gnu.svg'],
    ['justfile', 'i/just.svg'],
    ['package.json', 'i/npm.svg'],
    ['pnpm-lock.yaml', 'i/pnpm.svg'],
    ['tsconfig.json', 'i/tsconfig.svg'],
    ['vite.config.ts', 'i/vite.svg'],
    ['vitest.config.ts', 'i/vitest.svg'],
    ['playwright.config.ts', 'i/playwright.svg'],
    ['.gitignore', 'i/git.svg'],
    ['.gitattributes', 'i/git.svg'],
    ['.npmrc', 'i/npm.svg'],
    ['.nvmrc', 'i/node.svg'],
    ['.editorconfig', 'i/editorconfig.svg'],
    ['.prettierrc', 'i/prettier.svg'],
    ['.eslintrc', 'i/eslint.svg'],
    ['LICENSE', 'i/license.svg'],
    ['CODEOWNERS', 'i/codeowners.svg'],
    // tests and declarations
    ['src/app.test.ts', 'i/test-ts.svg'],
    ['src/app.spec.tsx', 'i/test-ts.svg'],
    ['types/index.d.ts', 'i/typescript.svg'],
  ]

  it.each(expected)('%s → %s', (path, icon) => {
    expect(file(path)).toBe(icon)
  })

  it('falls back to the default file icon', () => {
    expect(file('mystery.qqq')).toBe('i/file.svg')
    expect(file('no-extension')).toBe('i/file.svg')
  })
})

describe('folder coverage', () => {
  const expected: [folder: string, icon: string][] = [
    ['.git', 'i/folder-git.svg'],
    ['.github', 'i/folder-github.svg'],
    ['.vscode', 'i/folder-vscode.svg'],
    ['node_modules', 'i/folder-node.svg'],
    ['src', 'i/folder-src.svg'],
    ['public', 'i/folder-public.svg'],
    ['assets', 'i/folder-asset.svg'],
    ['components', 'i/folder-component.svg'],
    ['hooks', 'i/folder-hook.svg'],
    ['services', 'i/folder-services.svg'],
    ['utils', 'i/folder-tools.svg'],
    ['tests', 'i/folder-test.svg'],
    ['docs', 'i/folder-docs.svg'],
    ['scripts', 'i/folder-script.svg'],
    ['dist', 'i/folder-dist.svg'],
    ['build', 'i/folder-dist.svg'],
    ['coverage', 'i/folder-coverage.svg'],
  ]

  it.each(expected)('%s → %s', (name, icon) => {
    expect(folder(name)).toBe(icon)
  })

  it('changes shape when a known folder is expanded', () => {
    const expanded = folder('src', true)
    expect(expanded).toBe('i/folder-src-open.svg')
    expect(expanded).not.toBe(folder('src'))
  })

  it('uses the open slot for folders without an expanded variant', () => {
    expect(folder('hooks', true)).toBe('i/folder-open.svg')
    expect(folder('mystery', true)).toBe('i/folder-open.svg')
    expect(folder('mystery')).toBe('i/folder.svg')
  })
})

import { describe, expect, it } from 'vitest'

import { CONFIG_MESSAGES, ConfigError, DEFAULT_CONFIG, parseConfig } from '../src/config/schema.ts'
import type { IconThemeConfig } from '../src/config/schema.ts'
import { buildTheme, lightTheme, serializeTheme, ThemeBuildError } from '../src/core/build.ts'
import { explainFileIcon, explainFolderIcon } from '../src/core/resolver.ts'
import { HOST_LIMITS } from '../src/core/types.ts'

const inventory = new Set([
  'i/file.svg',
  'i/folder.svg',
  'i/folder-open.svg',
  'i/typescript.svg',
  'i/python.svg',
  'i/folder-src.svg',
  'i/folder-src-open.svg',
  'i/folder-git.svg',
  'i/folder-services.svg',
  'icons/custom/mine.svg',
])

const source = {
  fileExtensions: [
    ['ts', 'i/typescript.svg'],
    ['py', 'i/python.svg'],
  ] as const,
  fileNames: [['readme.md', 'i/file.svg']] as const,
  folderNames: [['src', 'i/folder-src.svg']] as const,
  folderNamesExpanded: [['src', 'i/folder-src-open.svg']] as const,
}

const build = (overrides: Partial<Parameters<typeof buildTheme>[0]['config']> = {}) =>
  buildTheme({
    source,
    config: { ...DEFAULT_CONFIG, ...overrides },
    inventory,
  })

describe('parseConfig', () => {
  it('fills defaults for an empty object', () => {
    expect(parseConfig({})).toEqual(DEFAULT_CONFIG)
  })

  it('keeps values it understands', () => {
    const config = parseConfig({ showFolderIcons: false, fallbackFileIcon: null })
    expect(config.showFolderIcons).toBe(false)
    expect(config.fallbackFileIcon).toBeNull()
  })

  it('refuses unknown fields instead of ignoring a typo', () => {
    expect(() => parseConfig({ showFileIcon: false })).toThrow(ConfigError)
    expect(() => parseConfig({ showFileIcon: false })).toThrow('unknown field "showFileIcon"')
  })

  it('refuses a document that is not an object', () => {
    expect(() => parseConfig(['showFileIcons'])).toThrow(CONFIG_MESSAGES.notAnObject)
  })

  /**
   * One rejected value per field.
   *
   * The mapped type is the point: a field added to `IconThemeConfig` cannot be validated without a
   * case here saying which sentence the user reads, so the contract cannot drift field by field.
   */
  const rejected: { [K in keyof IconThemeConfig]: [value: unknown, line: string] } = {
    showFileIcons: ['yes', `"showFileIcons" ${CONFIG_MESSAGES.boolean}`],
    showFolderIcons: ['yes', `"showFolderIcons" ${CONFIG_MESSAGES.boolean}`],
    showExpandedFolderIcons: ['yes', `"showExpandedFolderIcons" ${CONFIG_MESSAGES.boolean}`],
    fallbackFileIcon: ['', `"fallbackFileIcon" ${CONFIG_MESSAGES.iconReferenceEmpty}`],
    fallbackFolderIcon: [3, `"fallbackFolderIcon" ${CONFIG_MESSAGES.iconReference}`],
    fallbackFolderOpenIcon: ['', `"fallbackFolderOpenIcon" ${CONFIG_MESSAGES.iconReferenceEmpty}`],
    customFileNames: [[], `"customFileNames" ${CONFIG_MESSAGES.iconMap}`],
    customFileExtensions: [[], `"customFileExtensions" ${CONFIG_MESSAGES.iconMap}`],
    customFolderNames: [[], `"customFolderNames" ${CONFIG_MESSAGES.iconMap}`],
    customFolderNamesExpanded: [[], `"customFolderNamesExpanded" ${CONFIG_MESSAGES.iconMap}`],
    disableFileExtensions: ['ts', `"disableFileExtensions" ${CONFIG_MESSAGES.keyList}`],
    disableFileNames: ['ts', `"disableFileNames" ${CONFIG_MESSAGES.keyList}`],
    disableFolderNames: ['ts', `"disableFolderNames" ${CONFIG_MESSAGES.keyList}`],
  }

  it('refuses the wrong value for every field, naming the field', () => {
    for (const [field, [value, line]] of Object.entries(rejected) as [
      string,
      [unknown, string],
    ][]) {
      expect(() => parseConfig({ [field]: value }), field).toThrow(line)
    }
  })

  it('names the entry inside a map, not just the map', () => {
    expect(() => parseConfig({ customFileNames: { '.x': 1 } })).toThrow(
      `"customFileNames..x" ${CONFIG_MESSAGES.iconReference}`,
    )
    expect(() => parseConfig({ disableFileNames: [1] })).toThrow(
      `"disableFileNames.0" ${CONFIG_MESSAGES.key}`,
    )
  })

  it('reports every problem in one message, in schema order', () => {
    expect(() =>
      parseConfig({ showFileIcons: 'yes', customFileNames: { '.x': 1 }, nope: true }),
    ).toThrow(
      [
        'icon-theme.json is invalid:',
        `  - "showFileIcons" ${CONFIG_MESSAGES.boolean}`,
        `  - "customFileNames..x" ${CONFIG_MESSAGES.iconReference}`,
        '  - unknown field "nope"',
      ].join('\n'),
    )
  })
})

describe('buildTheme', () => {
  it('resolves the tables it was given', () => {
    const { theme } = build()
    expect(explainFileIcon(theme, 'index.ts').icon).toBe('i/typescript.svg')
    expect(explainFolderIcon(theme, 'src', true).icon).toBe('i/folder-src-open.svg')
  })

  it('applies custom mappings over the defaults', () => {
    const { theme } = build({
      customFileExtensions: { ts: 'python' },
      customFileNames: { 'pyproject.toml': 'i/typescript.svg' },
      customFolderNames: { src: 'git' },
    })
    expect(explainFileIcon(theme, 'index.ts').icon).toBe('i/python.svg')
    expect(explainFileIcon(theme, 'pyproject.toml').icon).toBe('i/typescript.svg')
    // A bare folder name resolves to `i/folder-<name>.svg`.
    expect(explainFolderIcon(theme, 'src', false).icon).toBe('i/folder-git.svg')
  })

  it('resolves the example printed in the README', () => {
    const { theme } = build({
      customFolderNames: { handlers: 'services' },
      customFolderNamesExpanded: { handlers: 'services' },
    })
    expect(explainFolderIcon(theme, 'handlers', false).icon).toBe('i/folder-services.svg')
    // No `folder-services-open.svg` is shipped, so the expanded map falls back to the closed one.
    expect(explainFolderIcon(theme, 'handlers', true).icon).toBe('i/folder-services.svg')
  })

  it('warns when a custom mapping replaces a generated one', () => {
    const { warnings } = build({ customFileExtensions: { ts: 'python' } })
    expect(warnings).toHaveLength(1)
    expect(warnings[0]).toContain('custom mapping replaces')
  })

  it('lowercases custom keys, like the host does', () => {
    const { theme } = build({ customFileExtensions: { TSX: 'i/typescript.svg' } })
    expect(theme.fileExtensions.tsx).toBe('i/typescript.svg')
  })

  it('accepts a path inside the plugin as a custom icon', () => {
    const { theme } = build({ customFileExtensions: { mine: 'icons/custom/mine.svg' } })
    expect(theme.fileExtensions.mine).toBe('icons/custom/mine.svg')
  })

  it('drops keys the user disabled', () => {
    const { theme } = build({ disableFileExtensions: ['py'], disableFolderNames: ['src'] })
    expect(theme.fileExtensions.py).toBeUndefined()
    expect(theme.folderNames.src).toBeUndefined()
  })

  it('can hide file icons without hiding folder icons', () => {
    const { theme } = build({ showFileIcons: false })
    expect(theme.fileExtensions).toEqual({})
    expect(theme.fileNames).toEqual({})
    expect(theme.icons.file).toBeUndefined()
    expect(theme.icons.folder).toBe('i/folder.svg')
  })

  it('can hide folder icons without hiding file icons', () => {
    const { theme } = build({ showFolderIcons: false })
    expect(theme.folderNames).toEqual({})
    expect(theme.folderNamesExpanded).toEqual({})
    expect(theme.icons.folder).toBeUndefined()
    expect(theme.fileExtensions.ts).toBe('i/typescript.svg')
  })

  it('can keep folder icons but drop the expanded variant', () => {
    const { theme } = build({ showExpandedFolderIcons: false })
    expect(theme.folderNamesExpanded).toEqual({})
    expect(theme.icons['folder-open']).toBeUndefined()
    expect(theme.icons.folder).toBe('i/folder.svg')
  })

  it('hands unknown files back to Orca when the fallback is null', () => {
    const { theme } = build({ fallbackFileIcon: null })
    expect(theme.icons.file).toBeUndefined()
    expect(explainFileIcon(theme, 'mystery.qqq').icon).toBeNull()
  })

  it('fails on an icon that is not in the plugin', () => {
    expect(() => build({ customFileExtensions: { ts: 'nope' } })).toThrow(ThemeBuildError)
    expect(() => build({ customFileExtensions: { ts: 'nope' } })).toThrow(/not in the plugin/)
  })

  it('fails on a key the host would refuse', () => {
    expect(() => build({ customFileExtensions: { '.env': 'i/typescript.svg' } })).toThrow(
      /not a key Orca accepts/,
    )
  })

  it('fails when the mapping budget is exceeded', () => {
    const customFileExtensions = Object.fromEntries(
      Array.from({ length: HOST_LIMITS.maxMappings }, (_value, index) => [
        `x${index}`,
        'i/file.svg',
      ]),
    )
    expect(() => build({ customFileExtensions })).toThrow(/Orca allows 512 per icon theme/)
  })

  it('serializes a stable artifact', () => {
    const { theme } = build()
    const first = serializeTheme(theme)
    expect(first.endsWith('\n')).toBe(true)
    expect(JSON.parse(first).schemaVersion).toBe(1)
    expect(first).toBe(serializeTheme(build().theme))
    expect(Object.keys(JSON.parse(first).fileExtensions)).toEqual(['py', 'ts'])
  })
})

describe('lightTheme', () => {
  const variants = {
    'i/typescript.svg': 'i/typescript-light.svg',
    'i/folder-src.svg': 'i/folder-src-light.svg',
    'i/folder-src-open.svg': 'i/folder-src-open-light.svg',
  }

  it('swaps the paths it was given and leaves the rest alone', () => {
    const { theme } = build()
    const light = lightTheme(theme, variants)
    expect(light.fileExtensions.ts).toBe('i/typescript-light.svg')
    expect(light.fileExtensions.py).toBe('i/python.svg')
    expect(light.folderNames.src).toBe('i/folder-src-light.svg')
    expect(light.folderNamesExpanded.src).toBe('i/folder-src-open-light.svg')
    expect(light.icons).toEqual(theme.icons)
  })

  it('keeps every key, so the two themes only differ in artwork', () => {
    const { theme } = build()
    const light = lightTheme(theme, variants)
    for (const map of [
      'fileNames',
      'fileExtensions',
      'folderNames',
      'folderNamesExpanded',
    ] as const) {
      expect(Object.keys(light[map])).toEqual(Object.keys(theme[map]))
    }
  })

  it('is the dark theme when nothing has a light drawing', () => {
    const { theme } = build()
    expect(lightTheme(theme, {})).toEqual(theme)
  })
})

/**
 * Turn the rule tables plus the user's `icon-theme.json` into the artifact Orca loads.
 *
 * Pure: it takes the tables, the config and an inventory of the SVG paths that exist, and returns
 * the theme. No file system, so the limits can be tested directly.
 */

import { countMappings, HOST_LIMITS, isValidNameKey } from './types.ts'
import type { IconPath, IconSlot, IconTheme } from './types.ts'
import type { IconThemeConfig } from '../config/schema.ts'
import type { Mapping } from '../mappings/types.ts'

export interface ThemeSource {
  readonly fileExtensions: readonly Mapping[]
  readonly fileNames: readonly Mapping[]
  readonly folderNames: readonly Mapping[]
  readonly folderNamesExpanded: readonly Mapping[]
}

export interface BuildOptions {
  readonly source: ThemeSource
  readonly config: IconThemeConfig
  /** Every path that exists inside the plugin, such as `i/typescript.svg`. */
  readonly inventory: ReadonlySet<string>
}

export interface BuildOutcome {
  readonly theme: IconTheme
  /** Slots plus every name/extension entry, as the host counts them. */
  readonly mappings: number
  readonly bytes: number
  readonly warnings: readonly string[]
}

export class ThemeBuildError extends Error {
  override readonly name = 'ThemeBuildError'
  readonly issues: readonly string[]

  constructor(issues: readonly string[]) {
    super(`cannot build the icon theme:\n${issues.map((issue) => `  - ${issue}`).join('\n')}`)
    this.issues = issues
  }
}

/** `typescript` → `i/typescript.svg`; `i/mine.svg` is taken as a path inside the plugin. */
function iconPath(reference: string, inventory: ReadonlySet<string>): IconPath | null {
  if (reference.includes('/')) {
    const path = reference.replace(/^\.\//, '')
    return inventory.has(path) ? path : null
  }
  const path = `i/${reference}.svg`
  return inventory.has(path) ? path : null
}

/**
 * Folder icons live beside the file icons as `i/folder-<name>.svg`, so a bare name resolves there
 * first and to `i/<name>.svg` only as a fallback — a user who points a folder at `typescript` gets
 * the TypeScript icon rather than an error.
 */
function folderIconPath(
  reference: string,
  inventory: ReadonlySet<string>,
  open: boolean,
): IconPath | null {
  if (reference.includes('/')) {
    return iconPath(reference, inventory)
  }
  const candidates = open
    ? [`i/folder-${reference}-open.svg`, `i/folder-${reference}.svg`]
    : [`i/folder-${reference}.svg`]
  for (const candidate of candidates) {
    if (inventory.has(candidate)) {
      return candidate
    }
  }
  return iconPath(reference, inventory)
}

function sortedEntries(entries: ReadonlyMap<string, IconPath>): Record<string, IconPath> {
  return Object.fromEntries([...entries].toSorted(([a], [b]) => a.localeCompare(b)))
}

function merge(
  base: readonly Mapping[],
  overrides: Readonly<Record<string, string>>,
  disabled: readonly string[],
  label: string,
  issues: string[],
  resolve: (reference: string) => IconPath | null,
  warnings: string[],
): Map<string, IconPath> {
  const disabledKeys = new Set(disabled.map((key) => key.toLowerCase()))
  const merged = new Map<string, IconPath>()

  for (const [key, icon] of base) {
    if (disabledKeys.has(key)) {
      continue
    }
    const path = resolve(icon)
    if (path === null) {
      issues.push(`${label} "${key}" points at "${icon}", which is not in the plugin`)
      continue
    }
    merged.set(key, path)
  }

  for (const [rawKey, icon] of Object.entries(overrides)) {
    const key = rawKey.toLowerCase()
    const path = resolve(icon)
    if (path === null) {
      issues.push(`${label} override "${rawKey}" points at "${icon}", which is not in the plugin`)
      continue
    }
    if (merged.has(key) && merged.get(key) !== path) {
      warnings.push(`${label} "${key}": custom mapping replaces ${merged.get(key)}`)
    }
    merged.set(key, path)
  }

  return merged
}

function slot(
  reference: string | null,
  slotName: IconSlot,
  issues: string[],
  inventory: ReadonlySet<string>,
): IconPath | null {
  if (reference === null) {
    return null
  }
  const path = iconPath(reference, inventory)
  if (path === null) {
    issues.push(`fallback icon for "${slotName}" is "${reference}", which is not in the plugin`)
  }
  return path
}

export function buildTheme({ source, config, inventory }: BuildOptions): BuildOutcome {
  const issues: string[] = []
  const warnings: string[] = []

  const resolveFile = (reference: string): IconPath | null => iconPath(reference, inventory)
  const resolveFolder = (reference: string): IconPath | null =>
    folderIconPath(reference, inventory, false)
  const resolveFolderOpen = (reference: string): IconPath | null =>
    folderIconPath(reference, inventory, true)

  const fileExtensions = merge(
    source.fileExtensions,
    config.customFileExtensions,
    config.disableFileExtensions,
    'extension',
    issues,
    resolveFile,
    warnings,
  )
  for (const key of fileExtensions.keys()) {
    if (!HOST_LIMITS.extensionKeyPattern.test(key)) {
      issues.push(
        `extension "${key}" is not a key Orca accepts (letters, digits and +._- only, no leading dot)`,
      )
    }
  }

  const fileNames = merge(
    source.fileNames,
    config.customFileNames,
    config.disableFileNames,
    'file name',
    issues,
    resolveFile,
    warnings,
  )
  const folderNames = merge(
    source.folderNames,
    config.customFolderNames,
    config.disableFolderNames,
    'folder',
    issues,
    resolveFolder,
    warnings,
  )
  const folderNamesExpanded = merge(
    source.folderNamesExpanded,
    config.customFolderNamesExpanded,
    [],
    'expanded folder',
    issues,
    resolveFolderOpen,
    warnings,
  )

  for (const key of [...fileNames.keys(), ...folderNames.keys(), ...folderNamesExpanded.keys()]) {
    if (!isValidNameKey(key)) {
      issues.push(`"${key}" is not a name Orca accepts (no "/", "\\" or control characters)`)
    }
  }

  const icons: Partial<Record<IconSlot, IconPath>> = {}
  if (config.showFileIcons) {
    const fallback = slot(config.fallbackFileIcon, 'file', issues, inventory)
    if (fallback !== null) {
      icons.file = fallback
    }
  }
  if (config.showFolderIcons) {
    const fallback = slot(config.fallbackFolderIcon, 'folder', issues, inventory)
    if (fallback !== null) {
      icons.folder = fallback
    }
    if (config.showExpandedFolderIcons) {
      const open = slot(config.fallbackFolderOpenIcon, 'folder-open', issues, inventory)
      if (open !== null) {
        icons['folder-open'] = open
      }
    }
  }

  const theme: IconTheme = {
    icons,
    fileNames: config.showFileIcons ? sortedEntries(fileNames) : {},
    fileExtensions: config.showFileIcons ? sortedEntries(fileExtensions) : {},
    folderNames: config.showFolderIcons ? sortedEntries(folderNames) : {},
    folderNamesExpanded:
      config.showFolderIcons && config.showExpandedFolderIcons
        ? sortedEntries(folderNamesExpanded)
        : {},
  }

  const mappings = countMappings(theme)
  const bytes = Buffer.byteLength(serializeTheme(theme), 'utf8')

  if (mappings > HOST_LIMITS.maxMappings) {
    issues.push(
      `${mappings} mappings, but Orca allows ${HOST_LIMITS.maxMappings} per icon theme: remove some custom mappings`,
    )
  }
  if (bytes > HOST_LIMITS.maxThemeJsonBytes) {
    issues.push(
      `theme JSON would be ${bytes} bytes, but Orca refuses anything over ${HOST_LIMITS.maxThemeJsonBytes}`,
    )
  }

  if (issues.length > 0) {
    throw new ThemeBuildError(issues)
  }
  return { theme, mappings, bytes, warnings }
}

/**
 * Serialized artifact, in the shape Orca parses.
 *
 * Compact on purpose: the host caps the file at 16 KiB and indentation alone costs ~3 KiB, which
 * is budget the user needs for their own mappings. `src/mappings/generated.ts` is the readable view.
 */
export function serializeTheme(theme: IconTheme): string {
  return `${JSON.stringify({ schemaVersion: 1, ...theme })}\n`
}

/**
 * The same theme drawn with the icons upstream ships for light backgrounds.
 *
 * Orca's artifact has no `light` section — a theme is one set of SVGs — so the plugin contributes a
 * second theme whose mappings are identical and whose paths point at `-light.svg` files. Anything
 * without a light drawing keeps the one it had, so this never invents a missing file.
 */
export function lightTheme(
  theme: IconTheme,
  variants: Readonly<Record<string, IconPath>>,
): IconTheme {
  const pick = (path: IconPath): IconPath => variants[path] ?? path
  const map = (entries: Record<string, IconPath>): Record<string, IconPath> =>
    Object.fromEntries(Object.entries(entries).map(([key, path]) => [key, pick(path)]))
  const icons: Partial<Record<IconSlot, IconPath>> = {}
  for (const [name, path] of Object.entries(theme.icons)) {
    icons[name as IconSlot] = pick(path)
  }
  return {
    icons,
    fileNames: map(theme.fileNames),
    fileExtensions: map(theme.fileExtensions),
    folderNames: map(theme.folderNames),
    folderNamesExpanded: map(theme.folderNamesExpanded),
  }
}

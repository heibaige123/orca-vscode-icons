/**
 * Shapes shared by the resolver, the rule tables and the artifact builder.
 *
 * `IconTheme` mirrors what Orca's renderer consumes, so the resolver can be tested as the
 * executable specification of the host's lookup order (see docs/DESIGN.md §1).
 */

export const ICON_SLOTS = ['file', 'folder', 'folder-open'] as const

export type IconSlot = (typeof ICON_SLOTS)[number]

/** A path inside the plugin directory, such as `icons/typescript.svg`. */
export type IconPath = string

export interface IconTheme {
  icons: Partial<Record<IconSlot, IconPath>>
  fileNames: Record<string, IconPath>
  fileExtensions: Record<string, IconPath>
  folderNames: Record<string, IconPath>
  folderNamesExpanded: Record<string, IconPath>
}

/** Which rule in the lookup order produced an icon. */
export type FileMatch =
  | { readonly by: 'fileNames'; readonly key: string }
  | { readonly by: 'fileExtensions'; readonly key: string }
  | { readonly by: 'icons.file' }
  | { readonly by: 'none' }

export type FolderMatch =
  | { readonly by: 'folderNamesExpanded'; readonly key: string }
  | { readonly by: 'icons.folder-open' }
  | { readonly by: 'folderNames'; readonly key: string }
  | { readonly by: 'icons.folder' }
  | { readonly by: 'none' }

export interface IconResolution {
  /** `null` means "no theme icon"; Orca then draws its own built-in icon. */
  readonly icon: IconPath | null
  readonly match: FileMatch | FolderMatch
}

export interface IconResolver {
  resolveFileIcon(fileName: string): IconResolution
  resolveFolderIcon(folderName: string, expanded: boolean): IconResolution
}

/** Host limits, read from Orca 1.4.286 (`plugin-icon-theme-artifact.js`). */
export const HOST_LIMITS = {
  /** `icons` + the four name maps. */
  maxMappings: 512,
  /** Bytes of the theme JSON file. */
  maxThemeJsonBytes: 16 * 1024,
  /** Bytes of one SVG. */
  maxSvgBytes: 64 * 1024,
  /** Bytes of every SVG a theme references. */
  maxTotalSvgBytes: 4 * 1024 * 1024,
  /** `fileExtensions` keys. */
  extensionKeyPattern: /^[A-Za-z0-9][A-Za-z0-9+._-]{0,31}$/,
  /** `fileNames` and folder-name keys. */
  maxNameKeyLength: 128,
} as const

/** A key Orca accepts for `fileNames`, `folderNames` and `folderNamesExpanded`. */
const NAME_KEY_CHARACTERS = /^[^\p{Cc}/\\]*$/u

export function isValidNameKey(key: string): boolean {
  return (
    key.length >= 1 && key.length <= HOST_LIMITS.maxNameKeyLength && NAME_KEY_CHARACTERS.test(key)
  )
}

/**
 * How the host counts a theme: the three slots plus the four maps.
 *
 * Written once: the build enforces the cap with it, `pnpm check` re-measures the shipped artifact
 * with it, and the tests assert it — all three have to count the same way.
 */
export function countMappings(theme: IconTheme): number {
  return (
    Object.keys(theme.icons).length +
    Object.keys(theme.fileNames).length +
    Object.keys(theme.fileExtensions).length +
    Object.keys(theme.folderNames).length +
    Object.keys(theme.folderNamesExpanded).length
  )
}

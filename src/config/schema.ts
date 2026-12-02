/**
 * `icon-theme.json` — the one file a user edits.
 *
 * Orca has no runtime channel for per-theme settings (docs/DESIGN.md §2), so configuration is a
 * build input: this file is read by `pnpm build`, validated, merged over the generated tables and
 * turned into `icons/theme.json`. Bad input fails the build with a line about the offending field
 * instead of producing an artifact Orca would silently degrade.
 *
 * Validation is `valibot`: the schema below is the single description of the file, and the type
 * the builder consumes is checked against it, so a field cannot be added to one and forgotten in
 * the other.
 */

import * as v from 'valibot'

export interface IconThemeConfig {
  /** Draw icons for files. Off leaves Orca's own built-in file icons in place. */
  readonly showFileIcons: boolean
  /** Draw icons for folders. */
  readonly showFolderIcons: boolean
  /** Draw a different icon for an expanded folder. */
  readonly showExpandedFolderIcons: boolean
  /** Icon for a file nothing else matched; `null` hands those files back to Orca. */
  readonly fallbackFileIcon: string | null
  /** Icon for a folder nothing else matched; `null` hands those folders back to Orca. */
  readonly fallbackFolderIcon: string | null
  /** Icon for an expanded folder nothing else matched; `null` falls back to the closed icon. */
  readonly fallbackFolderOpenIcon: string | null
  /** Exact file names, lowercased, mapped to an icon name or a path inside the plugin. */
  readonly customFileNames: Readonly<Record<string, string>>
  /** Dot-suffixes without the leading dot, mapped to an icon name or a path. */
  readonly customFileExtensions: Readonly<Record<string, string>>
  /** Folder names, lowercased. */
  readonly customFolderNames: Readonly<Record<string, string>>
  /** Folder names whose expanded state uses a different icon. */
  readonly customFolderNamesExpanded: Readonly<Record<string, string>>
  /** Extension keys to leave to Orca's built-in icon. */
  readonly disableFileExtensions: readonly string[]
  /** File-name keys to leave to Orca's built-in icon. */
  readonly disableFileNames: readonly string[]
  /** Folder keys to leave to Orca's built-in icon. */
  readonly disableFolderNames: readonly string[]
}

export const DEFAULT_CONFIG: IconThemeConfig = {
  showFileIcons: true,
  showFolderIcons: true,
  showExpandedFolderIcons: true,
  fallbackFileIcon: 'file',
  fallbackFolderIcon: 'folder',
  fallbackFolderOpenIcon: 'folder-open',
  customFileNames: {},
  customFileExtensions: {},
  customFolderNames: {},
  customFolderNamesExpanded: {},
  disableFileExtensions: [],
  disableFileNames: [],
  disableFolderNames: [],
}

export class ConfigError extends Error {
  override readonly name = 'ConfigError'
}

/**
 * The wording the user sees, in one place.
 *
 * Each message completes the line `"<field>" <message>`, so `describe` only has to prepend the
 * field; the tests assert these sentences reach the user unchanged, which is why they are exported.
 */
export const CONFIG_MESSAGES = {
  boolean: 'must be true or false',
  iconReference: 'must be an icon name or a path inside the plugin',
  iconReferenceEmpty: 'must be an icon name or a path, not an empty string',
  iconMap: 'must be an object of key → icon',
  keyList: 'must be an array of keys',
  key: 'must be a key',
  notAnObject: 'icon-theme.json must contain a JSON object',
} as const

/** A JSON object: not an array, not `null`. */
const isRecord = (value: unknown): boolean =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/** An icon name or a path inside the plugin, trimmed. */
const iconReference = v.pipe(
  v.string(CONFIG_MESSAGES.iconReference),
  v.trim(),
  v.nonEmpty(CONFIG_MESSAGES.iconReferenceEmpty),
)

/** `{ "ts": "typescript" }` — an object, not an array, of key → icon. */
const iconMap = v.pipe(
  v.unknown(),
  v.check(isRecord, CONFIG_MESSAGES.iconMap),
  v.record(v.string(), iconReference),
)

const fields = v.strictObject({
  showFileIcons: v.optional(v.boolean(CONFIG_MESSAGES.boolean), DEFAULT_CONFIG.showFileIcons),
  showFolderIcons: v.optional(v.boolean(CONFIG_MESSAGES.boolean), DEFAULT_CONFIG.showFolderIcons),
  showExpandedFolderIcons: v.optional(
    v.boolean(CONFIG_MESSAGES.boolean),
    DEFAULT_CONFIG.showExpandedFolderIcons,
  ),
  fallbackFileIcon: v.optional(v.nullable(iconReference), DEFAULT_CONFIG.fallbackFileIcon),
  fallbackFolderIcon: v.optional(v.nullable(iconReference), DEFAULT_CONFIG.fallbackFolderIcon),
  fallbackFolderOpenIcon: v.optional(
    v.nullable(iconReference),
    DEFAULT_CONFIG.fallbackFolderOpenIcon,
  ),
  customFileNames: v.optional(iconMap, DEFAULT_CONFIG.customFileNames),
  customFileExtensions: v.optional(iconMap, DEFAULT_CONFIG.customFileExtensions),
  customFolderNames: v.optional(iconMap, DEFAULT_CONFIG.customFolderNames),
  customFolderNamesExpanded: v.optional(iconMap, DEFAULT_CONFIG.customFolderNamesExpanded),
  disableFileExtensions: v.optional(
    v.array(v.string(CONFIG_MESSAGES.key), CONFIG_MESSAGES.keyList),
    DEFAULT_CONFIG.disableFileExtensions,
  ),
  disableFileNames: v.optional(
    v.array(v.string(CONFIG_MESSAGES.key), CONFIG_MESSAGES.keyList),
    DEFAULT_CONFIG.disableFileNames,
  ),
  disableFolderNames: v.optional(
    v.array(v.string(CONFIG_MESSAGES.key), CONFIG_MESSAGES.keyList),
    DEFAULT_CONFIG.disableFolderNames,
  ),
})

const schema: v.GenericSchema<unknown, IconThemeConfig> = v.pipe(
  v.unknown(),
  v.check(isRecord, CONFIG_MESSAGES.notAnObject),
  fields,
)

/** `"customFileNames..gitignore" must be an icon name or a path, not an empty string` */
function describe(issue: v.BaseIssue<unknown>): string {
  const path = (issue.path ?? []).map((item) => String(item.key)).join('.')
  if (path === '') {
    return CONFIG_MESSAGES.notAnObject
  }
  // `strictObject` reports a stray key as "expected never": the useful part is the key itself.
  if (issue.type === 'strict_object') {
    return `unknown field "${path}"`
  }
  return `"${path}" ${issue.message}`
}

/** Validate and fill defaults. Throws `ConfigError` with one line per problem. */
export function parseConfig(raw: unknown): IconThemeConfig {
  const result = v.safeParse(schema, raw)
  if (result.success) {
    return result.output
  }
  throw new ConfigError(
    `icon-theme.json is invalid:\n${result.issues
      .map((issue) => `  - ${describe(issue)}`)
      .join('\n')}`,
  )
}

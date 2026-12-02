/**
 * How an upstream icon id becomes a file in this plugin.
 *
 * One source of truth: the importer writes the tables with these functions, and the tests use them
 * to prove that what shipped is what upstream says, modulo the renames below.
 */

/**
 * Upstream ids that are too long or too vague for a name a user types in `icon-theme.json`.
 *
 * The theme JSON is capped at 16 KiB, and `file_type_typescript_official.svg` costs 33 bytes on
 * every reference, so the long aliases pay for themselves several times over.
 */
export const VENDOR_ALIASES: Readonly<Record<string, string>> = {
  js_official: 'javascript',
  reactjs_official: 'react',
  reactts_official: 'react-ts',
  typescript_official: 'typescript',
  typescriptdef_official: 'typescript-def',
  tsconfig_official: 'tsconfig',
  yaml_official: 'yaml',
  dartlang: 'dart',
  testts: 'test-ts',
  testjs: 'test-js',
  rest: 'rst',
}

export function vendorName(iconId: string): string {
  return VENDOR_ALIASES[iconId] ?? iconId.replace(/_official$/, '')
}

/** `typescript_official` → `i/typescript.svg`. */
export function fileIconPath(iconId: string): string {
  return `i/${vendorName(iconId)}.svg`
}

/** `src` + open → `i/folder-src-open.svg`. */
export function folderIconPath(iconId: string, open: boolean): string {
  return `i/folder-${iconId}${open ? '-open' : ''}.svg`
}

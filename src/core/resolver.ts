/**
 * The lookup order, implemented once.
 *
 * Precedence (host behaviour, docs/DESIGN.md §1):
 *
 *   file:    fileNames → fileExtensions (longest suffix first) → icons.file → host built-in
 *   folder:  expanded: folderNamesExpanded → icons["folder-open"]
 *            collapsed: folderNames → icons.folder → host built-in
 *
 * Everything is a pure function of the theme and a name: no I/O, no caching, no globals.
 */

import { extensionCandidates, nameKey } from './normalize.ts'
import type { IconResolution, IconResolver, IconTheme } from './types.ts'

/** `Object.hasOwn`, because a file called `constructor` must not match the prototype. */
function own<T>(map: Readonly<Record<string, T>>, key: string): T | undefined {
  return Object.hasOwn(map, key) ? map[key] : undefined
}

export function explainFileIcon(theme: IconTheme, fileName: string): IconResolution {
  const key = nameKey(fileName)
  if (key === '') {
    return { icon: null, match: { by: 'none' } }
  }
  const named = own(theme.fileNames, key)
  if (named !== undefined) {
    return { icon: named, match: { by: 'fileNames', key } }
  }
  for (const candidate of extensionCandidates(key)) {
    const byExtension = own(theme.fileExtensions, candidate)
    if (byExtension !== undefined) {
      return { icon: byExtension, match: { by: 'fileExtensions', key: candidate } }
    }
  }
  const fallback = theme.icons.file
  return fallback === undefined
    ? { icon: null, match: { by: 'none' } }
    : { icon: fallback, match: { by: 'icons.file' } }
}

export function explainFolderIcon(
  theme: IconTheme,
  folderName: string,
  expanded: boolean,
): IconResolution {
  const key = nameKey(folderName)
  const expandedNamed = key === '' ? undefined : own(theme.folderNamesExpanded, key)
  if (expanded && expandedNamed !== undefined) {
    return { icon: expandedNamed, match: { by: 'folderNamesExpanded', key } }
  }
  if (expanded) {
    const openSlot = theme.icons['folder-open']
    if (openSlot !== undefined) {
      return { icon: openSlot, match: { by: 'icons.folder-open' } }
    }
  }
  const named = key === '' ? undefined : own(theme.folderNames, key)
  if (named !== undefined) {
    return { icon: named, match: { by: 'folderNames', key } }
  }
  const closedSlot = theme.icons.folder
  return closedSlot === undefined
    ? { icon: null, match: { by: 'none' } }
    : { icon: closedSlot, match: { by: 'icons.folder' } }
}

/** The API shape the tests and the diagnostics tool use. */
export function createIconResolver(theme: IconTheme): IconResolver {
  return {
    resolveFileIcon: (fileName) => explainFileIcon(theme, fileName),
    resolveFolderIcon: (folderName, expanded) => explainFolderIcon(theme, folderName, expanded),
  }
}

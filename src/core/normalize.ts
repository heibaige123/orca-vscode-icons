/**
 * Path and name normalization, written to match Orca's renderer exactly.
 *
 * The host only ever sees a basename (`FileTypeIcon` strips directories before it looks
 * anything up), so every rule here works on a name, never on a path.
 */

/** Last path segment; splits on both separators so Windows and POSIX paths behave alike. */
export function basename(path: string): string {
  const cut = Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\'))
  return cut >= 0 ? path.slice(cut + 1) : path
}

/** Lowercased basename. Keys in the artifact are lowercased by the host, so lookups are too. */
export function nameKey(path: string): string {
  return basename(path).toLowerCase()
}

/**
 * Dot-suffixes to try, longest first: `app.test.ts` → `["test.ts", "ts"]`.
 *
 * This is a plain split, exactly like the host's `fileExtensions` lookup, so a dotfile does
 * produce a candidate: `.env` → `["env"]`. A name without a dot yields none.
 */
export function extensionCandidates(name: string): string[] {
  const parts = name.split('.')
  const candidates: string[] = []
  for (let start = 1; start < parts.length; start += 1) {
    candidates.push(parts.slice(start).join('.'))
  }
  return candidates
}

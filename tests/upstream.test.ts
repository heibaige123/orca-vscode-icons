/**
 * Every mapping must be the one upstream resolves, or one this repo declares.
 *
 * `generated.ts` records what vscode-icons itself says each key maps to (`UPSTREAM_ICONS`) before
 * `OVERRIDES` and the extra lists are applied. Comparing the shipped theme against that record
 * catches three failures that would otherwise ship quietly:
 *
 * - a key that upstream never had and nobody declared (`typo.ts` appearing out of nowhere);
 * - a mapping repointed without going through `OVERRIDES` (a regenerated table drifting);
 * - a key that was selected but silently lost on the way to `theme.json`.
 *
 * This is deliberately offline: it needs no network, no `.cache/` and no rebuild.
 */

import { readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

import { describe, expect, it } from 'vitest'

import {
  EXTRA_FILE_EXTENSIONS,
  EXTRA_FILE_NAMES,
  EXTRA_FOLDER_NAMES,
  OVERRIDES,
} from '../src/mappings/curated.ts'
import { UPSTREAM_ICONS } from '../src/mappings/generated.ts'
import { fileIconPath, folderIconPath } from '../src/mappings/vendor.ts'
import type { Mapping } from '../src/mappings/types.ts'

const ROOT = resolve(import.meta.dirname, '..')
const theme = JSON.parse(readFileSync(join(ROOT, 'icons/theme.json'), 'utf8')) as {
  fileNames: Record<string, string>
  fileExtensions: Record<string, string>
  folderNames: Record<string, string>
  folderNamesExpanded: Record<string, string>
}

const toMap = (rows: readonly Mapping[]): Map<string, string> => new Map(rows)

interface Case {
  name: string
  shipped: Record<string, string>
  upstream: Record<string, string>
  extras: Map<string, string>
  expected: (iconId: string) => string
  /** False when the map is a subset of the upstream one, like the expanded folders. */
  complete?: boolean
}

const cases: Case[] = [
  {
    name: 'fileExtensions',
    shipped: theme.fileExtensions,
    upstream: UPSTREAM_ICONS.fileExtensions,
    extras: toMap(EXTRA_FILE_EXTENSIONS),
    expected: fileIconPath,
  },
  {
    name: 'fileNames',
    shipped: theme.fileNames,
    upstream: UPSTREAM_ICONS.fileNames,
    extras: toMap(EXTRA_FILE_NAMES),
    expected: fileIconPath,
  },
  {
    name: 'folderNames',
    shipped: theme.folderNames,
    upstream: UPSTREAM_ICONS.folderNames,
    extras: toMap(EXTRA_FOLDER_NAMES),
    expected: (iconId) => folderIconPath(iconId, false),
  },
  {
    name: 'folderNamesExpanded',
    shipped: theme.folderNamesExpanded,
    upstream: UPSTREAM_ICONS.folderNames,
    extras: toMap(EXTRA_FOLDER_NAMES),
    expected: (iconId) => folderIconPath(iconId, true),
    complete: false,
  },
]

describe('mapping provenance', () => {
  for (const { name, shipped, upstream, extras, expected, complete = true } of cases) {
    describe(name, () => {
      it('resolves every key exactly as upstream does, or as declared', () => {
        const problems: string[] = []
        for (const [key, path] of Object.entries(shipped)) {
          const resolved = extras.get(key) ?? OVERRIDES[key] ?? upstream[key]
          if (resolved === undefined) {
            problems.push(`${key} → ${path}: upstream has no such key and nothing declares it`)
            continue
          }
          const want = expected(resolved)
          if (path !== want) {
            problems.push(`${key} → ${path}, but upstream says ${resolved} (${want})`)
          }
        }
        expect(problems).toEqual([])
      })

      if (complete) {
        it('ships every key it selected', () => {
          const missing = Object.keys(upstream).filter((key) => shipped[key] === undefined)
          expect(missing).toEqual([])
        })
      }

      it('needs an explicit entry for anything upstream never had', () => {
        const undeclared = Object.keys(shipped).filter(
          (key) => upstream[key] === undefined && !extras.has(key),
        )
        expect(undeclared).toEqual([])
      })
    })
  }

  it('only expands folders it already names', () => {
    const unnamed = Object.keys(theme.folderNamesExpanded).filter(
      (key) => theme.folderNames[key] === undefined,
    )
    expect(unnamed).toEqual([])
  })

  it('declares every override and extra that the theme actually uses', () => {
    const used = new Set([...Object.keys(theme.fileExtensions), ...Object.keys(theme.fileNames)])
    // A stale entry is a decision nobody applied: it silently stops being tested.
    const stale = [
      ...Object.keys(OVERRIDES).filter((key) => !used.has(key)),
      ...EXTRA_FILE_EXTENSIONS.map(([key]) => key).filter((key) => !used.has(key)),
      ...EXTRA_FILE_NAMES.map(([key]) => key).filter((key) => !used.has(key)),
    ]
    expect(stale).toEqual([])
  })
})

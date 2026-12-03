/**
 * Import the mapping tables and the icons we ship from a pinned vscode-icons commit.
 *
 * Why import instead of copying by hand: the upstream manifest is the specification of "which
 * suffix is which icon", and it changes. Pinning a commit and regenerating keeps our tables
 * traceable to one upstream revision (`icons/vendor-sources.json` records every file).
 *
 * Why a subset: Orca caps one icon theme at 512 mappings and 16 KiB of JSON. Upstream has ~1000
 * extensions, ~2000 file names and ~450 folder names, so the selection is explicit and ordered
 * (see `src/mappings/curated.ts`).
 *
 * Usage: node scripts/import-upstream.ts [--refresh]
 */

import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { downloadTemplate } from 'giget'
import { createJiti } from 'jiti'

import {
  CORE_EXPANDED_FOLDER_ICONS,
  CORE_FILE_ICONS,
  CORE_FOLDER_ICONS,
  CORE_NAME_ICONS,
  EXTRA_FILE_EXTENSIONS,
  EXTRA_FILE_NAMES,
  EXTRA_FOLDER_NAMES,
  MAX_KEYS_PER_ICON,
  OVERRIDES,
  PINNED_EXTENSION_KEYS,
  PINNED_FOLDER_KEYS,
} from '../src/mappings/curated.ts'
import { inlineUse } from '../src/icons/inline.ts'
import type { Mapping } from '../src/mappings/types.ts'
import { fileIconPath, folderIconPath, vendorName } from '../src/mappings/vendor.ts'
import { isValidNameKey } from '../src/core/types.ts'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const CACHE = join(ROOT, '.cache')
/** A `git submodule` checkout, when the repository has one. It wins over the cache. */
const SUBMODULE = join(ROOT, 'upstream')
const CHECKOUT = join(CACHE, 'upstream')
/** The directory the pinned sources are read from: `upstream/` or `.cache/upstream`. */
let SOURCE = CHECKOUT
const ICONS_OUT = join(ROOT, 'i')

/** Soft budgets, so a user's own `icon-theme.json` still fits under the host limits. */
const BUDGET = {
  fileExtensions: 300,
  fileNames: 131,
  folderNames: 55,
  folderNamesExpanded: 12,
} as const

interface UpstreamConfig {
  repository: string
  commit: string
  iconsDir: string
  manifestDir: string
  /** Directories the manifest modules import at runtime, so they can be evaluated. */
  manifestImports: string[]
  manifestFiles: string[]
  defaults: { file: string; folder: string; folderOpen: string }
  license: string
  licenseUrl: string
}

interface UpstreamEntry {
  icon: string
  extensions?: string[]
  filename?: boolean
  disabled?: boolean
  /** Upstream also draws this icon for light backgrounds (`file_type_light_<icon>.svg`). */
  light?: boolean
  languages?: { ids: string | string[]; knownExtensions?: string[]; knownFilenames?: string[] }[]
  filenamesGlob?: string[]
  extensionsGlob?: string[]
}

const config = JSON.parse(readFileSync(join(ROOT, 'upstream.json'), 'utf8')) as UpstreamConfig
const refresh = process.argv.includes('--refresh')
/** `https://github.com/vscode-icons/vscode-icons` → `gh:vscode-icons/vscode-icons`. */
const PROVIDER = `gh:${new URL(config.repository).pathname.replace(/^\/|\/$/g, '')}`

function git(args: string[], cwd?: string): string {
  return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
}

/**
 * Where the pinned sources are read from.
 *
 * `upstream/` is used when the repository carries the sources as a submodule; otherwise the pinned
 * commit is fetched into `.cache/upstream`. Both are pinned by commit, and the commit is checked.
 *
 * A submodule cannot be *shipped*: Orca reads a Git plugin's tree with `ls-tree -r -t -l` and
 * rejects anything that is not a tree or a blob, so a committed gitlink makes the repository
 * un-installable from Git. That is why the default is a cache fetch and the submodule is opt-in.
 */
function resolveSource(): string {
  if (!existsSync(join(SUBMODULE, config.manifestDir))) {
    return CHECKOUT
  }
  const head = git(['rev-parse', 'HEAD'], SUBMODULE).trim()
  if (head !== config.commit) {
    console.error(
      `[import] upstream/ is at ${head.slice(0, 12)}, but upstream.json pins ${config.commit.slice(0, 12)}`,
    )
    console.error(
      '[import] run `git -C upstream checkout ' + config.commit + '` (or update upstream.json)',
    )
    process.exit(1)
  }
  return SUBMODULE
}

/**
 * The directories the import reads out of the tarball.
 *
 * `icons/` is the artwork; the manifest modules are TypeScript, and the ones at 13.0.0 import
 * `../models` for `FileFormat`, so that tree is needed too or `jiti` cannot evaluate them.
 */
function dirsToKeep(): string[] {
  return [config.iconsDir, config.manifestDir, ...config.manifestImports]
}

/**
 * Put the pinned commit in `.cache/upstream`, unless it is already there.
 *
 * `giget` downloads the tarball of one commit and extracts the directories we read; the stamp
 * file is what tells a re-run that the checkout is the pinned commit *and* covers those
 * directories, so adding one to `upstream.json` re-fetches instead of silently keeping the old
 * subset. Without `--refresh` the tarball in giget's own cache is reused, so an import costs no
 * network.
 */
async function ensureCheckout(): Promise<void> {
  const kept = dirsToKeep()
  const stamp = join(CHECKOUT, '.commit')
  const stampText = [config.commit, ...kept].join(' ')
  if (!refresh && existsSync(stamp) && readFileSync(stamp, 'utf8').trim() === stampText) {
    return
  }
  rmSync(CHECKOUT, { recursive: true, force: true })
  console.log(`[import] fetching ${config.repository} @ ${config.commit.slice(0, 12)}`)
  await downloadTemplate(`${PROVIDER}#${config.commit}`, {
    dir: CHECKOUT,
    preferOffline: !refresh,
    // The tarball is the whole repository; only the directories we read are written out.
    ignore: (path) => !kept.some((dir) => path === dir || path.startsWith(`${dir}/`)),
  })
  writeFileSync(stamp, `${stampText}\n`)
}

/**
 * Load upstream's manifest modules as data.
 *
 * They are TypeScript that imports its own siblings without extensions, so they are transformed by
 * `jiti` instead of being rewritten by hand into a temporary directory. Only the type imports are
 * erased; the literals are read as they are.
 */
async function loadManifest(
  source: string,
): Promise<{ files: UpstreamEntry[]; folders: UpstreamEntry[] }> {
  for (const name of config.manifestFiles) {
    if (!existsSync(join(source, config.manifestDir, name))) {
      throw new Error(`${config.manifestDir}/${name} is missing; is ${source} at ${config.commit}?`)
    }
  }
  const jiti = createJiti(import.meta.url, { fsCache: join(CACHE, 'jiti'), interopDefault: false })
  const load = async (name: string): Promise<{ extensions: { supported: UpstreamEntry[] } }> =>
    (await jiti.import(join(source, config.manifestDir, name))) as {
      extensions: { supported: UpstreamEntry[] }
    }
  const { extensions: files } = await load('supportedExtensions.ts')
  const { extensions: folders } = await load('supportedFolders.ts')
  return { files: files.supported, folders: folders.supported }
}

const byIcon = (a: UpstreamEntry, b: UpstreamEntry): number =>
  a.icon < b.icon ? -1 : a.icon > b.icon ? 1 : 0

/**
 * Mirrors upstream's default filter in `ManifestBuilder.buildFiles`.
 *
 * `disabled: true` marks a variant that VS Code only shows with the `officialIcons` preset, which is
 * off by default; keep the same default so the tree matches a stock vscode-icons install.
 */
function isEnabled(entry: UpstreamEntry): boolean {
  return Boolean(entry.icon) && !entry.disabled
}

function combine(names: string[], extensions: string[]): string[] {
  return names.flatMap((name) =>
    extensions.map((extension) => `${name}.${extension.replace(/^\./, '')}`),
  )
}

/**
 * The merge upstream performs in `ManifestBuilder.buildFiles` / `buildFolders`.
 *
 * Two upstream details matter for us:
 * - extension keys lose a leading dot; file-name and folder-name keys keep theirs (`.git`,
 *   `.gitignore`), which is what Orca needs to match a dotfile;
 * - later entries win, and entries are processed in icon-id order.
 */
function buildUpstreamTables(files: UpstreamEntry[], folders: UpstreamEntry[]) {
  const languageExtensions = new Map<string, string>()
  const languageNames = new Map<string, string>()
  const extensions = new Map<string, string>()
  const names = new Map<string, string>()
  const folderNames = new Map<string, string>()

  const kept = files.filter(isEnabled).toSorted(byIcon)
  for (const entry of kept) {
    for (const language of entry.languages ?? []) {
      for (const key of language.knownExtensions ?? []) {
        languageExtensions.set(key.replace(/^\./, ''), entry.icon)
      }
      for (const key of language.knownFilenames ?? []) {
        languageNames.set(key.toLowerCase(), entry.icon)
      }
    }
  }
  for (const entry of kept) {
    const keys = [...(entry.extensions ?? [])]
    if (entry.filenamesGlob?.length && entry.extensionsGlob?.length) {
      keys.push(...combine(entry.filenamesGlob, entry.extensionsGlob))
    }
    for (const key of keys) {
      if (entry.filename === true) {
        names.set(key.toLowerCase(), entry.icon)
      } else {
        extensions.set(key.replace(/^\./, ''), entry.icon)
      }
    }
  }
  for (const entry of folders.filter(isEnabled).toSorted(byIcon)) {
    for (const key of entry.extensions ?? []) {
      folderNames.set(key.toLowerCase(), entry.icon)
    }
  }
  return {
    extensions: new Map([...languageExtensions, ...extensions]),
    names: new Map([...languageNames, ...names]),
    folderNames,
  }
}

const EXTENSION_KEY = /^[A-Za-z0-9][A-Za-z0-9+._-]{0,31}$/

/** Orca lowercases the file name before looking a suffix up, so an uppercase key can never match. */
const isUsableExtensionKey = (key: string): boolean =>
  EXTENSION_KEY.test(key) && key === key.toLowerCase()

/**
 * Orca's renderer keeps a fixed element allowlist. `<text>` and `<image>` carry the drawing itself,
 * so an icon that uses them would lose its content and is refused. `<use>`, `<style>`, `class` and
 * `<filter>` only cost detail, so those icons are imported and marked as degraded.
 */
const UNUSABLE = /<(\/)?(text|tspan|image|foreignObject|script)\b/
const DEGRADED = /<(\/)?(style|use|filter)\b|\sclass\s*=/

interface VendoredIcon {
  path: string
  source: string
  bytes: number
  /** Hash of the shipped file. Equals `upstreamSha256` unless `<use>` was inlined. */
  sha256: string
  upstreamSha256: string
  /** `<use>`/`<symbol>` were replaced with their content, which Orca's sanitizer would drop. */
  inlined: boolean
  /** Orca drops some of this icon's markup; it still draws, minus detail. */
  degraded: boolean
  /** Set on a light variant: the dark path it stands in for. */
  lightOf?: string
}

/** `file_type_pnpm.svg` → `file_type_light_pnpm.svg`; `folder_type_node_opened.svg` likewise. */
function lightSource(fileName: string): string {
  return fileName.replace('_type_', '_type_light_')
}

/** `i/pnpm.svg` → `i/pnpm-light.svg`. */
function lightPath(path: string): string {
  return path.replace(/\.svg$/, '-light.svg')
}

/**
 * Vendored file names, so `icon-theme.json` can say `"react-ts"` instead of `"reactts_official"`.
 * Upstream ids that already read well are kept as they are.
 */
function fileIconFile(iconId: string): string {
  return `file_type_${iconId}.svg`
}

function folderIconFile(iconId: string, open: boolean): string {
  return `folder_type_${iconId}${open ? '_opened' : ''}.svg`
}

function readIcon(fileName: string): string | null {
  const path = join(SOURCE, config.iconsDir, fileName)
  return existsSync(path) ? readFileSync(path, 'utf8') : null
}

function iconState(fileName: string): 'ok' | 'degraded' | 'unusable' {
  const text = readIcon(fileName)
  if (text === null || Buffer.byteLength(text, 'utf8') > 64 * 1024 || UNUSABLE.test(text)) {
    return 'unusable'
  }
  return DEGRADED.test(text) ? 'degraded' : 'ok'
}

interface Selection {
  extensions: Mapping[]
  names: Mapping[]
  folders: Mapping[]
  expanded: Mapping[]
  icons: Map<string, VendoredIcon>
  skipped: { key: string; icon: string }[]
  unknownCore: string[]
  /** Dark path → light path, for the icons upstream draws differently on a light background. */
  lightVariants: Record<string, string>
}

function select(
  tables: ReturnType<typeof buildUpstreamTables>,
  lightIcons: ReadonlySet<string>,
): Selection {
  const skipped: Selection['skipped'] = []
  const states = new Map<string, 'ok' | 'degraded' | 'unusable'>()
  const stateOf = (fileName: string): 'ok' | 'degraded' | 'unusable' => {
    const cached = states.get(fileName)
    if (cached !== undefined) {
      return cached
    }
    const state = iconState(fileName)
    states.set(fileName, state)
    return state
  }
  const canUse = (fileName: string): boolean => stateOf(fileName) !== 'unusable'

  const pick = (
    pool: Map<string, string>,
    core: readonly string[],
    budget: number,
    isValidKey: (key: string) => boolean,
    iconFile: (iconId: string) => string,
    extras: readonly Mapping[] = [],
    pinnedKeys: readonly string[] = [],
  ): Mapping[] => {
    const priority = new Map(core.map((iconId, index) => [iconId, index]))
    const pinned = new Map<string, string>()
    for (const key of pinnedKeys) {
      const icon = pool.get(key)
      if (icon !== undefined) {
        pinned.set(key, OVERRIDES[key] ?? icon)
      }
    }
    const extrasByKey = new Map([...pinned, ...extras])
    // Pinned keys are chosen first, in the order the curated list gives them, so that a curated
    // `zip` beats a shorter `gz` of the same icon instead of losing to the length tie-break.
    const pinnedRank = new Map([...pinned.keys()].map((key, index) => [key, -1_000 + index]))
    const candidates = [...pool]
      .filter(([key]) => isValidKey(key))
      .map(([key, icon]) => {
        const extra = extrasByKey.get(key)
        const resolved = extra ?? OVERRIDES[key] ?? icon
        const rank =
          extra === undefined
            ? (priority.get(resolved) ?? Number.MAX_SAFE_INTEGER)
            : (pinnedRank.get(key) ?? -1)
        return { key, icon: resolved, rank, pinned: pinnedRank.has(key) }
      })
      .concat(
        [...extrasByKey]
          .filter(([key]) => !pool.has(key))
          .map(([key, icon]) => ({ key, icon, rank: -1, pinned: false })),
      )
      .toSorted(
        (a, b) => a.rank - b.rank || a.key.length - b.key.length || a.key.localeCompare(b.key),
      )

    const chosen: Mapping[] = []
    const perIcon = new Map<string, number>()
    for (const { key, icon, pinned: isPinned } of candidates) {
      if (chosen.length >= budget) {
        break
      }
      const used = perIcon.get(icon) ?? 0
      // The cap stops an icon from eating the budget with variants nobody writes; a curated key is
      // the decision itself, so it does not compete for one of those slots.
      if (!isPinned && used >= MAX_KEYS_PER_ICON) {
        continue
      }
      if (!canUse(iconFile(icon))) {
        skipped.push({ key, icon })
        continue
      }
      perIcon.set(icon, used + 1)
      chosen.push([key, icon])
    }
    return chosen
  }

  const extensions = pick(
    tables.extensions,
    CORE_FILE_ICONS,
    BUDGET.fileExtensions,
    (key) => isUsableExtensionKey(key),
    fileIconFile,
    EXTRA_FILE_EXTENSIONS,
    PINNED_EXTENSION_KEYS,
  )
  const names = pick(
    tables.names,
    CORE_NAME_ICONS,
    BUDGET.fileNames,
    isValidNameKey,
    fileIconFile,
    EXTRA_FILE_NAMES,
  )
  const folders = pick(
    tables.folderNames,
    CORE_FOLDER_ICONS,
    BUDGET.folderNames,
    isValidNameKey,
    (id) => folderIconFile(id, false),
    EXTRA_FOLDER_NAMES,
    PINNED_FOLDER_KEYS,
  )

  const expandedRank = new Map(CORE_EXPANDED_FOLDER_ICONS.map((iconId, index) => [iconId, index]))
  const expanded = folders
    .filter(([, icon]) => expandedRank.has(icon))
    .toSorted((a, b) => (expandedRank.get(a[1]) ?? 0) - (expandedRank.get(b[1]) ?? 0))
    .slice(0, BUDGET.folderNamesExpanded)
    .filter(([, icon]) => canUse(folderIconFile(icon, true)))

  const icons = new Map<string, VendoredIcon>()
  const addIcon = (path: string, source: string, lightOfPath?: string): void => {
    if (icons.has(path)) {
      return
    }
    const upstream = readIcon(source)
    if (upstream === null) {
      return
    }
    const text = inlineUse(upstream)
    icons.set(path, {
      path,
      source,
      bytes: Buffer.byteLength(text, 'utf8'),
      sha256: createHash('sha256').update(text).digest('hex'),
      upstreamSha256: createHash('sha256').update(upstream).digest('hex'),
      inlined: text !== upstream,
      degraded: DEGRADED.test(text),
      ...(lightOfPath === undefined ? {} : { lightOf: lightOfPath }),
    })
  }
  /**
   * The icon plus, when upstream ships one, its light variant.
   *
   * Orca's artifact has no light section (docs/DESIGN.md §1), so a second theme points at these
   * `-light.svg` files: upstream draws 32 of our icons with dark ink that a light file tree would
   * otherwise wash out (a white pnpm grid, white vitest brackets, a #d2d2d2 prisma mark).
   */
  const addIconWithLight = (path: string, source: string, lightable: boolean): void => {
    addIcon(path, source)
    if (!lightable) {
      return
    }
    const light = lightSource(source)
    if (canUse(light)) {
      addIcon(lightPath(path), light, path)
    }
  }
  for (const [, icon] of [...extensions, ...names]) {
    addIconWithLight(`i/${vendorName(icon)}.svg`, fileIconFile(icon), lightIcons.has(icon))
  }
  for (const [, icon] of folders) {
    addIconWithLight(`i/folder-${icon}.svg`, folderIconFile(icon, false), lightIcons.has(icon))
  }
  for (const [, icon] of expanded) {
    addIconWithLight(`i/folder-${icon}-open.svg`, folderIconFile(icon, true), lightIcons.has(icon))
  }
  addIcon('i/file.svg', config.defaults.file)
  addIcon('i/folder.svg', config.defaults.folder)
  addIcon('i/folder-open.svg', config.defaults.folderOpen)

  const lightVariants: Record<string, string> = {}
  for (const icon of icons.values()) {
    if (icon.lightOf !== undefined) {
      lightVariants[icon.lightOf] = icon.path
    }
  }

  const extIcons = new Set(tables.extensions.values())
  const nameIcons = new Set(tables.names.values())
  const folderIcons = new Set(tables.folderNames.values())
  const unknownCore = [
    ...CORE_FILE_ICONS.filter((id) => !extIcons.has(id)).map((id) => `ext:${id}`),
    ...CORE_NAME_ICONS.filter((id) => !nameIcons.has(id)).map((id) => `name:${id}`),
    ...CORE_FOLDER_ICONS.filter((id) => !folderIcons.has(id)).map((id) => `folder:${id}`),
    ...CORE_EXPANDED_FOLDER_ICONS.filter((id) => !folderIcons.has(id)).map((id) => `open:${id}`),
  ]

  return { extensions, names, folders, expanded, icons, skipped, unknownCore, lightVariants }
}

const quote = (value: string): string =>
  `'${value.replaceAll('\\', '\\\\').replaceAll("'", "\\'")}'`

const filePath = fileIconPath
const folderPath = folderIconPath

/** Tables are written as key → plugin path, so the builder never re-derives a file name. */
function table(name: string, rows: Mapping[], toPath: (iconId: string) => string): string {
  const lines = rows.map(([key, icon]) => `  [${quote(key)}, ${quote(toPath(icon))}],`)
  return `export const ${name}: readonly Mapping[] = [\n${lines.join('\n')}\n]\n`
}

/**
 * What upstream itself resolves each shipped key to, before `OVERRIDES` or the extra lists.
 * `tests/upstream.test.ts` compares the shipped theme against this, so an undeclared repoint or a
 * key that upstream never had fails the suite instead of shipping quietly.
 */
function upstreamOf(rows: Mapping[], pool: Map<string, string>): Record<string, string> {
  return Object.fromEntries(
    rows.flatMap(([key]) => {
      const iconId = pool.get(key)
      return iconId === undefined ? [] : [[key, iconId]]
    }),
  )
}

function writeGenerated(
  selection: Selection,
  tables: ReturnType<typeof buildUpstreamTables>,
): void {
  const header = `/**
 * Generated by scripts/import-upstream.ts — do not edit.
 *
 * Source: ${config.repository} @ ${config.commit}
 * Icons:  ${config.license} (see icons/vendor-sources.json and THIRD-PARTY-NOTICES.md)
 * Policy: ${config.manifestDir}/supportedExtensions.ts and supportedFolders.ts, filtered to what Orca can
 *         express, then cut to the ${BUDGET.fileExtensions}/${BUDGET.fileNames}/${BUDGET.folderNames}/${BUDGET.folderNamesExpanded} budget in
 *         src/mappings/curated.ts with at most ${MAX_KEYS_PER_ICON} keys per icon.
 *
 * Upstream totals before selection: ${tables.extensions.size} extensions,
 * ${tables.names.size} file names, ${tables.folderNames.size} folder names.
 */

import type { Mapping } from './types.ts'

export const UPSTREAM_REPOSITORY = ${quote(config.repository)}
export const UPSTREAM_COMMIT = ${quote(config.commit)}

`
  const body = [
    table('FILE_EXTENSIONS', selection.extensions, filePath),
    table('FILE_NAMES', selection.names, filePath),
    table('FOLDER_NAMES', selection.folders, (icon) => folderPath(icon, false)),
    table('FOLDER_NAMES_EXPANDED', selection.expanded, (icon) => folderPath(icon, true)),
    `/**
 * Icons upstream draws differently on a light background, as dark path → light path.
 *
 * Orca's artifact has no light section (docs/DESIGN.md §1), so the light theme Orca lists next to
 * the dark one points these entries at the \`-light.svg\` files instead.
 */
export const LIGHT_VARIANTS: Readonly<Record<string, string>> = ${JSON.stringify(
      selection.lightVariants,
      null,
      2,
    )}
`,
    `export const UPSTREAM_ICONS: Readonly<{
  fileExtensions: Readonly<Record<string, string>>
  fileNames: Readonly<Record<string, string>>
  folderNames: Readonly<Record<string, string>>
}> = ${JSON.stringify(
      {
        fileExtensions: upstreamOf(selection.extensions, tables.extensions),
        fileNames: upstreamOf(selection.names, tables.names),
        folderNames: upstreamOf(selection.folders, tables.folderNames),
      },
      null,
      2,
    )}`,
  ].join('\n')
  writeFileSync(join(ROOT, 'src/mappings/generated.ts'), `${header}${body}`)
}

function writeIcons(selection: Selection): void {
  rmSync(ICONS_OUT, { recursive: true, force: true })
  mkdirSync(ICONS_OUT, { recursive: true })
  for (const icon of selection.icons.values()) {
    if (icon.inlined) {
      writeFileSync(
        join(ROOT, icon.path),
        inlineUse(readFileSync(join(SOURCE, config.iconsDir, icon.source), 'utf8')),
      )
      continue
    }
    cpSync(join(SOURCE, config.iconsDir, icon.source), join(ROOT, icon.path))
  }
}

function writeSources(selection: Selection): void {
  const sources = {
    repository: config.repository,
    commit: config.commit,
    license: config.license,
    licenseUrl: config.licenseUrl,
    note: 'Renamed for a short theme-JSON path; five icons also inline <use>, and 32 have a `-light.svg` sibling. sha256 is over the shipped bytes, upstreamSha256 over the original.',
    icons: [...selection.icons.values()]
      .map((icon) => ({
        path: icon.path,
        source: `${config.iconsDir}/${icon.source}`,
        bytes: icon.bytes,
        sha256: icon.sha256,
        ...(icon.inlined ? { inlined: true, upstreamSha256: icon.upstreamSha256 } : {}),
        ...(icon.degraded ? { degraded: true } : {}),
      }))
      .toSorted((a, b) => a.path.localeCompare(b.path)),
  }
  writeFileSync(join(ROOT, 'icons/vendor-sources.json'), `${JSON.stringify(sources, null, 2)}\n`)
}

function writeAssetSources(selection: Selection): void {
  const rows = [...selection.icons.values()]
    .toSorted((a, b) => a.path.localeCompare(b.path))
    .map(
      (icon) =>
        `| \`${icon.path}\` | \`${config.iconsDir}/${icon.source}\` | ${icon.bytes} | \`${icon.sha256.slice(0, 16)}…\` |${icon.inlined ? ' `<use>` inlined |' : ' |'}`,
    )
  const skipped = selection.skipped.length
    ? [
        '',
        '## Not imported',
        '',
        'Keys whose upstream icon uses markup Orca\u2019s renderer strips (`<use>`, `<style>`, `class`,',
        '`<filter>`, `<text>`) or is missing at the pinned commit. Those keys fall back to the next',
        `candidate, so the file gets a different icon instead of a broken one. Affected keys: ${selection.skipped.length}.`,
        '',
        [...new Set(selection.skipped.map((entry) => entry.icon))]
          .toSorted()
          .map((icon) => `- \`${icon}\``)
          .join('\n'),
      ].join('\n')
    : ''

  const document = `# Asset sources

Every SVG in \`i/\` is a verbatim copy of a file from **${config.repository}** at commit
\`${config.commit}\`, renamed to a short path so the theme JSON stays inside Orca's 16 KiB budget.

- Upstream licence for the icons: **${config.license}** (${config.licenseUrl}).
- Upstream source code licence: MIT. We import data (which suffix is which icon), not code.
- The artwork is not redrawn or recoloured. The only edits are the file name and, for the icons
  marked \`<use> inlined\`, replacing \`<use>\`/\`<symbol>\` with the content they reference: Orca's
  SVG sanitizer drops those elements, so a browser would draw the icon and the file tree would not.
  Icons marked \`light variant\` are upstream's own \`file_type_light_*.svg\`, shipped verbatim under
  a \`-light.svg\` name for the second theme.
  \`sha256\` is the hash of the file in \`i/\`; \`icons/vendor-sources.json\` also records
  \`upstreamSha256\` for the inlined ones and \`lightOf\` for the light variants.
- Brand marks inside these icons remain the trademarks of their owners; see \`THIRD-PARTY-NOTICES.md\`.

Regenerate with \`pnpm import:upstream\` (add \`--refresh\` to re-fetch the commit).

| File | Upstream path | Bytes | sha256 | Note |
| --- | --- | ---: | --- | --- |
${rows.join('\n')}${skipped}
`
  writeFileSync(join(ROOT, 'docs/ASSET-SOURCES.md'), document)
}

function report(selection: Selection): void {
  const mappings =
    selection.extensions.length +
    selection.names.length +
    selection.folders.length +
    selection.expanded.length +
    3
  const bytes = [...selection.icons.values()].reduce((total, icon) => total + icon.bytes, 0)
  const jsonBytes = JSON.stringify({
    schemaVersion: 1,
    icons: { file: 'i/file.svg', folder: 'i/folder.svg', 'folder-open': 'i/folder-open.svg' },
    fileNames: Object.fromEntries(selection.names.map(([key, icon]) => [key, filePath(icon)])),
    fileExtensions: Object.fromEntries(
      selection.extensions.map(([key, icon]) => [key, filePath(icon)]),
    ),
    folderNames: Object.fromEntries(
      selection.folders.map(([key, icon]) => [key, folderPath(icon, false)]),
    ),
    folderNamesExpanded: Object.fromEntries(
      selection.expanded.map(([key, icon]) => [key, folderPath(icon, true)]),
    ),
  }).length
  console.log(
    [
      `[import] extensions ${selection.extensions.length}/${BUDGET.fileExtensions}`,
      `names ${selection.names.length}/${BUDGET.fileNames}`,
      `folders ${selection.folders.length}/${BUDGET.folderNames}`,
      `expanded ${selection.expanded.length}/${BUDGET.folderNamesExpanded}`,
      `=> ${mappings} mappings (cap 512)`,
      `theme.json ≈ ${(jsonBytes / 1024).toFixed(1)} KiB (cap 16)`,
      `icons ${selection.icons.size} files, ${(bytes / 1024).toFixed(0)} KiB (cap 4096)`,
      `light variants ${Object.keys(selection.lightVariants).length}`,
      selection.skipped.length ? `skipped ${selection.skipped.length} keys` : '',
      selection.unknownCore.length
        ? `unknown core ids: ${[...new Set(selection.unknownCore)].join(', ')}`
        : '',
    ]
      .filter(Boolean)
      .join(', '),
  )
}

SOURCE = resolveSource()
if (SOURCE === CHECKOUT) {
  await ensureCheckout()
} else {
  console.log(`[import] reading the submodule at upstream/ @ ${config.commit.slice(0, 12)}`)
}
const manifest = await loadManifest(SOURCE)
const tables = buildUpstreamTables(manifest.files, manifest.folders)
/** Upstream ids that have a `_light` drawing; the second theme points at those. */
const lightIcons = new Set(
  [...manifest.files, ...manifest.folders]
    .filter((entry) => entry.light)
    .map((entry) => entry.icon),
)
const selection = select(tables, lightIcons)

writeIcons(selection)
writeSources(selection)
writeAssetSources(selection)
writeGenerated(selection, tables)
report(selection)

const stale = readdirSync(ICONS_OUT).filter((name) => !selection.icons.has(`i/${name}`))
if (stale.length > 0) {
  console.warn(
    `[import] ${stale.length} stale icon file(s) removed: ${stale.slice(0, 5).join(', ')}…`,
  )
}

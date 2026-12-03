# VS Code Icons for Orca

[![verify](https://github.com/heibaige123/orca-vscode-icons/actions/workflows/verify.yml/badge.svg)](https://github.com/heibaige123/orca-vscode-icons/actions/workflows/verify.yml)

A file and folder icon theme for [Orca](https://orca.dev) built on the
[vscode-icons](https://github.com/vscode-icons/vscode-icons) mapping rules: 300 extensions,
131 special file names and 55 folder names, with different icons for expanded folders.

Orca has a first-class icon theme API, so this is a normal plugin — nothing here patches or wraps
Orca. It is a `data` plugin: JSON and SVG, no code runs, and Orca installs it without an approval
prompt.

![The cover: the same tree in the dark and the light theme](images/cover.png)

The full set is in [`docs/icon-sheet.png`](./docs/icon-sheet.png).

## Install

**From Git** (recommended — the clone never contains `node_modules`):

```sh
orca plugin install heibaige123/orca-vscode-icons
```

**From a local checkout** — a checkout with `node_modules` has more than Orca's 2,000-file limit,
so pack the runtime files first:

```sh
pnpm install
pnpm build
node scripts/pack.ts            # prints a clean directory, e.g. /tmp/orca-vscode-icons-1730
orca plugin install <that directory>
```

**While developing** — Orca's dev mode skips `node_modules`, `.git` and `.orca`:

```sh
orca plugin dev load .          # add the folder to Orca
orca plugin dev reload .        # after pnpm build
```

## Turn it on

Orca → **Settings → Appearance → Icon theme**, then pick one of the two entries:

| Entry | Use it when |
| --- | --- |
| **VS Code Icons (Dark)** | Orca's app theme is dark |
| **VS Code Icons (Light)** | Orca's app theme is light |

Orca's theme format has no light section — a theme is one set of SVGs — so the same 501 mappings ship
twice. They differ only for the 48 icons upstream draws two ways: `pnpm-lock.yaml`'s white grid,
vitest's white brackets, prisma's #d2d2d2 mark and so on are invisible on a light background, so the
light theme points those at upstream's own `file_type_light_*.svg`.

The picker also lists **Built-in**; choosing that returns to Orca's own icons. Turning the plugin
off in **Settings → Plugins** does the same.

## What it covers

| Group | Examples |
| --- | --- |
| Languages | `ts` `tsx` `js` `jsx` `py` `rs` `go` `java` `kt` `swift` `c` `h` `cpp` `hpp` `cs` `php` `rb` `dart` `lua` `zig` `ex` `hs` `scala` `clj` `fs` `vb` `pl` `r` `jl` `nim` `v` `sv` `asm` `sol` `groovy` `tf` `proto` `graphql` `wasm` `elm` `erl` `ml` `ps1` `sh` `awk` `cmake` `cbl` `metal` |
| Web | `html` `css` `scss` `sass` `less` `styl` `vue` `svelte` `astro` `hbs` `ejs` `pug` `twig` `njk` |
| Config and data | `json` `jsonc` `yaml` `yml` `toml` `xml` `ini` `env` `csv` `sql` `db` `prisma` `log` `diff` `map` `ipynb` |
| Documents | `md` `mdx` `rst` `adoc` `tex` `txt` `pdf` `doc(x)` `xls(x)` `ppt(x)` `rtf` |
| Media and archives | `png` `jpg` `gif` `webp` `svg` `ico` `psd` `ai` `sketch` · `mp3` `wav` `flac` `m4a` · `mp4` `mov` `webm` `mkv` · `ttf` `otf` `woff2` · `zip` `tar` `gz` `7z` `rar` `dmg` `deb` |
| Special names | `Dockerfile` `docker-compose.yml` `Makefile` `CMakeLists.txt` `justfile` `package.json` `pnpm-lock.yaml` `tsconfig.json` `vite.config.ts` `vitest.config.ts` `webpack.config.js` `rollup.config.mjs` `eslint.config.js` `.eslintrc` `.prettierrc` `biome.json` `playwright.config.ts` `.gitignore` `.gitattributes` `.npmrc` `.nvmrc` `.editorconfig` `LICENSE` `CODEOWNERS` |
| Tests | `app.test.ts` `app.spec.tsx` `app.test.js` `app.spec.mjs` |
| Folders | `.git` `.github` `.vscode` `node_modules` `src` `public` `assets` `components` `hooks` `services` `utils` `tests` `docs` `scripts` `dist` `build` `coverage` `config` `api` `lib` `bin` `packages` `android` `ios` `web` `server` `database` `kubernetes` … |

Anything not matched gets the default file icon (or Orca's own, if you turn the fallback off).

## How a file is matched

The order is Orca's, and this plugin does not fight it:

1. exact file name, lowercased — `Dockerfile`, `package.json`, `.gitignore`;
2. the longest dot-suffix — `app.test.ts` tries `test.ts` before `ts`;
3. the default file icon.

Folders: `folderNamesExpanded` when open, then `folderNames`, then the default folder icon.

Two consequences worth knowing:

- a dotfile needs a name rule: `.gitignore` is a name, and `.env` matches the `env` suffix;
- a name without a dot needs a name rule too: `Makefile` cannot be matched by an extension.

## Configure

Everything a user might want to change lives in [`icon-theme.json`](./icon-theme.json), which is
read by `pnpm build`. Orca has no per-theme settings channel yet (see
[docs/DESIGN.md](docs/DESIGN.md) §2 and the [API proposal](docs/ORCA-API-PROPOSAL.md)), so the
configuration is a build input rather than a switch in the app.

```jsonc
{
  "showFileIcons": true,             // false: leave file icons to Orca
  "showFolderIcons": true,           // false: leave folder icons to Orca
  "showExpandedFolderIcons": true,   // false: an open folder keeps its closed icon
  "fallbackFileIcon": "file",        // null: unknown files get Orca's own icon
  "fallbackFolderIcon": "folder",
  "fallbackFolderOpenIcon": "folder-open",

  "customFileNames": { "my.config": "json" },
  "customFileExtensions": { "foo": "binary" },
  "customFolderNames": { "handlers": "services" },
  "customFolderNamesExpanded": { "handlers": "services" },

  "disableFileExtensions": ["mp3"],
  "disableFileNames": [],
  "disableFolderNames": []
}
```

An icon value is either a name from [`i/`](./i) (write it without the `i/` and `.svg`, e.g.
`typescript`) or a path inside the plugin (`icons/custom/mine.svg`, dropped into
`icons/custom/`). A bare name in a folder map resolves to `i/folder-<name>.svg` first, so
`"customFolderNames": { "handlers": "services" }` picks `i/folder-services.svg`, and the expanded
map falls back to the same file when there is no `folder-services-open.svg`.

Then rebuild and reload:

```sh
pnpm build
orca plugin dev reload .        # or reinstall, or restart Orca
```

Bad input fails the build with a line per problem (`unknown field "showFileIcon"`, `extension
".env" is not a key Orca accepts`, …) instead of shipping an artifact Orca would quietly ignore.

### Limits

Orca caps one icon theme at **512 mappings** and **16 KiB of JSON** (the byte limit is checked at
load, not by `orca plugin validate`, so the build enforces it). The shipped theme uses 501
mappings and 12.5 KiB, which leaves room for 11 more of your own. The build refuses to write a
theme that exceeds either limit.

## Adding a file type

The mapping tables are generated from a pinned vscode-icons commit, so adding a type is a small
edit rather than a copy-paste:

1. add the icon id (e.g. `'gleam'`) to `CORE_FILE_ICONS` in [`src/mappings/curated.ts`](./src/mappings/curated.ts),
   or pin a specific key in `PINNED_EXTENSION_KEYS` / `EXTRA_FILE_NAMES`;
2. `pnpm import:upstream` — vendors the SVGs that are now referenced and regenerates
   `src/mappings/generated.ts`;
3. `pnpm build && pnpm check && pnpm test`.

If upstream has no icon for the type, add the key to `EXTRA_FILE_EXTENSIONS` pointing at an
existing icon; the importer will complain about an id it cannot find.

## Development

```sh
pnpm install
pnpm verify             # build, check, typecheck, lint, format, tests
pnpm import:upstream    # re-read the pinned commit and regenerate (--refresh re-fetches)
pnpm cover              # .cache/cover.html: the marketplace cover, drawn from the artifacts
pnpm sheet              # docs/icon-sheet.html: every icon at 16 px and 12 px
pnpm sanitize           # what Orca's SVG sanitizer does to each icon
pnpm pack               # clean directory for a folder install
```

The sources are pinned by commit in [`upstream.json`](./upstream.json). `pnpm import:upstream`
fetches that commit's tarball into `.cache/upstream` (`giget`); if you prefer a submodule, `git submodule add
https://github.com/vscode-icons/vscode-icons upstream` and check it out at the pinned commit — the
importer uses it instead. It is deliberately not committed: Orca reads a Git plugin's tree with
`ls-tree` and refuses anything that is not a file or a directory, so a committed submodule would
make `orca plugin install <owner>/<repo>` fail. `docs/DESIGN.md` §3 has the details.

- `src/core/` — the lookup engine, the artifact builder and the host limits. Pure functions.
- `src/mappings/` — `curated.ts` (ours) and `generated.ts` (from upstream; do not edit).
- `src/config/` — `icon-theme.json` parsing and defaults.
- `src/icons/` — `inline.ts`, the `<use>` expansion Orca's sanitizer makes necessary.
- `scripts/` — import, build, check, pack, sheet, sanitized preview.
- `tests/` — 173 tests: the resolver as an executable spec of Orca's lookup order, the shipped
  artifact, the config/build pipeline, the generated tables, the `<use>` inliner, and a provenance
  check that every mapping is what upstream resolves or something `curated.ts` declares.

Four tools carry the parts that would otherwise be hand-written parsers: `svgson` (an icon is XML),
`jiti` (upstream's manifest is TypeScript), `giget` (pinned tarball, cached), `valibot`
(`icon-theme.json`). All four are dev dependencies — the plugin that ships is JSON and SVGs, so
nothing runs at install time.

`docs/DESIGN.md` explains why the plugin looks the way it does, including the exact renderer
semantics it has to match.

Nothing is built in CI: Orca installs a plugin by cloning the tag, so `icons/theme.json`,
`icons/theme-light.json` and `i/*.svg` are committed and the workflow only guards them — it runs
`node scripts/build.ts --check` (committed artifacts versus a fresh build) before `pnpm verify`, so
a commit that edits `src/mappings/*` without re-running `pnpm build` cannot reach a tag.

## Listing in the plugin directory

Orca's directory (`orca.dev/plugins`) is generated, not curated by hand: add the `orca-plugin` topic
to this repository, push a `vX.Y.Z` tag, and the listing appears within an hour if it validates.

```sh
gh repo edit --add-topic orca-plugin
git tag v1.1.1 && git push origin v1.1.1
```

Two things the directory checks that are easy to forget:

- the manifest's `cover` (`images/cover.png`) is the only thing drawn on the card in the app —
  `pnpm cover` regenerates its HTML from the shipped artifacts, and the render command is in the
  header of `scripts/cover.ts`;
- `orca plugin release-entry .` prints the catalog entry for the current commit, so the listing can
  be checked locally before tagging.

## Licence

- Code, mapping tables, documentation: **MIT** ([`LICENSE`](./LICENSE)).
- Icons in `i/`: **CC BY-SA 4.0**, from vscode-icons at a pinned commit — see
  [`ICON-LICENSES.md`](./ICON-LICENSES.md), [`THIRD-PARTY-NOTICES.md`](./THIRD-PARTY-NOTICES.md)
  and the per-file table in [`docs/ASSET-SOURCES.md`](./docs/ASSET-SOURCES.md).
- Brand marks inside some icons remain the trademarks of their owners; they identify a file type
  and imply no endorsement.

This plugin is not affiliated with the vscode-icons project or with Stably AI.

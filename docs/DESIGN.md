# Design

How this plugin fits Orca, what the host actually supports, and where the edges are.

## 1. What Orca supports today (verified against Orca 1.4.286)

Orca has a first-class file icon theme contribution point, so no Orca core change is needed.

| Fact | Where it lives in the app |
| --- | --- |
| Manifest key `contributes.iconThemes` (array of `{ id, title, path }`, max 32) | `out/shared/plugins/contributions/plugin-content-pack-contributions.js` |
| Execution profile `data`: content only, loads with no approval prompt | `plugin-contribution-points.js` → `PLUGIN_CONTRIBUTION_POINT_POLICY.iconThemes` |
| User picks a theme in Settings → Appearance → *Icon theme*; value stored as `pluginIconTheme` | `default-global-settings.js`, `Settings-*.js` |
| Theme artifact parsed by `parsePluginIconThemeArtifact` | `out/shared/plugins/artifacts/plugin-icon-theme-artifact.js` |
| Icons loaded into the renderer via `plugins:loadIconTheme` → `space-window-state` → `FileTypeIcon` | `out/preload/index.js`, `out/renderer/assets/FileTypeIcon-*.js` |
| Author-time validation of every referenced SVG | `out/shared/plugins/authoring/plugin-strict-artifact-checks.js` |
| CLI: `orca plugin create --template icon-theme`, `validate`, `inspect`, `dev load`, `install` | `out/cli/plugins/**` |

### Artifact schema (`icons/theme.json`, `schemaVersion: 1`)

```json
{
  "schemaVersion": 1,
  "icons": { "file": "icons/file.svg", "folder": "icons/folder.svg", "folder-open": "icons/folder-open.svg" },
  "fileNames": { "package.json": "icons/npm.svg" },
  "fileExtensions": { "ts": "icons/typescript.svg", "tar.gz": "icons/archive.svg" },
  "folderNames": { "src": "icons/folder-src.svg" },
  "folderNamesExpanded": { "src": "icons/folder-src-open.svg" }
}
```

Hard limits enforced by the host:

| Limit | Value | Consequence for us |
| --- | --- | --- |
| Mappings per theme (`icons` + all four maps) | 512 | The build fails past this; the table is budgeted. |
| `theme.json` size | 16 KiB | The build fails past this. |
| Icon themes per plugin | 32 | We contribute 2 (dark and light). |
| One SVG | 64 KiB | Ours are ~300–600 B. |
| All SVGs of one theme | 4 MiB | Ours are ~590 KB across both themes. |
| `fileExtensions` key | `^[A-Za-z0-9][A-Za-z0-9+._-]{0,31}$` | No leading dot: `.env` belongs in `fileNames`. |
| `fileNames` / folder name key | 1–128 chars, no `/`, `\`, control chars | Keys are lowercased on parse. |

### No light section, hence two themes

The artifact is a `strictObject`: there is no `light` map, no `highContrast`, nothing that would let
one theme draw differently per app theme (VS Code has one; this schema does not). Upstream draws 48
of our icons twice for exactly that reason — `file_type_pnpm.svg` paints its grid white for a dark
tree and `file_type_light_pnpm.svg` paints it #4e4e4e for a light one.

So the plugin contributes the **same 501 mappings twice**, once at `icons/theme.json` and once at
`icons/theme-light.json`, and the user picks in Settings. The importer vendors the `_light`
drawings as `i/<name>-light.svg` and records the swap in `LIGHT_VARIANTS`; the light artifact is the
dark one with each path replaced, so a theme can never map a key the other one does not.

### Renderer semantics we must match exactly

From `FileTypeIcon-*.js` (function names added for clarity):

1. `basename(path)` splits on the **last** `/` or `\` — Windows and POSIX paths both work.
2. File lookup: `fileNames[lowercased basename]` → `fileExtensions[longest matching dot-suffix]` → `icons.file` → Orca's built-in Lucide icon.
3. Dot-suffix matching splits the basename on `.` and tries the **longest** suffix first: `app.test.ts` tries `test.ts`, then `ts`. A leading dot never yields an extension (`.gitignore` → no extension), so dotfiles need `fileNames`.
4. Folder lookup, expanded: `folderNamesExpanded[name]` → `icons["folder-open"]`; collapsed: `folderNames[name]` → `icons.folder`.
5. Every mapping key is lowercased at parse time, so matching is case-insensitive by construction.
6. An SVG is sanitized to an allowlist of elements (`svg, g, path, circle, ellipse, rect, line, polyline, polygon, title, desc, defs, clipPath, mask, linearGradient, radialGradient, stop`) and attributes (no `class`, no `<style>` element, no `<image>`, no `<use>`, no `<text>`).
7. An SVG whose only paint colour is `currentColor` is drawn as a CSS mask in the tree's text colour; anything else is drawn as a background image with its own colours. Our icons always carry explicit fills, so they render in their own colours.

Point 6 is why every glyph in this repo is **path geometry**, never text.

## 2. What Orca does *not* support: runtime user overrides

There is no per-theme configuration channel. A `data` plugin contributes files and nothing else:
`contributes.settings` requires the `sandboxed-ui` profile (a panel), a panel cannot reach the
icon theme artifact, and an installed plugin's tree is content-hashed and immutable. So
`showFileIcons`, `customFileNames` and friends **cannot** be toggled from inside Orca today.

This repo therefore makes configuration a build step, which is honest and reproducible:

```text
icon-theme.json  +  src/mappings/{curated,generated}.ts  +  i/*.svg
                        │                                      │
                        ▼  pnpm build   (scripts/build.ts)     │
       icons/theme.json  +  icons/theme-light.json  ←────────────┘
```

The two artifacts share one build: the mappings come from the same tables, and the light one is the
dark one with `LIGHT_VARIANTS` applied, so a user mapping lands in both.

`icon-theme.json` is the user's file: custom mappings, fallbacks and family switches. The build
validates it, merges it over the defaults (user rules win), and fails with a readable error
instead of emitting an artifact Orca would silently degrade.

The minimal Orca API that would make this a runtime feature is written up in
[`ORCA-API-PROPOSAL.md`](./ORCA-API-PROPOSAL.md); it is a proposal, not something this plugin
patches into Orca.

## 3. Where the icons come from

The mapping tables and the artwork both come from **vscode-icons**, pinned to one commit
(`upstream.json`). Re-deriving "which suffix is which icon" by hand would be a worse copy of a
file upstream already maintains.

The pin is the **v13.0.0 release commit** (`866d4f4`), not `main`: what has to match is the plugin a
user actually has installed in VS Code, and upstream's unreleased commits add icons and regroup
file names (a `readme` icon for `README.md`, `reactts_official` swapped with `reactts`) that a stock
install never shows. Pin, then `pnpm import:upstream --refresh`, and the tree follows.

Upstream's own README splits its licensing:

| Part | Licence |
| --- | --- |
| Source code | MIT |
| Icons | CC BY-SA 4.0 |
| Branded icons | "licensed under their copyright license" — upstream does not own them |

We ship the icons, so the plugin is a **collection** with two licence scopes: MIT for our code and
tables, CC BY-SA 4.0 for `i/`. Share-alike therefore reaches the artwork, not the code — which is
what `THIRD-PARTY-NOTICES.md`, `ICON-LICENSES.md` and the per-file table in `ASSET-SOURCES.md`
record. The brand marks are shipped as file-type identifiers with an explicit trademark
disclaimer; anyone who cannot accept that removes the icon from `curated.ts` and rebuilds.

### Why the icons are vendored rather than fetched

Orca resolves icons synchronously while rendering the tree, from files inside the plugin. There is
no runtime hook to fetch, cache or transform an icon, and a `data` plugin cannot execute code. So
the SVGs must be on disk, inside the plugin, before it is installed — and because an installed
plugin's tree is content-hashed and immutable, "download on first run" is not an option either.

### What the importer changes

`pnpm import:upstream` reads the pinned commit, rebuilds upstream's tables, picks a subset inside
Orca's budget, and copies the referenced SVGs to `i/` with a short name (`file_type_reactts.svg`
→ `i/react-ts.svg`, because the theme JSON is capped at 16 KiB of paths). Three deliberate edits:

- **`<use>` is inlined.** Orca's sanitizer drops `<use>` and `<symbol>`, and a handful of upstream
  icons are built entirely from them (`cargo.svg` is a symbol plus twenty `<use>` tiles, `poedit.svg`
  is the same). Copied verbatim they render blank in the tree while looking fine in a browser, so
  `src/icons/inline.ts` replaces each reference with its content, applying `x`/`y`, `viewBox`
  scaling and the reference's own transform in the order the spec defines. Five icons are affected;
  `docs/ASSET-SOURCES.md` marks them and `vendor-sources.json` keeps the upstream hash beside ours.
- **Light drawings are copied too**, as `i/<name>-light.svg`, for the 48 icons upstream ships as
  `file_type_light_*.svg`. Nothing is recoloured: the light theme simply points at upstream's own
  artwork, and only where upstream provides it.
- **Nothing else is touched.** No recolouring, no redrawing, no optimisation pass. `pnpm check`
  re-hashes every file and fails if a byte moved.

`pnpm sanitize` renders the whole set through a stand-in for Orca's sanitizer so the difference is
visible rather than assumed: 8 of 251 icons lose something — seven lose a drop shadow (`<filter>`),
`csv.svg` loses Inkscape's `<metadata>` — and nothing loses geometry. (`style` attributes survive:
the host allowlists them, which is why upstream's Inkscape exports keep their colours.)

### Pinning without a committed submodule

A `git submodule` is the obvious way to pin the sources, and the importer supports one: if
`upstream/` exists it is used, and its `HEAD` must match `upstream.json`.

It cannot be *committed*, because Orca installs a Git plugin by reading the repository's tree with
`git ls-tree -r -t -l` and parsing each line as `040000|100644|100755 (tree|blob)`. A submodule is
`160000 commit`, which fails that pattern, and the installer aborts with *"plugin Git trees cannot
contain symlinks, submodules or unknown entries"*. A committed gitlink would therefore break
`orca plugin install <owner>/<repo>` for everyone.

So the default is a commit-pinned fetch into `.cache/upstream` (gitignored), and the submodule stays
an opt-in for people who prefer `git submodule update --init`:

```sh
git submodule add https://github.com/vscode-icons/vscode-icons upstream
git -C upstream checkout "$(node -p "require('./upstream.json').commit")"
pnpm import:upstream          # prints: reading the submodule at upstream/ @ …
```

The fetch is `giget`: it downloads the tarball of that one commit and extracts only `icons/` and
`src/iconsManifest/`. The tarball is cached, so a re-run without `--refresh` needs no network. The
manifest modules are TypeScript that imports its siblings without extensions, so they are loaded
through `jiti` instead of being copied into a temporary directory with rewritten imports.

## 4. Module layout

```text
src/core/        host limits, the lookup engine, the artifact builder — pure, no I/O
src/mappings/    curated.ts (ours) + generated.ts (from upstream, do not edit)
src/config/      icon-theme.json schema, defaults, validation
src/icons/       inline.ts: the `<use>` expansion Orca's sanitizer makes necessary
i/               the vendored SVGs (generated)
icons/           theme.json and theme-light.json (generated) + vendor-sources.json (provenance)
scripts/         import-upstream, build, check, pack, sheet, sanitized-preview
tests/           resolver, theme, config, mappings, inline, upstream provenance
```

`src/core/resolver.ts` is the single implementation of the lookup order. The build uses it to prove
that every emitted mapping is reachable and that nothing shadowed a rule by accident; the tests use
it as the executable specification of Orca's behaviour.

## 5. Performance

There is no runtime work in the file tree: Orca resolves icons from the parsed artifact with plain
object lookups, and the SVGs are decoded once into CSS custom properties when the theme loads.
The 512-mapping cap keeps the JSON small enough to parse in one pass. All the work this repo does
happens at build time.

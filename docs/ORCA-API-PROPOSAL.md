# Orca API proposal: per-theme settings for icon themes

Status: proposal, nothing here is implemented in this plugin or patched into Orca.
Written against Orca 1.4.286.

## The problem

An icon theme is a `data` plugin: it contributes `icons/theme.json` and the SVGs it references,
and Orca parses that artifact into the renderer. The contribution point has no settings, so
everything a user might reasonably want to change — *hide file icons*, *use my own icon for a
suffix*, *point folder icons at a different family* — has to be baked in before the plugin is
installed. This repo does exactly that (`icon-theme.json` → `pnpm build`), which works but costs
the user a build toolchain to flip a checkbox.

The two obvious workarounds do not exist either:

- `contributes.settings` requires the `sandboxed-ui` execution profile. That profile runs code,
  triggers an approval prompt, and the settings a panel receives never reach the icon theme
  artifact.
- An installed plugin's tree is content-hashed and immutable, so a plugin cannot rewrite its own
  `theme.json` on first run.

## Proposal 1 (minimal): a settings schema on `contributes.iconThemes`

Let a content-only plugin declare a small, declarative schema. No code runs, so the profile stays
`data` and there is no approval prompt.

```jsonc
{
  "contributes": {
    "iconThemes": [
      {
        "id": "vscode-icons",
        "title": "VS Code Icons",
        "path": "icons/theme.json",
        "settings": {
          "showFileIcons": { "type": "boolean", "default": true },
          "showFolderIcons": { "type": "boolean", "default": true },
          "fallbackFileIcon": { "type": "icon", "default": "file" },
          "customFileNames": { "type": "mapping", "default": {} },
          "customFileExtensions": { "type": "mapping", "default": {} }
        }
      }
    ]
  }
}
```

Settings → Appearance → Icon theme renders these generically from the schema (a switch, a select,
a key/value editor), stores the values next to `pluginIconTheme`, and hands them to the renderer
with the parsed artifact.

## Proposal 2: apply the values at resolve time, not build time

`FileTypeIcon` already owns the lookup order. The whole feature is a small overlay:

```ts
interface IconThemeSettings {
  showFileIcons: boolean
  showFolderIcons: boolean
  fallbackFileIcon: string | null
  customFileNames: Record<string, string>
  customFileExtensions: Record<string, string>
}

function resolveFileIcon(theme: IconTheme, settings: IconThemeSettings, path: string) {
  if (!settings.showFileIcons) return null            // Orca's own icon
  const name = basename(path).toLowerCase()
  return (
    lookup(settings.customFileNames, name) ??         // user wins
    lookup(theme.fileNames, name) ??
    lookup(settings.customFileExtensions, longestSuffix(path)) ??
    lookup(theme.fileExtensions, longestSuffix(path)) ??
    (settings.fallbackFileIcon ? theme.icons[settings.fallbackFileIcon] : null)
  )
}
```

Three properties worth keeping:

1. **User mappings win over the theme's**, and a `null` value disables a mapping. Otherwise a
   custom icon silently loses to the theme it was meant to override.
2. **`null` fallback means "use Orca's built-in icon"**, not "render nothing" — an empty box is
   worse than the default.
3. **Settings are validated against the same key rules as the artifact** (`^[A-Za-z0-9][A-Za-z0-9+._-]{0,31}$`
   for extensions, 1–128 chars with no separators for names) so a typo is reported in the settings
   UI rather than silently ignored at render time.

## Proposal 3: the same channel for the built-in themes

The picker lists Orca's own themes next to plugin themes. If `IconThemeSettings` applied to both,
the built-in set would get custom mappings for free, and a plugin would not need to exist for the
common case of "one file type is wrong".

## What this plugin would do with it

`src/config/schema.ts` already defines exactly these fields, with defaults and validation, and
`src/core/build.ts` applies them at build time. If Orca implements the proposal, that module becomes
the settings schema, `buildTheme` becomes the resolve-time overlay, and `icon-theme.json` becomes
optional — the shipped `icons/theme.json` stays valid either way, so existing installs keep working.

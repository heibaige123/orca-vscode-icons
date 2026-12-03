/**
 * Draw the marketplace cover from the shipped artifacts.
 *
 * The cover is not art for its own sake: every glyph in it comes from `icons/theme.json` and
 * `icons/theme-light.json`, resolved by the same `src/core/resolver.ts` the tests use, so the image
 * cannot show an icon the plugin does not actually map. Regenerate after an import:
 *
 *   pnpm cover                                   # writes .cache/cover.html
 *   ego-browser nodejs <<'EOF'                   # renders images/cover.png at 1600×1000
 *   const task = await taskSpace("cover");
 *   const page = task.page("p1");
 *   await page.goto("file://" + process.cwd() + "/.cache/cover.html");
 *   await page.screenshot({ path: process.cwd() + "/images/cover.png", clip: { x: 0, y: 0, width: 1600, height: 1000 } });
 *   await task.finish({ keep: [] });
 *   EOF
 *
 * The catalog wants 16:10, at least 800×500, at most 1 MB (`plugin-image-fields.js`), and the file
 * has to be inside the plugin tree because the content hash covers it.
 */

import { readFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { explainFileIcon, explainFolderIcon } from '../src/core/resolver.ts'
import type { IconTheme } from '../src/core/types.ts'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const OUT = join(ROOT, '.cache/cover.html')

const read = (path: string): string => readFileSync(join(ROOT, path), 'utf8')
const dark = JSON.parse(read('icons/theme.json')) as IconTheme
const light = JSON.parse(read('icons/theme-light.json')) as IconTheme

/** Icons inlined as data URIs: no `<img>` keeps a path, and no two icons share an element id. */
const dataUri = (path: string): string =>
  `data:image/svg+xml;base64,${Buffer.from(read(path), 'utf8').toString('base64')}`

interface Row {
  label: string
  icon: string
  folder?: boolean
}

const ROWS: readonly Row[] = [
  { label: 'src', icon: 'src', folder: true },
  { label: 'pnpm-lock.yaml', icon: 'pnpm-lock.yaml' },
  { label: 'vite.config.ts', icon: 'vite.config.ts' },
  { label: 'vitest.config.ts', icon: 'vitest.config.ts' },
  { label: '.oxlintrc.json', icon: '.oxlintrc.json' },
  { label: 'index.ts', icon: 'index.ts' },
  { label: 'Dockerfile', icon: 'Dockerfile' },
]

function resolveIcon(theme: IconTheme, row: Row): string {
  const found = row.folder
    ? explainFolderIcon(theme, row.icon, false).icon
    : explainFileIcon(theme, row.icon).icon
  if (found === null) {
    throw new Error(`the shipped theme has no icon for ${row.icon}`)
  }
  return found
}

function card(theme: IconTheme, tone: 'light' | 'dark'): string {
  const rows = ROWS.map((row) => {
    const path = resolveIcon(theme, row)
    return `<div class="row"><img src="${dataUri(path)}" alt=""><span class="name">${row.label}</span><span class="path">${path}</span></div>`
  }).join('\n      ')
  return `<section class="card ${tone}">
      <header><i></i><i></i><i></i><span class="title">orca-vscode-icons</span><span class="badge">${tone.toUpperCase()}</span></header>
      ${rows}
    </section>`
}

const html = `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<title>VS Code Icons for Orca — cover</title>
<style>
  @page { margin: 0 }
  * { box-sizing: border-box; margin: 0 }
  body {
    width: 1600px; height: 1000px; overflow: hidden;
    font-family: ui-sans-serif, -apple-system, "SF Pro Text", "Helvetica Neue", Arial, sans-serif;
    background:
      radial-gradient(900px 620px at 8% -10%, #ffffff 0%, rgb(255 255 255 / 0) 62%),
      radial-gradient(800px 600px at 108% 112%, #e4e8f2 0%, rgb(228 232 242 / 0) 58%),
      linear-gradient(158deg, #f9fafc 0%, #f1f3f8 50%, #e9ecf3 100%);
    color: #0b0d10; -webkit-font-smoothing: antialiased;
  }
  .wrap { display: flex; gap: 72px; padding: 96px 112px; height: 100%; justify-content: space-between; }
  .copy { width: 512px; flex: none; display: flex; flex-direction: column; justify-content: center; }
  .eyebrow { font-size: 12px; font-weight: 650; letter-spacing: .22em; color: #98a2b3; }
  h1 { margin-top: 26px; font-size: 82px; line-height: .98; font-weight: 700; letter-spacing: -.038em; }
  h1 em { font-style: normal; color: #6b7280; }
  .lead { margin-top: 30px; font-size: 21px; line-height: 1.5; color: #475467; max-width: 430px; }
  .chips { display: flex; gap: 10px; margin-top: 40px; }
  .chip {
    font-size: 13px; font-weight: 550; color: #344054; background: #fff;
    border: 1px solid #e3e6ec; border-radius: 999px; padding: 8px 15px;
    box-shadow: 0 1px 2px rgb(16 24 40 / .04);
  }
  .credit { margin-top: 44px; font-size: 12.5px; line-height: 1.6; color: #98a2b3; max-width: 420px; }
  .cards { display: flex; flex-direction: column; gap: 32px; width: 712px; flex: none; justify-content: center; }
  .card {
    border-radius: 18px; padding: 12px 20px 16px; width: 100%;
    border: 1px solid #e3e6ec; background: #fff;
    box-shadow: 0 18px 40px -22px rgb(16 24 40 / .28), 0 2px 6px rgb(16 24 40 / .05);
  }
  .card.dark { background: #17191d; border-color: #23262d; box-shadow: 0 18px 44px -20px rgb(9 11 15 / .5); }
  .card header { display: flex; align-items: center; gap: 7px; height: 44px; }
  .card header i { width: 9px; height: 9px; border-radius: 50%; background: #dfe3ea; }
  .card.dark header i { background: #33373f; }
  .card header .title {
    margin-left: 12px; font-family: ui-monospace, "SF Mono", Menlo, monospace;
    font-size: 12px; color: #98a2b3;
  }
  .card header .badge {
    margin-left: auto; font-size: 10px; font-weight: 650; letter-spacing: .16em; color: #b3bac5;
  }
  .card.dark header .badge { color: #5d646f; }
  .row { display: flex; align-items: center; gap: 15px; height: 44px; }
  .row img { width: 30px; height: 30px; }
  .row .name { font-size: 15.5px; color: #1f2328; }
  .row .path {
    margin-left: auto; font-family: ui-monospace, "SF Mono", Menlo, monospace;
    font-size: 12px; color: #c3c9d4;
  }
  .card.dark .row .name { color: #d5d9e0; }
  .card.dark .row .path { color: #4b525d; }
</style>
<div class="wrap">
  <div class="copy">
    <div class="eyebrow">ORCA ICON THEME</div>
    <h1>VS Code<br>Icons</h1>
    <p class="lead">The file tree you already know. 501 mappings taken from vscode-icons 13.0.0 itself, in a dark and a light flavour.</p>
    <div class="chips"><span class="chip">501 mappings</span><span class="chip">251 icons</span><span class="chip">Dark + Light</span></div>
    <p class="credit">Mappings and artwork from vscode-icons 13.0.0 (code MIT, icons CC BY-SA 4.0). Folder glyphs, language marks and the 20-odd config filenames you actually type.</p>
  </div>
  <div class="cards">
    ${card(dark, 'dark')}
    ${card(light, 'light')}
  </div>
</div>
`

mkdirSync(dirname(OUT), { recursive: true })
writeFileSync(OUT, html)
console.log(`[cover] wrote ${OUT}`)
console.log(
  `[cover] rows resolve to ${ROWS.map((row) => `${row.label}→${resolveIcon(dark, row)}`).join(', ')}`,
)

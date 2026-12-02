/**
 * Write a contact sheet of every icon the theme ships, drawn the way Orca draws it:
 * a `background: url(...) center / contain no-repeat` box at 16 px, with a 12 px sample beside it
 * (the file tree uses 12 px, tabs and quick open use 14 px).
 *
 * Usage: node scripts/sheet.ts [out.html]
 */

import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import type { IconTheme } from '../src/core/types.ts'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const theme = JSON.parse(readFileSync(join(ROOT, 'icons/theme.json'), 'utf8')) as IconTheme

const escape = (value: string): string =>
  value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')

function makeCell(prefix: string): (icon: string, label: string) => string {
  return (icon, label) => {
    const url = `${prefix}${icon}`
    return `<li><i style="background-image:url('${url}')"></i><i class="s" style="background-image:url('${url}')"></i><span>${escape(label)}</span></li>`
  }
}

function section(title: string, note: string, items: string[]): string {
  return `<section><h2>${escape(title)} <small>${escape(note)}</small></h2><ul>${items.join('')}</ul></section>`
}

const out = resolve(process.argv[2] ?? join(ROOT, 'docs/icon-sheet.html'))
const cell = makeCell(`${relative(dirname(out), ROOT)}/`)

const extensions = Object.entries(theme.fileExtensions)
  .map(([key, icon]) => cell(icon, `.${key}`))
  .join('')
const names = Object.entries(theme.fileNames)
  .map(([key, icon]) => cell(icon, key))
  .join('')
const folders = Object.entries(theme.folderNames)
  .map(([key, icon]) => cell(icon, key))
  .join('')
const expanded = Object.entries(theme.folderNamesExpanded)
  .map(([key, icon]) => cell(icon, key))
  .join('')

const counts = [
  `${Object.keys(theme.fileExtensions).length} extensions`,
  `${Object.keys(theme.fileNames).length} file names`,
  `${Object.keys(theme.folderNames).length} folders`,
  `${Object.keys(theme.folderNamesExpanded).length} expanded folders`,
].join(' · ')

const html = `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<title>VS Code Icons for Orca — contact sheet</title>
<style>
  :root { color-scheme: dark; }
  body {
    margin: 0; padding: 28px 32px 36px;
    background: #16181d; color: #d7dae0;
    font: 13px/1.4 ui-sans-serif, -apple-system, "SF Pro Text", system-ui, sans-serif;
  }
  header { display: flex; align-items: baseline; gap: 12px; margin-bottom: 6px; }
  h1 { font-size: 15px; font-weight: 600; margin: 0; color: #f2f4f8; }
  .counts { color: #8b93a1; font-size: 12px; }
  .legend { color: #8b93a1; font-size: 11px; margin: 0 0 18px; }
  h2 { font-size: 12px; font-weight: 600; text-transform: uppercase; letter-spacing: .08em;
       color: #9aa3b2; margin: 22px 0 8px; }
  h2 small { text-transform: none; letter-spacing: 0; font-weight: 400; color: #6b7280; }
  ul { display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); gap: 2px 14px;
       list-style: none; margin: 0; padding: 0; }
  li { display: flex; align-items: center; gap: 6px; padding: 3px 4px; border-radius: 4px; }
  i { width: 16px; height: 16px; flex: none; background: center / contain no-repeat; }
  i.s { width: 12px; height: 12px; opacity: .85; }
  span { color: #b9c0cc; font-size: 12px; white-space: nowrap; overflow: hidden;
         text-overflow: ellipsis; }
</style>
<header><h1>VS Code Icons for Orca</h1><span class="counts">${counts}</span></header>
<p class="legend">Each row shows the icon at 16 px, then at 12 px (the size the file tree uses).</p>
${section('Extensions', `${Object.keys(theme.fileExtensions).length}`, [extensions])}
${section('File names', `${Object.keys(theme.fileNames).length}`, [names])}
${section('Folders', `${Object.keys(theme.folderNames).length}`, [folders])}
${section('Expanded folders', `${Object.keys(theme.folderNamesExpanded).length}`, [expanded])}
</html>
`

writeFileSync(out, html)
console.log(`[sheet] wrote ${out}`)

/**
 * Render the vendored icons through a stand-in for Orca's SVG sanitizer.
 *
 * Orca parses every icon and keeps only allowlisted elements and attributes; `<use>`, `<style>`,
 * `<image>` and `filter` are dropped. An icon that leans on them can look different in the tree
 * than it does in a browser, so this writes both versions side by side for review.
 *
 * Usage: node scripts/sanitized-preview.ts [outDir]
 */

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')

/** `out/shared/plugins/artifacts` in Orca 1.4.286. */
const ELEMENTS = new Set([
  'svg',
  'g',
  'path',
  'circle',
  'ellipse',
  'rect',
  'line',
  'polyline',
  'polygon',
  'title',
  'desc',
  'defs',
  'clipPath',
  'mask',
  'linearGradient',
  'radialGradient',
  'stop',
])

const DROPPED_WITH_CONTENT = new Set(['style', 'script', 'text', 'tspan', 'image', 'use'])

interface Sanitized {
  markup: string
  dropped: string[]
}

function sanitize(source: string): Sanitized {
  const dropped = new Set<string>()
  let markup = source

  for (const name of DROPPED_WITH_CONTENT) {
    const paired = new RegExp(`<${name}\\b[^>]*>[\\s\\S]*?</${name}>`, 'g')
    const selfClosing = new RegExp(`<${name}\\b[^>]*/>`, 'g')
    const before = markup
    markup = markup.replace(paired, '').replace(selfClosing, '')
    if (before !== markup) {
      dropped.add(name)
    }
  }

  markup = markup.replace(
    /<([A-Za-z][\w:-]*)((?:[^>"']|"[^"]*"|'[^']*')*)>/g,
    (_tag, name: string, rest: string) => {
      if (!ELEMENTS.has(name)) {
        dropped.add(name)
        return ''
      }
      const attributes = rest.replace(
        /(\s)([A-Za-z_:][\w:.-]*)(\s*=\s*)("[^"]*"|'[^']*'|[^\s"'>]+)/g,
        (attribute: string, _space: string, key: string) => {
          // `style` survives (the host allowlists it, and upstream inkscape exports colour through
          // it); `class` and a `filter` attribute do not.
          if (key === 'class' || key === 'filter') {
            dropped.add(key)
            return ''
          }
          return attribute
        },
      )
      return `<${name}${attributes}>`
    },
  )

  return { markup, dropped: [...dropped].toSorted() }
}

const sources = JSON.parse(readFileSync(join(ROOT, 'icons/vendor-sources.json'), 'utf8')) as {
  icons: { path: string; degraded?: boolean }[]
}

const out = resolve(process.argv[2] ?? join(ROOT, '.cache/sanitized'))
mkdirSync(out, { recursive: true })

const rows: string[] = []
let changed = 0
for (const icon of sources.icons) {
  const source = readFileSync(join(ROOT, icon.path), 'utf8')
  const { markup, dropped } = sanitize(source)
  if (dropped.length === 0) {
    continue
  }
  changed += 1
  const name = icon.path.slice(2)
  writeFileSync(join(out, name), markup)
  rows.push(
    `<tr><td><i style="background-image:url('${join(ROOT, icon.path)}')"></i></td>` +
      `<td><i style="background-image:url('${join(out, name)}')"></i></td>` +
      `<td>${name}</td><td>${dropped.join(', ')}</td></tr>`,
  )
}

const html = `<!doctype html><meta charset="utf-8"><title>Sanitized preview</title>
<style>
  body{background:#16181d;color:#d7dae0;font:13px ui-sans-serif,system-ui;padding:24px}
  table{border-collapse:collapse}
  td{padding:6px 12px;border-bottom:1px solid #2a2d34}
  i{display:block;width:64px;height:64px;background:center/contain no-repeat}
  th{text-align:left;color:#9aa3b2;font-weight:600;padding:6px 12px}
</style>
<table><thead><tr><th>Upstream</th><th>After Orca's sanitizer</th><th>File</th><th>Dropped</th></tr></thead>
<tbody>${rows.join('')}</tbody></table>`

writeFileSync(join(out, 'index.html'), html)
console.log(
  `[sanitize] ${changed} of ${sources.icons.length} icons lose something → ${join(out, 'index.html')}`,
)

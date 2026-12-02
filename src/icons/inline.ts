/**
 * Expand `<use>` references so an icon survives Orca's sanitizer.
 *
 * Orca keeps an allowlist of elements and drops everything else, including `<use>` and `<symbol>`.
 * A few upstream icons are built entirely from them (`cargo.svg` is a `<symbol>` plus twenty
 * `<use>` tiles), so they would render blank in the tree even though a browser draws them.
 * Inlining the reference at import time keeps the artwork and costs nothing at runtime.
 *
 * No SVG library expands `<use>` itself, so the substitution is written here — but the document is
 * parsed and re-serialized by `svgson` instead of by hand: an icon is XML, and a regex breaks on
 * the first attribute that contains `>` or a quote. Upstream icons are element-only and minified,
 * so the markup that comes back out is byte-identical apart from the inlined references.
 */

import { parseSync, stringify } from 'svgson'
import type { INode } from 'svgson'

const PRESENTATION = [
  'fill',
  'fill-opacity',
  'fill-rule',
  'stroke',
  'stroke-width',
  'stroke-opacity',
  'stroke-linecap',
  'stroke-linejoin',
  'opacity',
  'clip-path',
  'mask',
] as const

/** A symbol may reference another symbol; stop instead of looping when an icon references itself. */
const MAX_DEPTH = 6

const ELEMENT = 'element'

/** Each element carrying an `id`, so a reference can find its target. */
function collectIds(node: INode, ids: Map<string, INode>): void {
  if (node.type === ELEMENT && node.attributes.id !== undefined) {
    ids.set(node.attributes.id, node)
  }
  for (const child of node.children ?? []) {
    collectIds(child, ids)
  }
}

/**
 * `x`/`y` on a reference, the symbol's `viewBox` scale, and the `<use>`'s own transform.
 *
 * `transform="A B"` applies B first, which is the order the spec gives: the referenced content is
 * scaled out of its viewBox, moved by x/y, and then transformed with the reference's transform.
 */
function placement(from: INode, target: INode): string {
  const x = from.attributes.x ?? '0'
  const y = from.attributes.y ?? '0'
  const translate = x === '0' && y === '0' ? '' : `translate(${x} ${y})`

  let scale = ''
  const viewBox = target.attributes.viewBox
  const { width, height } = from.attributes
  if (viewBox !== undefined && width !== undefined && height !== undefined) {
    const [minX = '0', minY = '0', boxWidth, boxHeight] = viewBox.trim().split(/\s+/)
    const sx = Number(width) / Number(boxWidth)
    const sy = Number(height) / Number(boxHeight)
    const offset =
      minX === '0' && minY === '0' ? '' : `translate(${-Number(minX)} ${-Number(minY)})`
    if (sx !== 1 || sy !== 1) {
      scale = `${offset} scale(${sx} ${sy})`
    } else if (offset !== '') {
      scale = offset
    }
  }

  return [from.attributes.transform ?? '', scale, translate].filter((step) => step !== '').join(' ')
}

function expandChildren(node: INode, ids: ReadonlyMap<string, INode>, depth: number): INode[] {
  return (node.children ?? []).flatMap((child) => expand(child, ids, depth) ?? [])
}

/** The `<g>` that replaces a reference: the target's content, placed and restyled. */
function inlined(
  from: INode,
  target: INode,
  ids: ReadonlyMap<string, INode>,
  depth: number,
): INode {
  const attributes: Record<string, string> = {}
  const transform = placement(from, target)
  if (transform !== '') {
    attributes.transform = transform
  }
  for (const name of PRESENTATION) {
    const value = from.attributes[name]
    if (value !== undefined) {
      attributes[name] = value
    }
  }

  const content = { ...target.attributes }
  delete content.id
  // A `<symbol>` is not drawn itself, so only its content travels to the reference. Anything else
  // is copied as an element, without its `id`, so the document keeps no duplicate ids.
  const children =
    target.name === 'symbol'
      ? expandChildren(target, ids, depth + 1)
      : [
          {
            ...target,
            attributes: content,
            children: expandChildren(target, ids, depth + 1),
          },
        ]
  return { name: 'g', type: ELEMENT, value: '', attributes, children }
}

/** `null` drops the node: a `<symbol>` is a definition, and its content has been copied already. */
function expand(node: INode, ids: ReadonlyMap<string, INode>, depth: number): INode | null {
  if (node.type !== ELEMENT) {
    return node
  }
  if (node.name === 'symbol') {
    return null
  }
  if (node.name === 'use' && depth <= MAX_DEPTH) {
    const href = node.attributes.href ?? node.attributes['xlink:href']
    const target = href?.startsWith('#') ? ids.get(href.slice(1)) : undefined
    if (target !== undefined) {
      return inlined(node, target, ids, depth)
    }
  }
  return { ...node, children: expandChildren(node, ids, depth) }
}

export function inlineUse(source: string): string {
  if (!source.includes('<use')) {
    return source
  }
  const root = parseSync(source)
  const ids = new Map<string, INode>()
  collectIds(root, ids)
  const markup = stringify(expand(root, ids, 0) ?? root)
  return source.endsWith('\n') ? `${markup}\n` : markup
}

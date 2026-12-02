import { describe, expect, it } from 'vitest'

import { inlineUse } from '../src/icons/inline.ts'

const svg = (body: string): string =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">${body}</svg>`

describe('inlineUse', () => {
  it('leaves an icon without references alone', () => {
    const source = svg('<path fill="#f00" d="M0 0h32v32H0z"/>')
    expect(inlineUse(source)).toBe(source)
  })

  it('replaces a use with the path it points at', () => {
    const result = inlineUse(
      svg('<path id="a" fill="#f00" d="M0 0h4v4H0z"/><use href="#a" x="8" y="8"/>'),
    )
    expect(result).not.toContain('<use')
    expect(result).toContain('transform="translate(8 8)"')
    expect(result).toContain('<path fill="#f00" d="M0 0h4v4H0z"/>')
  })

  it('drops the id it copied, so the document has no duplicate ids', () => {
    const result = inlineUse(svg('<g id="a"><path d="M0 0h4v4H0z"/></g><use href="#a"/>'))
    expect(result.match(/id="a"/g)).toHaveLength(1)
  })

  it('carries presentation attributes onto the wrapper', () => {
    const result = inlineUse(
      svg('<path id="a" d="M0 0h4v4H0z"/><use href="#a" fill="url(#g)" opacity=".3"/>'),
    )
    expect(result).toContain('fill="url(#g)"')
    expect(result).toContain('opacity=".3"')
  })

  it('scales a symbol viewBox into the width and height of the use', () => {
    const result = inlineUse(
      svg(
        '<defs><symbol id="a" viewBox="0 0 10 10"><path d="M0 0h10v10H0z"/></symbol></defs>' +
          '<use href="#a" width="20" height="20"/>',
      ),
    )
    expect(result).toContain('scale(2 2)')
    expect(result).not.toContain('<symbol')
    expect(result).toContain('<path d="M0 0h10v10H0z"/>')
  })

  it('applies the use transform before the x/y translation', () => {
    const result = inlineUse(
      svg(
        '<path id="a" d="M0 0h4v4H0z"/><use href="#a" x="7" y="5" transform="matrix(2 0 0 2 0 0)"/>',
      ),
    )
    expect(result).toContain('transform="matrix(2 0 0 2 0 0) translate(7 5)"')
  })

  it('expands a reference to a reference', () => {
    const result = inlineUse(
      svg(
        '<defs><path id="a" d="M0 0h4v4H0z"/><g id="b"><use href="#a"/></g></defs><use href="#b"/>',
      ),
    )
    const rendered = result.replace(/<defs\b[\s\S]*?<\/defs>/g, '')
    expect(rendered).not.toContain('<use')
    expect(rendered.match(/<path d="M0 0h4v4H0z"\/>/g)).toHaveLength(1)
  })

  it('stops on a self-referencing icon instead of looping', () => {
    const source = svg('<g id="a"><use href="#a"/></g><use href="#a"/>')
    expect(() => inlineUse(source)).not.toThrow()
  })
})

import { describe, expect, it } from 'vitest'

import { basename, extensionCandidates } from '../src/core/normalize.ts'
import { createIconResolver, explainFileIcon, explainFolderIcon } from '../src/core/resolver.ts'
import type { IconTheme } from '../src/core/types.ts'

const theme: IconTheme = {
  icons: { file: 'i/file.svg', folder: 'i/folder.svg', 'folder-open': 'i/folder-open.svg' },
  fileNames: {
    'readme.md': 'i/readme.svg',
    dockerfile: 'i/docker.svg',
    '.gitignore': 'i/git.svg',
    'package.json': 'i/npm.svg',
  },
  fileExtensions: {
    ts: 'i/typescript.svg',
    'd.ts': 'i/typescript.svg',
    'test.ts': 'i/test.svg',
    'tar.gz': 'i/zip.svg',
    gz: 'i/zip.svg',
    json: 'i/json.svg',
  },
  folderNames: { src: 'i/folder-src.svg', '.git': 'i/folder-git.svg' },
  folderNamesExpanded: { src: 'i/folder-src-open.svg' },
}

describe('basename', () => {
  it('handles POSIX and Windows separators', () => {
    expect(basename('/home/me/app/index.ts')).toBe('index.ts')
    expect(basename('C:\\Users\\me\\app\\index.ts')).toBe('index.ts')
    expect(basename('index.ts')).toBe('index.ts')
    expect(basename('/home/me/app/')).toBe('')
  })
})

describe('extensionCandidates', () => {
  it('tries the longest suffix first', () => {
    expect(extensionCandidates('app.test.ts')).toEqual(['test.ts', 'ts'])
    expect(extensionCandidates('archive.tar.gz')).toEqual(['tar.gz', 'gz'])
  })

  it('gives a name without a dot no candidate', () => {
    expect(extensionCandidates('makefile')).toEqual([])
  })

  it('treats a dotfile as one suffix, exactly like the host', () => {
    // `.env`.split('.') is ['', 'env'], so the host does try `env`.
    expect(extensionCandidates('.env')).toEqual(['env'])
    expect(extensionCandidates('.gitignore')).toEqual(['gitignore'])
  })
})

describe('IconResolver', () => {
  const resolver = createIconResolver(theme)

  it('should resolve TypeScript files', () => {
    expect(resolver.resolveFileIcon('src/index.ts')).toEqual({
      icon: 'i/typescript.svg',
      match: { by: 'fileExtensions', key: 'ts' },
    })
  })

  it('should resolve JavaScript files to the default icon when unmapped', () => {
    expect(resolver.resolveFileIcon('src/index.js')).toEqual({
      icon: 'i/file.svg',
      match: { by: 'icons.file' },
    })
  })

  it('should resolve special filenames', () => {
    expect(resolver.resolveFileIcon('Dockerfile').match).toEqual({
      by: 'fileNames',
      key: 'dockerfile',
    })
    expect(resolver.resolveFileIcon('package.json').icon).toBe('i/npm.svg')
  })

  it('should resolve dotfiles', () => {
    expect(resolver.resolveFileIcon('/repo/.gitignore')).toEqual({
      icon: 'i/git.svg',
      match: { by: 'fileNames', key: '.gitignore' },
    })
  })

  it('should resolve multiple extensions with the longest suffix', () => {
    expect(resolver.resolveFileIcon('app.test.ts').icon).toBe('i/test.svg')
    expect(resolver.resolveFileIcon('types.d.ts').icon).toBe('i/typescript.svg')
    expect(resolver.resolveFileIcon('backup.tar.gz').icon).toBe('i/zip.svg')
    expect(resolver.resolveFileIcon('backup.gz').icon).toBe('i/zip.svg')
  })

  it('should resolve folder icons', () => {
    expect(resolver.resolveFolderIcon('src', false)).toEqual({
      icon: 'i/folder-src.svg',
      match: { by: 'folderNames', key: 'src' },
    })
    expect(resolver.resolveFolderIcon('.git', false).icon).toBe('i/folder-git.svg')
    expect(resolver.resolveFolderIcon('unknown', false)).toEqual({
      icon: 'i/folder.svg',
      match: { by: 'icons.folder' },
    })
  })

  it('should resolve expanded folder icons', () => {
    expect(resolver.resolveFolderIcon('src', true).icon).toBe('i/folder-src-open.svg')
    // A named folder without an expanded variant falls through to the open slot.
    expect(resolver.resolveFolderIcon('.git', true)).toEqual({
      icon: 'i/folder-open.svg',
      match: { by: 'icons.folder-open' },
    })
    expect(resolver.resolveFolderIcon('unknown', true).icon).toBe('i/folder-open.svg')
  })

  it('should fallback for unknown files', () => {
    expect(resolver.resolveFileIcon('mystery.qqq')).toEqual({
      icon: 'i/file.svg',
      match: { by: 'icons.file' },
    })
  })

  it('should handle case-insensitive filenames', () => {
    expect(resolver.resolveFileIcon('README.MD').icon).toBe('i/readme.svg')
    expect(resolver.resolveFileIcon('Src/Index.TS').icon).toBe('i/typescript.svg')
    expect(resolver.resolveFolderIcon('SRC', false).icon).toBe('i/folder-src.svg')
  })

  it('should handle files without extensions', () => {
    expect(resolver.resolveFileIcon('Makefile')).toEqual({
      icon: 'i/file.svg',
      match: { by: 'icons.file' },
    })
    expect(resolver.resolveFileIcon('Dockerfile').match).toEqual({
      by: 'fileNames',
      key: 'dockerfile',
    })
  })

  it('returns no icon when the theme has no default', () => {
    const bare: IconTheme = {
      icons: {},
      fileNames: {},
      fileExtensions: {},
      folderNames: {},
      folderNamesExpanded: {},
    }
    expect(explainFileIcon(bare, 'index.ts').icon).toBeNull()
    expect(explainFolderIcon(bare, 'src', true).icon).toBeNull()
  })

  it('does not read inherited object properties', () => {
    // `constructor` and `__proto__` are legal file names; a plain object lookup must not match them.
    expect(explainFileIcon(theme, 'constructor').match.by).toBe('icons.file')
    expect(explainFileIcon(theme, '__proto__').match.by).toBe('icons.file')
  })
})

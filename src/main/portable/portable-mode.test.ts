import { describe, expect, it } from 'vitest'
import { resolvePortableLayout } from './portable-mode'

const exe = 'C:\\Users\\Édgar\\Mis Programas\\Orca Ñ\\Orca.exe'
const flag = 'C:\\Users\\Édgar\\Mis Programas\\Orca Ñ\\portable.flag'

describe('resolvePortableLayout', () => {
  it('lays out data next to Orca.exe when the flag exists', () => {
    expect(
      resolvePortableLayout({
        platform: 'win32',
        isPackaged: true,
        execPath: exe,
        fileExists: (path) => path === flag
      })
    ).toEqual({
      rootDir: 'C:\\Users\\Édgar\\Mis Programas\\Orca Ñ',
      dataDir: 'C:\\Users\\Édgar\\Mis Programas\\Orca Ñ\\data',
      orcaHomeDir: 'C:\\Users\\Édgar\\Mis Programas\\Orca Ñ\\data\\orca-home'
    })
  })

  it.each([
    ['no flag', { platform: 'win32', isPackaged: true, fileExists: () => false }],
    ['not Windows', { platform: 'darwin', isPackaged: true, fileExists: () => true }],
    ['unpackaged', { platform: 'win32', isPackaged: false, fileExists: () => true }]
  ] as const)('is not portable with %s', (_label, input) => {
    expect(resolvePortableLayout({ ...input, execPath: exe })).toBeNull()
  })
})

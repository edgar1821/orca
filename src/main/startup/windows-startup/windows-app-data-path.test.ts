import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import type { PortableLayout } from '../../portable/portable-mode'
import { ensureWindowsAppDataPath, type WindowsAppDataPathHost } from './windows-app-data-path'

function fakeHost(explicitUserDataDir: boolean) {
  const userDataWrites: string[] = []
  const host: WindowsAppDataPathHost = {
    getPath: () => 'C:\\Users\\e\\AppData\\Roaming',
    setPath: (name, value) => {
      if (name === 'userData') {
        userDataWrites.push(value)
      }
    },
    getName: () => 'Orca',
    commandLine: { hasSwitch: (name) => explicitUserDataDir && name === 'user-data-dir' }
  }
  return { host, userDataWrites }
}

let root: string | null = null

function portableLayout(): PortableLayout {
  root = mkdtempSync(join(tmpdir(), 'orca-portable-'))
  return {
    rootDir: root,
    dataDir: join(root, 'data'),
    orcaHomeDir: join(root, 'data', 'orca-home')
  }
}

afterEach(() => {
  if (root) {
    rmSync(root, { recursive: true, force: true })
    root = null
  }
})

describe('ensureWindowsAppDataPath in portable mode', () => {
  it('puts userData in the portable data folder', () => {
    const layout = portableLayout()
    const { host, userDataWrites } = fakeHost(false)
    ensureWindowsAppDataPath(host, {}, 'win32', layout)
    expect(userDataWrites).toEqual([layout.dataDir])
    expect(existsSync(layout.dataDir)).toBe(true)
  })

  it('keeps an explicit --user-data-dir over the portable flag', () => {
    const { host, userDataWrites } = fakeHost(true)
    ensureWindowsAppDataPath(host, {}, 'win32', portableLayout())
    expect(userDataWrites).toEqual([])
  })
})

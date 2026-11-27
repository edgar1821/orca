import { existsSync } from 'node:fs'
import { win32 } from 'node:path'
import { app } from 'electron'

export const PORTABLE_FLAG_FILE = 'portable.flag'

export type PortableLayout = { rootDir: string; dataDir: string; orcaHomeDir: string }

export function resolvePortableLayout(input: {
  platform: NodeJS.Platform
  isPackaged: boolean
  execPath: string
  fileExists: (path: string) => boolean
}): PortableLayout | null {
  if (input.platform !== 'win32' || !input.isPackaged) {
    return null
  }
  const rootDir = win32.dirname(input.execPath)
  if (!input.fileExists(win32.join(rootDir, PORTABLE_FLAG_FILE))) {
    return null
  }
  const dataDir = win32.join(rootDir, 'data')
  return { rootDir, dataDir, orcaHomeDir: win32.join(dataDir, 'orca-home') }
}

let detectedLayout: PortableLayout | null = null

/** Probes once at startup so later readers never touch the disk. */
export function detectPortableLayout(): PortableLayout | null {
  detectedLayout = resolvePortableLayout({
    platform: process.platform,
    isPackaged: Boolean(app?.isPackaged),
    execPath: process.execPath,
    fileExists: existsSync
  })
  return detectedLayout
}

export function getPortableLayout(): PortableLayout | null {
  return detectedLayout
}

export function isPortableMode(): boolean {
  return getPortableLayout() !== null
}

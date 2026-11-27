import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { setMainHttpClient } from '../network/http-client'
import { PortableReleaseUpdater } from './portable-release-updater'

const ZIP = Buffer.from('new portable build')
const RELEASE_COMMIT = 'b'.repeat(40)
let root = ''

function makeLayout(): { rootDir: string; dataDir: string; orcaHomeDir: string } {
  root = mkdtempSync(join(tmpdir(), 'orca-portable-updater-'))
  const dataDir = join(root, 'data')
  mkdirSync(join(dataDir, 'updates'), { recursive: true })
  writeFileSync(
    join(root, 'portable-build.json'),
    JSON.stringify({
      repository: 'edgar1821/orca',
      tag: 'portable-1.4.214-7',
      build: 7,
      commit: 'a'.repeat(40)
    })
  )
  return { rootDir: root, dataDir, orcaHomeDir: join(dataDir, 'orca-home') }
}

function serveRelease(downloadFailures: number): void {
  let failuresLeft = downloadFailures
  setMainHttpClient({
    proxySession: () => null,
    fetch: async (url: string) => {
      if (url.endsWith('/releases/latest')) {
        return Response.json({
          tag_name: 'portable-1.4.214-8',
          html_url: 'https://github.com/edgar1821/orca/releases/tag/portable-1.4.214-8',
          assets: [
            {
              name: 'Orca-Portable-1.4.214-win-x64.zip',
              browser_download_url: 'https://download.test/z.zip',
              size: ZIP.length,
              digest: `sha256:${createHash('sha256').update(ZIP).digest('hex')}`
            }
          ]
        })
      }
      if (url.includes('/commits/')) {
        return Response.json({ sha: RELEASE_COMMIT })
      }
      if (failuresLeft > 0) {
        failuresLeft -= 1
        return new Response('unavailable', { status: 503 })
      }
      return new Response(ZIP, { headers: { 'content-length': String(ZIP.length) } })
    }
  })
}

afterEach(() => {
  setMainHttpClient(null)
  rmSync(root, { recursive: true, force: true })
})

describe('PortableReleaseUpdater', () => {
  it('retries a failed download from the error state', async () => {
    serveRelease(1)
    const updater = await PortableReleaseUpdater.create(makeLayout())
    updater!.start({ getMainWindow: () => null, getAutomaticUpdates: () => true })
    updater!.check(true)
    await vi.waitFor(() => expect(updater!.getStatus().state).toBe('error'))
    updater!.download()
    await vi.waitFor(() =>
      expect(updater!.getStatus()).toMatchObject({
        state: 'downloaded',
        version: 'portable-1.4.214-8'
      })
    )
  })

  it('removes a staging folder the install script could not delete', async () => {
    const layout = makeLayout()
    const staging = join(layout.dataDir, 'updates', 'staging', 'Orca-Portable')
    mkdirSync(staging, { recursive: true })
    writeFileSync(join(staging, 'Orca.exe'), 'leftover')
    serveRelease(0)
    const updater = await PortableReleaseUpdater.create(layout)
    updater!.start({ getMainWindow: () => null, getAutomaticUpdates: () => false })
    updater!.check(true)
    await vi.waitFor(() => expect(updater!.getStatus().state).toBe('available'))
    expect(existsSync(join(layout.dataDir, 'updates', 'staging'))).toBe(false)
  })

  it('reports a failed install against the version it tried to install', async () => {
    const layout = makeLayout()
    writeFileSync(join(layout.dataDir, 'updates', 'portable-1.4.214-8.zip'), ZIP)
    writeFileSync(
      join(layout.dataDir, 'updates', 'last-install-error.txt'),
      'Close these programs and try again: busy-tool.exe'
    )
    serveRelease(0)
    const updater = await PortableReleaseUpdater.create(layout)
    updater!.start({ getMainWindow: () => null, getAutomaticUpdates: () => true })
    await vi.waitFor(() =>
      expect(updater!.getStatus()).toMatchObject({
        state: 'error',
        failurePhase: 'install',
        version: 'portable-1.4.214-8',
        message: 'Close these programs and try again: busy-tool.exe'
      })
    )
  })
})

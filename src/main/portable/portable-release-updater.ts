import { mkdir, readdir, readFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { app, type BrowserWindow } from 'electron'
import type { UpdateStatus } from '../../shared/updater/update-status-types'
import { isPlainObject } from '../agent-hooks/installation/configuration/hooks-json-read'
import { getMainHttpClient } from '../network/http-client'
import { readPortableBuildManifest, type PortableBuildManifest } from './portable-build-manifest'
import type { PortableLayout } from './portable-mode'
import { selectPortableReleaseOffer, type PortableReleaseOffer } from './portable-release-selection'
import { downloadPortableUpdate, sha256OfFile } from './portable-update-download'
import {
  launchPortableInstall,
  PORTABLE_INSTALL_ERROR_FILE
} from './portable-update-install-script'

const FIRST_CHECK_DELAY_MS = 60_000
const CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000
const GITHUB_HEADERS = {
  Accept: 'application/vnd.github+json',
  'User-Agent': 'orca-portable-updater'
}

type StartOptions = {
  getMainWindow: () => BrowserWindow | null
  getAutomaticUpdates: () => boolean
}

/** Updates a portable build from its own repository's GitHub releases instead of stablyai's feed. */
export class PortableReleaseUpdater {
  private status: UpdateStatus = { state: 'idle' }
  private offer: PortableReleaseOffer | null = null
  private options: StartOptions | null = null
  private timer: NodeJS.Timeout | null = null
  private busy = false
  private quittingForUpdate = false

  private constructor(
    private readonly layout: PortableLayout,
    private readonly installed: PortableBuildManifest
  ) {}

  static async create(layout: PortableLayout): Promise<PortableReleaseUpdater | null> {
    const manifest = await readPortableBuildManifest(layout.rootDir)
    return manifest ? new PortableReleaseUpdater(layout, manifest) : null
  }

  private get updatesDir(): string {
    return join(this.layout.dataDir, 'updates')
  }

  private zipPathFor(offer: PortableReleaseOffer): string {
    return join(this.updatesDir, `${offer.tag}.zip`)
  }

  getInstalledTag(): string {
    return this.installed.tag
  }

  getStatus(): UpdateStatus {
    return this.status
  }

  isQuittingForUpdate(): boolean {
    return this.quittingForUpdate
  }

  start(options: StartOptions): void {
    this.options = options
    void this.reportLastInstallError()
    this.schedule(FIRST_CHECK_DELAY_MS)
  }

  private schedule(delayMs: number): void {
    if (this.timer) {
      clearTimeout(this.timer)
    }
    this.timer = setTimeout(() => {
      this.check(false)
      this.schedule(CHECK_INTERVAL_MS)
    }, delayMs)
    this.timer.unref()
  }

  private send(status: UpdateStatus): void {
    if (JSON.stringify(status) === JSON.stringify(this.status)) {
      return
    }
    this.status = status
    const win = this.options?.getMainWindow()
    if (!win || win.isDestroyed() || win.webContents.isDestroyed()) {
      return
    }
    win.webContents.send('updater:status', status)
  }

  private async reportLastInstallError(): Promise<void> {
    const errorPath = join(this.updatesDir, PORTABLE_INSTALL_ERROR_FILE)
    try {
      const message = (await readFile(errorPath, 'utf8')).trim()
      await rm(errorPath, { force: true })
      this.send({ state: 'error', message, failurePhase: 'install' })
    } catch {
      // No error file: the last install, if any, succeeded.
    }
  }

  private async fetchJson(path: string): Promise<unknown> {
    const url = `https://api.github.com/repos/${this.installed.repository}${path}`
    const response = await getMainHttpClient().fetch(url, { headers: GITHUB_HEADERS })
    if (!response.ok) {
      throw new Error(`GitHub answered HTTP ${response.status}.`)
    }
    return await response.json()
  }

  private async findOffer(): Promise<PortableReleaseOffer | null> {
    const release = await this.fetchJson('/releases/latest')
    const tag = isPlainObject(release) ? release.tag_name : null
    if (typeof tag !== 'string' || !tag.startsWith('portable-')) {
      return null
    }
    const commit = await this.fetchJson(`/commits/${encodeURIComponent(tag)}`)
    const sha = isPlainObject(commit) ? commit.sha : null
    return selectPortableReleaseOffer(release, this.installed, typeof sha === 'string' ? sha : null)
  }

  /** Background checks stay silent on network or rate-limit failures; manual ones report them. */
  check(userInitiated: boolean): void {
    if (this.busy || this.quittingForUpdate) {
      return
    }
    this.busy = true
    const previous = this.status
    this.send({ state: 'checking', userInitiated })
    void this.runCheck(userInitiated, previous).finally(() => {
      this.busy = false
    })
  }

  private async runCheck(userInitiated: boolean, previous: UpdateStatus): Promise<void> {
    let offer: PortableReleaseOffer | null
    try {
      offer = await this.findOffer()
    } catch {
      this.send(
        userInitiated
          ? { state: 'error', message: 'Could not check for portable updates.', userInitiated }
          : previous
      )
      return
    }
    await this.removeStaleDownloads(offer)
    this.offer = offer
    if (!offer) {
      this.send({ state: 'not-available', userInitiated })
      return
    }
    if ((await sha256OfFile(this.zipPathFor(offer))) === offer.sha256) {
      this.sendDownloaded(offer)
      return
    }
    const automaticDownload = this.options?.getAutomaticUpdates() ?? true
    this.send({
      state: 'available',
      version: offer.tag,
      releaseUrl: offer.releaseUrl,
      changelog: null,
      ...(automaticDownload ? { automaticDownload: true } : {})
    })
    if (automaticDownload) {
      await this.runDownload(offer)
    }
  }

  private async removeStaleDownloads(offer: PortableReleaseOffer | null): Promise<void> {
    const keep = offer ? `${offer.tag}.zip` : null
    const entries = await readdir(this.updatesDir).catch(() => [])
    await Promise.all(
      entries
        .filter((name) => name !== keep && (name.endsWith('.zip') || name.endsWith('.partial')))
        .map((name) => rm(join(this.updatesDir, name), { force: true }))
    )
  }

  private sendDownloaded(offer: PortableReleaseOffer): void {
    this.send({
      state: 'downloaded',
      version: offer.tag,
      releaseUrl: offer.releaseUrl,
      ...(this.options?.getAutomaticUpdates() !== false ? { automaticDownload: true } : {})
    })
  }

  download(): void {
    const offer = this.offer
    if (!offer || this.busy || this.status.state !== 'available') {
      return
    }
    this.busy = true
    void this.runDownload(offer).finally(() => {
      this.busy = false
    })
  }

  private async runDownload(offer: PortableReleaseOffer): Promise<void> {
    let lastPercent = -1
    this.send({ state: 'downloading', percent: 0, version: offer.tag })
    try {
      await mkdir(this.updatesDir, { recursive: true })
      await downloadPortableUpdate(offer, this.zipPathFor(offer), (percent) => {
        if (percent !== lastPercent) {
          lastPercent = percent
          this.send({ state: 'downloading', percent, version: offer.tag })
        }
      })
      this.sendDownloaded(offer)
    } catch (error) {
      this.send({
        state: 'error',
        failurePhase: 'download',
        retryable: true,
        version: offer.tag,
        message: error instanceof Error ? error.message : String(error)
      })
    }
  }

  dismissAvailableUpdate(): void {
    if (this.status.state === 'available') {
      this.send({ state: 'idle' })
    }
  }

  quitAndInstall(): void {
    const offer = this.offer
    if (!offer || this.status.state !== 'downloaded' || this.quittingForUpdate) {
      return
    }
    this.quittingForUpdate = true
    this.send({ ...this.status, installing: true })
    void launchPortableInstall({
      mainPid: process.pid,
      rootDir: this.layout.rootDir,
      dataDir: this.layout.dataDir,
      zipPath: this.zipPathFor(offer),
      exePath: process.execPath
    }).then(
      () => app.quit(),
      (error: unknown) => {
        this.quittingForUpdate = false
        this.send({
          state: 'error',
          failurePhase: 'install',
          version: offer.tag,
          message: error instanceof Error ? error.message : String(error)
        })
      }
    )
  }
}

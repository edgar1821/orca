import type { BrowserWindow } from 'electron'
import type {
  LinuxPackageInstallInstructions,
  UpdateCheckOptions,
  UpdateStatus
} from '../../shared/updater/update-status-types'
import type {
  RemoteServerUpdateInstallResult,
  RemoteServerUpdaterSnapshot,
  RemoteServerUpdateSupport
} from '../../shared/remote-runtime/host-catalog/remote-server-update'
import type { ReleaseBuild, ReleaseChannel } from '../../shared/updater/release-channel'
import type { ReleaseBuildListOptions } from './releases/updater-release-build-cache'
import { UpdaterSetup, type UpdaterSetupOptions } from './lifecycle/updater-setup'
import type { UpdateInstallMode } from './lifecycle/updater-state'
import { setDesktopReportUpdateStatus } from '../orca-profiles/cloud-auth/desktop-client-report'
import { getPortableLayout, isPortableMode } from '../portable/portable-mode'
import { PortableReleaseUpdater } from '../portable/portable-release-updater'

const updater = new UpdaterSetup()
// Portable builds with a release manifest update from their fork's releases instead of stablyai's feed.
let portable: PortableReleaseUpdater | null = null
let portableSetupStarted = false
setDesktopReportUpdateStatus(() => getUpdateStatus())

export function getPortableBuildTag(): string | null {
  return portable?.getInstalledTag() ?? null
}

export function resolveUpdateInstallMode(isServeMode: boolean): UpdateInstallMode {
  return updater.resolveUpdateInstallMode(isServeMode)
}

export function getUpdateStatus(): UpdateStatus {
  return portable ? portable.getStatus() : updater.getUpdateStatus()
}

export function getRemoteServerUpdateSupport(): RemoteServerUpdateSupport {
  return updater.getRemoteServerUpdateSupport()
}

export function getRemoteServerUpdaterSnapshot(runtimeId: string): RemoteServerUpdaterSnapshot {
  return updater.getRemoteServerUpdaterSnapshot(runtimeId)
}

export function checkForRemoteServerUpdate(
  runtimeId: string,
  options?: UpdateCheckOptions
): RemoteServerUpdaterSnapshot {
  return updater.checkForRemoteServerUpdate(runtimeId, options)
}

export function downloadRemoteServerUpdate(runtimeId: string): RemoteServerUpdaterSnapshot {
  return updater.downloadRemoteServerUpdate(runtimeId)
}

export function installRemoteServerUpdate(runtimeId: string): RemoteServerUpdateInstallResult {
  return updater.installRemoteServerUpdate(runtimeId)
}

export function checkForUpdates(): void {
  if (portable) {
    portable.check(false)
    return
  }
  updater.checkForUpdates()
}

export function checkForUpdatesFromMenu(options?: UpdateCheckOptions): void {
  if (portable) {
    portable.check(true)
    return
  }
  updater.checkForUpdatesFromMenu(options)
}

export function applyAutomaticUpdatesSetting(enabled: boolean | undefined): void {
  if (enabled === true) {
    updater.applyAutomaticUpdatesSetting()
  }
}

export function downloadUpdate(): void {
  if (portable) {
    portable.download()
    return
  }
  updater.downloadUpdate()
}

export function quitAndInstall(): void {
  if (portable) {
    portable.quitAndInstall()
    return
  }
  updater.quitAndInstall()
}

export function snoozeRequiredUpdate(): Promise<void> {
  return updater.snoozeRequiredUpdate()
}

export function isQuittingForUpdate(): boolean {
  return portable?.isQuittingForUpdate() ?? updater.isQuittingForUpdate()
}

export function isNativeUpdateInstallUnderWay(): boolean {
  return updater.isNativeUpdateInstallUnderWay()
}

export function applyTeamPolicyBeforeQuit(): void {
  updater.applyTeamPolicyBeforeQuit()
}

export async function getLinuxPackageInstallInstructions(): Promise<LinuxPackageInstallInstructions> {
  return updater.getLinuxPackageInstallInstructions()
}

export async function showLinuxPackage(): Promise<void> {
  return updater.showLinuxPackage()
}

export async function listAvailableReleaseBuilds(
  channel: ReleaseChannel,
  options?: ReleaseBuildListOptions
): Promise<ReleaseBuild[]> {
  return updater.listAvailableReleaseBuilds(channel, options)
}

export function dismissNudge(): void {
  if (!portable) {
    updater.dismissNudge()
  }
}

export function dismissAvailableUpdate(): void {
  if (portable) {
    portable.dismissAvailableUpdate()
    return
  }
  updater.dismissAvailableUpdate()
}

export function setupAutoUpdater(
  mainWindow: BrowserWindow | null,
  opts?: UpdaterSetupOptions
): void {
  updater.setupAutoUpdater(mainWindow, opts)
  const layout = getPortableLayout()
  if (!isPortableMode() || !layout || portableSetupStarted) {
    return
  }
  portableSetupStarted = true
  void PortableReleaseUpdater.create(layout).then((created) => {
    portable = created
    created?.start({
      getMainWindow: opts?.getMainWindow ?? (() => mainWindow),
      getAutomaticUpdates: opts?.getAutomaticUpdates ?? (() => true),
      // Same pre-restart checkpoint (store flush, auth state) the stock updater runs.
      onBeforeQuit: opts?.onBeforeQuit
    })
  })
}

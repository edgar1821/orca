import { app } from 'electron'
import { isPortableMode } from '../portable/portable-mode'

/** Portable builds update by being rebuilt from the fork, never through the app updater. */
export function isUpdatableBuild(): boolean {
  return app.isPackaged && !isPortableMode()
}

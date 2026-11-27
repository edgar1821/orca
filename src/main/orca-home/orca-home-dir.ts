import { homedir } from 'node:os'
import { join } from 'node:path'
import type { PortableLayout } from '../portable/portable-mode'

export const ORCA_HOME_DIR_ENV = 'ORCA_HOME_DIR'

/** Orca's per-user folder (`~/.orca`), or the portable one inherited through the environment. */
export function orcaHomeDir(home: string = homedir()): string {
  const override = process.env[ORCA_HOME_DIR_ENV]?.trim()
  return override || join(home, '.orca')
}

export function applyOrcaHomeDirEnv(env: NodeJS.ProcessEnv, portable: PortableLayout | null): void {
  if (portable) {
    env[ORCA_HOME_DIR_ENV] = portable.orcaHomeDir
  } else {
    // An installed Orca started from a portable Orca terminal must not adopt its folder.
    delete env[ORCA_HOME_DIR_ENV]
  }
}

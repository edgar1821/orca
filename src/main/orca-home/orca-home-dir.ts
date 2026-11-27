import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import type { PortableLayout } from '../portable/portable-mode'

export const ORCA_HOME_DIR_ENV = 'ORCA_HOME_DIR'

function isUserHome(home: string): boolean {
  const comparable = (path: string) =>
    process.platform === 'win32' ? resolve(path).toLowerCase() : resolve(path)
  return comparable(home) === comparable(homedir())
}

/** Orca's per-user folder (`~/.orca`), or the portable one inherited through the environment. */
export function orcaHomeDir(home?: string): string {
  const override = process.env[ORCA_HOME_DIR_ENV]?.trim()
  // Callers that pass their own root (per-Codex-home locks) keep it; only the user's home moves.
  if (override && (home === undefined || isUserHome(home))) {
    return override
  }
  return join(home ?? homedir(), '.orca')
}

export function applyOrcaHomeDirEnv(env: NodeJS.ProcessEnv, portable: PortableLayout | null): void {
  if (portable) {
    env[ORCA_HOME_DIR_ENV] = portable.orcaHomeDir
  } else {
    // An installed Orca started from a portable Orca terminal must not adopt its folder.
    delete env[ORCA_HOME_DIR_ENV]
  }
}

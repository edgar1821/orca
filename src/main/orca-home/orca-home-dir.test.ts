import { homedir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { applyOrcaHomeDirEnv, orcaHomeDir } from './orca-home-dir'

const inherited = process.env.ORCA_HOME_DIR

afterEach(() => {
  if (inherited === undefined) {
    delete process.env.ORCA_HOME_DIR
  } else {
    process.env.ORCA_HOME_DIR = inherited
  }
})

describe('orcaHomeDir', () => {
  it('prefers the inherited portable root over the home folder', () => {
    process.env.ORCA_HOME_DIR = 'D:\\Orca\\data\\orca-home'
    expect(orcaHomeDir()).toBe('D:\\Orca\\data\\orca-home')
    expect(orcaHomeDir(homedir())).toBe('D:\\Orca\\data\\orca-home')
  })

  it('keeps a caller-supplied root that is not the user home', () => {
    process.env.ORCA_HOME_DIR = 'D:\\Orca\\data\\orca-home'
    const lockRoot = join(homedir(), 'AppData', 'codex-state-db-backfill-locks', 'abc')
    expect(orcaHomeDir(lockRoot)).toBe(join(lockRoot, '.orca'))
  })

  it('falls back to ~/.orca', () => {
    delete process.env.ORCA_HOME_DIR
    expect(orcaHomeDir('/home/e')).toBe(join('/home/e', '.orca'))
  })
})

describe('applyOrcaHomeDirEnv', () => {
  it('drops a root inherited from a portable Orca when this one is not portable', () => {
    const env: NodeJS.ProcessEnv = { ORCA_HOME_DIR: 'D:\\Orca\\data\\orca-home' }
    applyOrcaHomeDirEnv(env, null)
    expect(env.ORCA_HOME_DIR).toBeUndefined()
  })

  it('exports the portable root for child processes', () => {
    const env: NodeJS.ProcessEnv = {}
    applyOrcaHomeDirEnv(env, {
      rootDir: 'D:\\O',
      dataDir: 'D:\\O\\data',
      orcaHomeDir: 'D:\\O\\data\\orca-home'
    })
    expect(env.ORCA_HOME_DIR).toBe('D:\\O\\data\\orca-home')
  })
})

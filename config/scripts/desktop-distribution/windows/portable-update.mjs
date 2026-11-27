#!/usr/bin/env node
// Merges stablyai/orca into this fork's main and rebuilds the portable zip.
import { execFileSync, spawnSync } from 'node:child_process'
import { resolve } from 'node:path'

const root = resolve(import.meta.dirname, '../../../..')
const UPSTREAM_URL = 'https://github.com/stablyai/orca.git'
// Local ~/.orca joins that intentionally stay (remote, WSL, uninstall or profile-aware homes).
const ALLOWED_ORCA_HOME_JOINS = [
  'src/main/orca-home/orca-home-dir.ts',
  'src/main/uninstall/orca-uninstall-cleanup.ts',
  'src/main/bots/bot-home.ts',
  'src/main/orcad/host-runtime/orcad-app-paths.ts'
]

function git(...args) {
  return execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim()
}

function run(command, args) {
  const result = spawnSync(command, args, { cwd: root, stdio: 'inherit', shell: true })
  if (result.status !== 0) {
    process.exit(result.status ?? 1)
  }
}

if (git('status', '--porcelain')) {
  console.error('portable:update: commit or stash your changes first.')
  process.exit(1)
}
if (git('rev-parse', '--abbrev-ref', 'HEAD') !== 'main') {
  console.error('portable:update: switch to main first (git switch main).')
  process.exit(1)
}

if (!git('remote').split('\n').includes('upstream')) {
  git('remote', 'add', 'upstream', UPSTREAM_URL)
}
git('fetch', 'upstream')
const merge = spawnSync('git', ['merge', 'upstream/main', '--no-edit'], {
  cwd: root,
  stdio: 'inherit'
})
if (merge.status !== 0) {
  console.error(
    '\nHay conflictos con stablyai: resuélvelos, haz commit y vuelve a correr pnpm portable:update.'
  )
  process.exit(1)
}

run('pnpm', ['install', '--frozen-lockfile'])

const grep = spawnSync(
  'git',
  ['grep', '-lE', "join\\((homedir\\(\\)|home|homePath), '\\.orca'", '--', 'src/main'],
  {
    cwd: root,
    encoding: 'utf8'
  }
)
const newJoins = (grep.stdout ?? '')
  .split('\n')
  .filter((file) => file && !file.endsWith('.test.ts') && !ALLOWED_ORCA_HOME_JOINS.includes(file))
if (newJoins.length > 0) {
  console.warn(
    `\nAviso: estos archivos nuevos guardan datos en ~/.orca en vez de usar orcaHomeDir():\n  ${newJoins.join('\n  ')}\n`
  )
}
const protocol = spawnSync('git', ['grep', '-l', 'setAsDefaultProtocolClient', '--', 'src/main'], {
  cwd: root,
  encoding: 'utf8'
})
const protocolFiles = (protocol.stdout ?? '')
  .split('\n')
  .filter(
    (file) =>
      file &&
      !file.endsWith('.test.ts') &&
      file !== 'src/main/startup/open-routing/orca-protocol-registration.ts'
  )
if (protocolFiles.length > 0) {
  console.warn(`\nAviso: nuevo registro de protocolo en:\n  ${protocolFiles.join('\n  ')}\n`)
}

run('pnpm', ['build:win:portable'])
console.log('\nListo. Sube los cambios con: git push origin main')

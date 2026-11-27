#!/usr/bin/env node
// Packages win-unpacked as a portable folder (portable.flag keeps data in .\data) and zips it.
import { execFileSync } from 'node:child_process'
import { cpSync, existsSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

const PORTABLE_FOLDER = 'Orca-Portable'
const PORTABLE_FLAG = 'portable.flag'

if (process.platform !== 'win32') {
  console.error('build-win-portable: run this on Windows.')
  process.exit(1)
}

const root = resolve(import.meta.dirname, '../../../..')
const dist = join(root, 'dist')
const { version } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))

execFileSync(
  process.execPath,
  [
    join(root, 'node_modules', 'electron-builder', 'cli.js'),
    '--config',
    'config/electron-builder.config.cjs',
    '--win',
    'dir',
    '--x64',
    '--publish',
    'never'
  ],
  { cwd: root, stdio: 'inherit' }
)

const unpacked = join(dist, 'win-unpacked')
if (!existsSync(join(unpacked, 'Orca.exe'))) {
  console.error(`build-win-portable: ${unpacked}\\Orca.exe was not produced.`)
  process.exit(1)
}

const portableDir = join(dist, PORTABLE_FOLDER)
rmSync(portableDir, { recursive: true, force: true })
cpSync(unpacked, portableDir, { recursive: true })
writeFileSync(
  join(portableDir, PORTABLE_FLAG),
  'Orca keeps its data in .\\data next to Orca.exe while this file exists.\r\n'
)

// Only release builds get an identity; without it the app never self-updates.
const identity = {
  repository: process.env.PORTABLE_BUILD_REPOSITORY,
  tag: process.env.PORTABLE_BUILD_TAG,
  build: Number(process.env.PORTABLE_BUILD_NUMBER),
  commit: process.env.PORTABLE_BUILD_COMMIT
}
if (identity.repository && identity.tag && identity.build > 0 && identity.commit) {
  writeFileSync(join(portableDir, 'portable-build.json'), `${JSON.stringify(identity, null, 2)}\n`)
  console.log(`Portable build identity: ${identity.tag} (${identity.commit})`)
}

const zipPath = join(dist, `${PORTABLE_FOLDER}-${version}-win-x64.zip`)
rmSync(zipPath, { force: true })
// Windows 10+ ships bsdtar, which writes zip archives with -a.
const tar = join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe')
execFileSync(tar, ['-a', '-c', '-f', zipPath, '-C', dist, PORTABLE_FOLDER], { stdio: 'inherit' })

const sizeMb = (statSync(zipPath).size / 1024 / 1024).toFixed(0)
console.log(`Portable folder: ${portableDir}`)
console.log(`Portable zip: ${zipPath} (${sizeMb} MB)`)

import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { isPlainObject } from '../agent-hooks/installation/configuration/hooks-json-read'

export const PORTABLE_BUILD_MANIFEST_FILE = 'portable-build.json'

/** Written by the fork's release workflow next to Orca.exe; local builds have none. */
export type PortableBuildManifest = {
  repository: string
  tag: string
  build: number
  commit: string
}

const REPOSITORY = /^[\w.-]+\/[\w.-]+$/
export const COMMIT_SHA = /^[0-9a-f]{40}$/

export function parsePortableBuildManifest(raw: unknown): PortableBuildManifest | null {
  if (!isPlainObject(raw)) {
    return null
  }
  const { repository, tag, build, commit } = raw
  if (
    typeof repository !== 'string' ||
    !REPOSITORY.test(repository) ||
    typeof tag !== 'string' ||
    tag.length === 0 ||
    typeof build !== 'number' ||
    !Number.isInteger(build) ||
    build <= 0 ||
    typeof commit !== 'string' ||
    !COMMIT_SHA.test(commit)
  ) {
    return null
  }
  return { repository, tag, build, commit }
}

export async function readPortableBuildManifest(
  rootDir: string
): Promise<PortableBuildManifest | null> {
  try {
    const text = await readFile(join(rootDir, PORTABLE_BUILD_MANIFEST_FILE), 'utf8')
    return parsePortableBuildManifest(JSON.parse(text))
  } catch {
    return null
  }
}

import { isPlainObject } from '../agent-hooks/installation/configuration/hooks-json-read'
import { COMMIT_SHA, type PortableBuildManifest } from './portable-build-manifest'

export type PortableReleaseOffer = {
  tag: string
  build: number
  commit: string
  assetName: string
  assetUrl: string
  assetSize: number
  sha256: string
  releaseUrl: string
}

const PORTABLE_TAG = /^portable-.+-(\d+)$/
const PORTABLE_ASSET = /^Orca-Portable-.+-win-x64\.zip$/
const SHA256_DIGEST = /^sha256:([0-9a-fA-F]{64})$/

export function parsePortableBuildNumber(tag: string): number | null {
  const match = PORTABLE_TAG.exec(tag)
  const build = match ? Number(match[1]) : 0
  return build > 0 ? build : null
}

export function parseSha256Digest(digest: unknown): string | null {
  const match = typeof digest === 'string' ? SHA256_DIGEST.exec(digest) : null
  return match ? match[1].toLowerCase() : null
}

/** A rebuild of the installed commit is not an update, even with a higher build number. */
export function selectPortableReleaseOffer(
  release: unknown,
  installed: PortableBuildManifest,
  releaseCommit: string | null
): PortableReleaseOffer | null {
  if (!isPlainObject(release)) {
    return null
  }
  const { tag_name: tag, html_url: releaseUrl, assets } = release
  if (typeof tag !== 'string' || typeof releaseUrl !== 'string' || !Array.isArray(assets)) {
    return null
  }
  const build = parsePortableBuildNumber(tag)
  if (build === null || build <= installed.build) {
    return null
  }
  if (!releaseCommit || !COMMIT_SHA.test(releaseCommit) || releaseCommit === installed.commit) {
    return null
  }
  for (const asset of assets) {
    if (!isPlainObject(asset)) {
      continue
    }
    const { name, browser_download_url: assetUrl, size, digest } = asset
    const sha256 = parseSha256Digest(digest)
    if (
      typeof name === 'string' &&
      PORTABLE_ASSET.test(name) &&
      typeof assetUrl === 'string' &&
      typeof size === 'number' &&
      sha256
    ) {
      return {
        tag,
        build,
        commit: releaseCommit,
        assetName: name,
        assetUrl,
        assetSize: size,
        sha256,
        releaseUrl
      }
    }
  }
  return null
}

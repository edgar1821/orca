import { describe, expect, it } from 'vitest'
import { parsePortableBuildManifest, type PortableBuildManifest } from './portable-build-manifest'
import {
  parsePortableBuildNumber,
  parseSha256Digest,
  selectPortableReleaseOffer
} from './portable-release-selection'

const installed: PortableBuildManifest = {
  repository: 'edgar1821/orca',
  tag: 'portable-1.4.214-7',
  build: 7,
  commit: 'a'.repeat(40)
}

function release(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    tag_name: 'portable-1.4.214-8',
    html_url: 'https://github.com/edgar1821/orca/releases/tag/portable-1.4.214-8',
    assets: [
      {
        name: 'Orca-Portable-1.4.214-win-x64.zip',
        browser_download_url: 'https://x/z.zip',
        size: 300,
        digest: `sha256:${'AB'.repeat(32)}`
      }
    ],
    ...overrides
  }
}

describe('parsePortableBuildNumber', () => {
  it('reads the build number from a portable tag', () => {
    expect(parsePortableBuildNumber('portable-1.4.214-8')).toBe(8)
    expect(parsePortableBuildNumber('portable-1.4.214')).toBeNull()
    expect(parsePortableBuildNumber('v1.4.280')).toBeNull()
    expect(parsePortableBuildNumber('portable-1.4.214-0')).toBeNull()
  })
})

describe('parseSha256Digest', () => {
  it('accepts only sha256 digests', () => {
    expect(parseSha256Digest(`sha256:${'AB'.repeat(32)}`)).toBe('ab'.repeat(32))
    expect(parseSha256Digest(`sha512:${'ab'.repeat(64)}`)).toBeNull()
    expect(parseSha256Digest(undefined)).toBeNull()
  })
})

describe('selectPortableReleaseOffer', () => {
  it('offers a newer build with a different commit', () => {
    expect(selectPortableReleaseOffer(release(), installed, 'b'.repeat(40))).toEqual({
      tag: 'portable-1.4.214-8',
      build: 8,
      commit: 'b'.repeat(40),
      assetName: 'Orca-Portable-1.4.214-win-x64.zip',
      assetUrl: 'https://x/z.zip',
      assetSize: 300,
      sha256: 'ab'.repeat(32),
      releaseUrl: 'https://github.com/edgar1821/orca/releases/tag/portable-1.4.214-8'
    })
  })

  it('skips a rebuild of the installed commit', () => {
    expect(selectPortableReleaseOffer(release(), installed, 'a'.repeat(40))).toBeNull()
  })

  it('skips an older or equal build', () => {
    expect(
      selectPortableReleaseOffer(
        release({ tag_name: 'portable-1.4.214-7' }),
        installed,
        'b'.repeat(40)
      )
    ).toBeNull()
  })

  it('skips a release without the portable zip or digest', () => {
    expect(
      selectPortableReleaseOffer(release({ assets: [] }), installed, 'b'.repeat(40))
    ).toBeNull()
    expect(
      selectPortableReleaseOffer(
        release({
          assets: [
            {
              name: 'Orca-Portable-1.4.214-win-x64.zip',
              browser_download_url: 'https://x/z.zip',
              size: 300
            }
          ]
        }),
        installed,
        'b'.repeat(40)
      )
    ).toBeNull()
  })
})

describe('parsePortableBuildManifest', () => {
  it('rejects a malformed manifest', () => {
    expect(
      parsePortableBuildManifest({ repository: 'x', tag: 't', build: 0, commit: 'z' })
    ).toBeNull()
    expect(parsePortableBuildManifest(installed)).toEqual(installed)
  })
})

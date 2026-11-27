import { createHash } from 'node:crypto'
import { createReadStream, createWriteStream } from 'node:fs'
import { rename, rm } from 'node:fs/promises'
import { Readable, Transform } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import type { ReadableStream as WebReadableStream } from 'node:stream/web'
import { getMainHttpClient } from '../network/http-client'
import type { PortableReleaseOffer } from './portable-release-selection'

export async function sha256OfFile(path: string): Promise<string | null> {
  try {
    const hash = createHash('sha256')
    await pipeline(createReadStream(path), hash)
    return hash.digest('hex')
  } catch {
    return null
  }
}

/** Streams the zip to `<zipPath>.partial`, hashing on the way; only a matching digest is kept. */
export async function downloadPortableUpdate(
  offer: PortableReleaseOffer,
  zipPath: string,
  onProgress: (percent: number) => void
): Promise<void> {
  const partialPath = `${zipPath}.partial`
  const response = await getMainHttpClient().fetch(offer.assetUrl, {
    headers: { 'User-Agent': 'orca-portable-updater' }
  })
  if (!response.ok || !response.body) {
    // Unread undici bodies can crash the process.
    await response.body?.cancel()
    throw new Error(`The update download failed (HTTP ${response.status}).`)
  }
  const total = Number(response.headers.get('content-length')) || offer.assetSize
  const hash = createHash('sha256')
  let received = 0
  const meter = new Transform({
    transform(chunk: Buffer, _encoding, callback) {
      hash.update(chunk)
      received += chunk.length
      if (total > 0) {
        onProgress(Math.min(100, Math.floor((received / total) * 100)))
      }
      callback(null, chunk)
    }
  })
  try {
    await pipeline(
      // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: undici's body is a WHATWG ReadableStream; Node's typings name the same class from node:stream/web.
      Readable.fromWeb(response.body as WebReadableStream<Uint8Array>),
      meter,
      createWriteStream(partialPath)
    )
  } catch (error) {
    await rm(partialPath, { force: true })
    throw error
  }
  if (hash.digest('hex') !== offer.sha256) {
    await rm(partialPath, { force: true })
    throw new Error('The downloaded update is corrupted.')
  }
  await rename(partialPath, zipPath)
}

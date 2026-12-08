import type { PublicVideoSource } from '../../shared/types';

export type LoadedVideo = { url: string; release: () => void };

export function base64ToBytes(base64: string): Uint8Array<ArrayBuffer> {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

/**
 * Produces a same-origin URL for the game's single video source.
 * Stored videos are fetched chunk by chunk through the app's API (the only
 * origin the Devvit web view may contact) and reassembled into a Blob.
 */
export async function loadVideo(
  source: PublicVideoSource,
  fetchChunk: (index: number) => Promise<{ data: string }>,
  onProgress: (fraction: number) => void,
  signal: AbortSignal,
): Promise<LoadedVideo> {
  if (source.kind === 'bundled') {
    onProgress(1);
    return { url: source.path, release: () => undefined };
  }
  const parts: Uint8Array<ArrayBuffer>[] = [];
  for (let i = 0; i < source.chunkCount; i += 1) {
    if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
    const { data } = await retry(() => fetchChunk(i), 3);
    parts.push(base64ToBytes(data));
    onProgress((i + 1) / source.chunkCount);
  }
  const blob = new Blob(parts, { type: source.mimeType });
  const url = URL.createObjectURL(blob);
  return { url, release: () => URL.revokeObjectURL(url) };
}

async function retry<T>(fn: () => Promise<T>, attempts: number): Promise<T> {
  let lastError: unknown;
  for (let i = 0; i < attempts; i += 1) {
    try {
      return await fn();
    } catch (error) {
      lastError = error;
      await new Promise((r) => setTimeout(r, 400 * (i + 1)));
    }
  }
  throw lastError;
}

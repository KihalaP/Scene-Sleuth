import { VideoLimits } from '../../shared/constants';
import type { VideoCompleteResponse } from '../../shared/types';
import { api } from '../api/client';

export type ProbedVideo = { durationSeconds: number; width: number; height: number };

/** Reads duration and dimensions with a throwaway, muted, never-played element. */
export function probeVideo(url: string): Promise<ProbedVideo> {
  return new Promise((resolve, reject) => {
    const video = document.createElement('video');
    video.preload = 'metadata';
    video.muted = true;
    const cleanup = () => {
      video.removeAttribute('src');
      video.load();
    };
    video.onloadedmetadata = () => {
      const probed = { durationSeconds: video.duration, width: video.videoWidth, height: video.videoHeight };
      cleanup();
      if (!Number.isFinite(probed.durationSeconds) || probed.durationSeconds <= 0) {
        reject(new Error('This browser could not read the video length. Try re-exporting it as MP4 (H.264/AAC).'));
      } else if (!probed.width || !probed.height) {
        reject(new Error('The file has no video track.'));
      } else resolve(probed);
    };
    video.onerror = () => {
      cleanup();
      reject(new Error('This browser cannot play that file. Use MP4 (H.264/AAC) or WebM.'));
    };
    video.src = url;
  });
}

/** Client-side checks that mirror the server's (the server re-validates everything). */
export function checkVideo(file: File, probed: ProbedVideo): string | null {
  if (!VideoLimits.allowedMimeTypes.includes(file.type)) return 'Only MP4 and WebM videos are supported.';
  if (file.size > VideoLimits.maxBytes) return `Files must be ${VideoLimits.maxBytes / 1024 / 1024} MB or smaller.`;
  if (probed.durationSeconds < VideoLimits.minDurationSeconds) return 'Clips must be at least 5 seconds long.';
  if (probed.durationSeconds > VideoLimits.maxDurationSeconds) return 'Clips must be 10 minutes or shorter.';
  if (probed.width < VideoLimits.minWidth || probed.height < VideoLimits.minHeight) return 'The video resolution is too small.';
  if (probed.width > VideoLimits.maxWidth || probed.height > VideoLimits.maxHeight) return 'The video resolution is larger than 4K.';
  return null;
}

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) {
    binary += String.fromCharCode(...bytes.subarray(i, i + step));
  }
  return btoa(binary);
}

/** Uploads a file in chunks that stay under Devvit's request-size limit. */
export async function uploadVideo(
  file: File,
  probed: ProbedVideo,
  onProgress: (fraction: number) => void,
): Promise<VideoCompleteResponse> {
  const init = await api.admin.beginUpload({
    mimeType: file.type,
    byteLength: file.size,
    durationSeconds: probed.durationSeconds,
    width: probed.width,
    height: probed.height,
    fileName: file.name,
  });
  for (let i = 0; i < init.chunkCount; i += 1) {
    const slice = file.slice(i * init.chunkBytes, (i + 1) * init.chunkBytes);
    const data = bytesToBase64(new Uint8Array(await slice.arrayBuffer()));
    await withRetry(() => api.admin.putChunk(init.videoId, i, data));
    onProgress((i + 1) / (init.chunkCount + 1));
  }
  const done = await api.admin.completeUpload(init.videoId);
  onProgress(1);
  return done;
}

async function withRetry<T>(fn: () => Promise<T>, attempts = 3): Promise<T> {
  let last: unknown;
  for (let i = 0; i < attempts; i += 1) {
    try {
      return await fn();
    } catch (error) {
      last = error;
      await new Promise((r) => setTimeout(r, 500 * (i + 1)));
    }
  }
  throw last;
}

import { VideoLimits } from '../../shared/constants';
import type { VideoCompleteResponse, VideoUploadInit, VideoUploadInitResponse } from '../../shared/types';
import { AppError, badRequest, notFound } from '../errors';
import { newId } from '../ids';
import { inspectContainer, sniffContainer } from '../media/containerInspector';
import type { VideoMeta, VideoRepository } from '../repositories/VideoRepository';

const DURATION_TOLERANCE_SECONDS = 1.5;

/**
 * Chunked video upload + delivery through the app's own server. Devvit web
 * views can only load same-origin resources, and runtime video upload to
 * Reddit's CDN isn't a documented capability, so videos live in Redis.
 */
export class VideoService {
  constructor(
    private readonly videos: VideoRepository,
    private readonly now: () => number,
  ) {}

  async beginUpload(init: VideoUploadInit, createdBy: string): Promise<VideoUploadInitResponse> {
    const chunkCount = Math.ceil(init.byteLength / VideoLimits.chunkBytes);
    const meta: VideoMeta = {
      id: newId(),
      status: 'uploading',
      mimeType: init.mimeType,
      byteLength: init.byteLength,
      chunkCount,
      durationSeconds: init.durationSeconds,
      width: init.width,
      height: init.height,
      createdAt: this.now(),
      createdBy,
    };
    await this.videos.saveMeta(meta);
    return { videoId: meta.id, chunkCount, chunkBytes: VideoLimits.chunkBytes };
  }

  async putChunk(videoId: string, index: number, base64: string): Promise<void> {
    const meta = await this.requireMeta(videoId);
    if (meta.status !== 'uploading') throw new AppError('conflict', 'This upload is already complete.');
    if (!Number.isInteger(index) || index < 0 || index >= meta.chunkCount) throw badRequest('Chunk index out of range.');
    const bytes = decodedLength(base64);
    const expected = index === meta.chunkCount - 1 ? meta.byteLength - index * VideoLimits.chunkBytes : VideoLimits.chunkBytes;
    if (bytes !== expected) throw badRequest(`Chunk ${index + 1} has the wrong size. Please retry the upload.`);
    if (index === 0) {
      const head = Buffer.from(base64.slice(0, 64), 'base64');
      const kind = sniffContainer(head);
      const expectedKind = meta.mimeType === 'video/webm' ? 'webm' : 'mp4';
      if (kind !== expectedKind) throw new AppError('unsupported_media', 'The file contents are not a valid MP4 or WebM video.');
    }
    await this.videos.putChunk(videoId, index, base64);
  }

  async completeUpload(videoId: string): Promise<VideoCompleteResponse> {
    const meta = await this.requireMeta(videoId);
    const parts: Buffer[] = [];
    for (let i = 0; i < meta.chunkCount; i += 1) {
      const chunk = await this.videos.getChunk(videoId, i);
      if (!chunk) throw badRequest(`Chunk ${i + 1} of ${meta.chunkCount} is missing. Please retry the upload.`);
      parts.push(Buffer.from(chunk, 'base64'));
    }
    const bytes = Buffer.concat(parts);
    if (bytes.byteLength !== meta.byteLength) throw badRequest('Uploaded size does not match the file size.');

    const info = inspectContainer(bytes);
    if (!info) throw new AppError('unsupported_media', 'The file contents are not a valid MP4 or WebM video.');

    let verified: VideoCompleteResponse['verified'] = 'declared';
    const updated: VideoMeta = { ...meta, status: 'ready' };
    if (info.durationSeconds !== undefined) {
      if (Math.abs(info.durationSeconds - meta.durationSeconds) > DURATION_TOLERANCE_SECONDS) {
        throw badRequest('The video duration in the file does not match what the browser reported.');
      }
      if (info.durationSeconds < VideoLimits.minDurationSeconds) {
        throw badRequest(`Videos must be at least ${VideoLimits.minDurationSeconds} seconds long.`);
      }
      updated.durationSeconds = info.durationSeconds;
      verified = 'container';
    }
    if (info.width && info.height) {
      if (info.width < VideoLimits.minWidth || info.height < VideoLimits.minHeight) throw badRequest('Video resolution is too small.');
      if (info.width > VideoLimits.maxWidth || info.height > VideoLimits.maxHeight) throw badRequest('Video resolution is too large.');
    }
    await this.videos.saveMeta(updated);
    return {
      videoId,
      durationSeconds: updated.durationSeconds,
      width: updated.width,
      height: updated.height,
      verified,
    };
  }

  async getReadyMeta(videoId: string): Promise<VideoMeta> {
    const meta = await this.requireMeta(videoId);
    if (meta.status !== 'ready') throw badRequest('That video has not finished uploading.');
    return meta;
  }

  async getChunk(videoId: string, index: number): Promise<string> {
    const meta = await this.getReadyMeta(videoId);
    if (!Number.isInteger(index) || index < 0 || index >= meta.chunkCount) throw notFound('Video chunk not found.');
    const chunk = await this.videos.getChunk(videoId, index);
    if (!chunk) throw notFound('Video chunk not found.');
    return chunk;
  }

  async delete(videoId: string): Promise<void> {
    await this.videos.delete(videoId);
  }

  private async requireMeta(videoId: string): Promise<VideoMeta> {
    const meta = await this.videos.getMeta(videoId);
    if (!meta) throw notFound('Video not found.');
    return meta;
  }
}

function decodedLength(base64: string): number {
  const padding = base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0;
  return (base64.length / 4) * 3 - padding;
}

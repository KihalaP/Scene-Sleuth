import type { KeyValueStore } from '../storage/KeyValueStore';
import { Keys } from './keys';

export type VideoMeta = {
  id: string;
  status: 'uploading' | 'ready';
  mimeType: string;
  byteLength: number;
  chunkCount: number;
  durationSeconds: number;
  width: number;
  height: number;
  createdAt: number;
  createdBy: string;
};

/**
 * Stores uploaded videos as base64 chunks in Redis. Each chunk fits inside
 * Devvit's per-request limits; the client reassembles them into a Blob.
 */
export class VideoRepository {
  constructor(private readonly store: KeyValueStore) {}

  async getMeta(id: string): Promise<VideoMeta | undefined> {
    const raw = await this.store.get(Keys.videoMeta(id));
    return raw ? (JSON.parse(raw) as VideoMeta) : undefined;
  }

  async saveMeta(meta: VideoMeta): Promise<void> {
    await this.store.set(Keys.videoMeta(meta.id), JSON.stringify(meta));
  }

  async putChunk(id: string, index: number, base64: string): Promise<void> {
    await this.store.set(Keys.videoChunk(id, index), base64);
  }

  async getChunk(id: string, index: number): Promise<string | undefined> {
    return await this.store.get(Keys.videoChunk(id, index));
  }

  async delete(id: string): Promise<void> {
    const meta = await this.getMeta(id);
    const chunkKeys = meta ? Array.from({ length: meta.chunkCount }, (_, i) => Keys.videoChunk(id, i)) : [];
    await this.store.del(Keys.videoMeta(id), ...chunkKeys);
  }
}

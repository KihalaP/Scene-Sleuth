import { describe, expect, it } from 'vitest';
import { inspectContainer, sniffContainer } from '../src/server/media/containerInspector';
import { fakeMp4 } from './helpers/fakes';

describe('containerInspector', () => {
  it('reads MP4 duration and dimensions from moov', () => {
    expect(inspectContainer(fakeMp4(42.5, 1920, 1080))).toEqual({ kind: 'mp4', durationSeconds: 42.5, width: 1920, height: 1080 });
  });
  it('recognises WebM by its EBML signature', () => {
    expect(sniffContainer(new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 0, 0, 0, 0]))).toBe('webm');
  });
  it('rejects anything else', () => {
    expect(inspectContainer(new TextEncoder().encode('<html>not a video</html>'))).toBeUndefined();
    expect(inspectContainer(new Uint8Array([0x4d, 0x5a, 0x90, 0]))).toBeUndefined();
  });
  it('survives truncated or corrupt boxes', () => {
    const bytes = fakeMp4(10);
    new DataView(bytes.buffer).setUint32(20, 0xfffffff0); // absurd box size
    expect(() => inspectContainer(bytes)).not.toThrow();
  });
});

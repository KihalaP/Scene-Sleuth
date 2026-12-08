/**
 * Minimal, dependency-free inspection of uploaded video bytes. Devvit servers
 * can't run ffmpeg, so we verify the container signature and, for MP4, read
 * duration and dimensions straight from the moov/mvhd/tkhd boxes.
 */

export type ContainerKind = 'mp4' | 'webm';

export type ContainerInfo = {
  kind: ContainerKind;
  durationSeconds?: number;
  width?: number;
  height?: number;
};

export function sniffContainer(head: Uint8Array): ContainerKind | undefined {
  // MP4/ISO-BMFF: bytes 4..8 are "ftyp".
  if (head.length >= 12 && ascii(head, 4, 4) === 'ftyp') return 'mp4';
  // WebM/Matroska: EBML magic 1A 45 DF A3.
  if (head.length >= 4 && head[0] === 0x1a && head[1] === 0x45 && head[2] === 0xdf && head[3] === 0xa3) return 'webm';
  return undefined;
}

export function inspectContainer(bytes: Uint8Array): ContainerInfo | undefined {
  const kind = sniffContainer(bytes);
  if (!kind) return undefined;
  if (kind === 'webm') return { kind };
  return { kind, ...readMp4(bytes) };
}

const CONTAINER_BOXES = new Set(['moov', 'trak', 'mdia', 'minf', 'stbl', 'edts']);

function readMp4(bytes: Uint8Array): Omit<ContainerInfo, 'kind'> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const out: Omit<ContainerInfo, 'kind'> = {};

  const walk = (start: number, end: number, depth: number) => {
    let offset = start;
    while (offset + 8 <= end && depth < 8) {
      let size = view.getUint32(offset);
      const type = ascii(bytes, offset + 4, 4);
      let header = 8;
      if (size === 1) {
        if (offset + 16 > end) return;
        size = Number(view.getBigUint64(offset + 8));
        header = 16;
      } else if (size === 0) {
        size = end - offset;
      }
      if (size < header || offset + size > end) return;
      const body = offset + header;

      if (type === 'mvhd' && out.durationSeconds === undefined) {
        const version = bytes[body];
        const timescale = view.getUint32(body + (version === 1 ? 20 : 12));
        const duration = version === 1 ? Number(view.getBigUint64(body + 24)) : view.getUint32(body + 16);
        if (timescale > 0) out.durationSeconds = duration / timescale;
      } else if (type === 'trak') {
        walk(body, offset + size, depth + 1);
      } else if (type === 'tkhd') {
        // Width/height are 16.16 fixed point in the last 8 bytes of tkhd.
        const w = view.getUint32(offset + size - 8) / 65536;
        const h = view.getUint32(offset + size - 4) / 65536;
        if (w > 0 && h > 0 && out.width === undefined) {
          out.width = Math.round(w);
          out.height = Math.round(h);
        }
      } else if (CONTAINER_BOXES.has(type)) {
        walk(body, offset + size, depth + 1);
      }
      offset += size;
    }
  };
  walk(0, bytes.byteLength, 0);
  return out;
}

function ascii(bytes: Uint8Array, start: number, length: number) {
  let s = '';
  for (let i = start; i < start + length && i < bytes.length; i += 1) s += String.fromCharCode(bytes[i] ?? 0);
  return s;
}

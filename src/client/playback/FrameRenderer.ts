export type SourceRect = { sx: number; sy: number; sw: number; sh: number; dx: number; dy: number; dw: number; dh: number };

/**
 * Geometry for an N×N grid (3, 4 or 5 by difficulty): each section is a
 * fixed, equal region of the same video frame, mapped 1:1 onto the same
 * region of the canvas. The video itself never changes size.
 */
export function sectionRects(videoW: number, videoH: number, canvasW: number, canvasH: number, grid: number): SourceRect[] {
  const cols = grid;
  const rows = grid;
  const rects: SourceRect[] = [];
  for (let i = 0; i < cols * rows; i += 1) {
    const c = i % cols;
    const r = Math.floor(i / cols);
    // Integer edges so neighbouring cells meet exactly with no seams or overlap.
    const sx0 = Math.round((c * videoW) / cols);
    const sx1 = Math.round(((c + 1) * videoW) / cols);
    const sy0 = Math.round((r * videoH) / rows);
    const sy1 = Math.round(((r + 1) * videoH) / rows);
    const dx0 = Math.round((c * canvasW) / cols);
    const dx1 = Math.round(((c + 1) * canvasW) / cols);
    const dy0 = Math.round((r * canvasH) / rows);
    const dy1 = Math.round(((r + 1) * canvasH) / rows);
    rects.push({ sx: sx0, sy: sy0, sw: sx1 - sx0, sh: sy1 - sy0, dx: dx0, dy: dy0, dw: dx1 - dx0, dh: dy1 - dy0 });
  }
  return rects;
}

/**
 * Paints the current video frame into the canvas, but only inside unlocked
 * sections. Locked sections are filled black and never receive video pixels,
 * so the underlying video can't show through them in any state.
 */
export class FrameRenderer {
  constructor(private readonly canvas: HTMLCanvasElement) {}

  clear() {
    const ctx = this.canvas.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
  }

  draw(video: HTMLVideoElement, unlocked: ReadonlySet<number>, grid: number) {
    const ctx = this.canvas.getContext('2d');
    if (!ctx || video.videoWidth === 0 || video.videoHeight === 0) return;
    const rects = sectionRects(video.videoWidth, video.videoHeight, this.canvas.width, this.canvas.height, grid);
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    rects.forEach((r, index) => {
      if (!unlocked.has(index)) return;
      ctx.drawImage(video, r.sx, r.sy, r.sw, r.sh, r.dx, r.dy, r.dw, r.dh);
    });
  }
}

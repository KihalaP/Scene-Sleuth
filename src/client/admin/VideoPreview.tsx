import { useEffect, useState } from 'react';
import type { AdminVideoRef, PublicVideo } from '../../shared/types';
import { api } from '../api/client';
import { formatTime } from '../format';
import { loadVideo } from '../video/videoLoader';

type Props = {
  /** A local object URL (fresh upload) or a saved video reference. */
  localUrl?: string | null;
  saved?: { ref: AdminVideoRef; summary?: PublicVideo } | null;
};

/**
 * Moderator-only full preview with the 3×3 boundaries drawn on top, to check
 * aspect ratio and what each section will contain.
 */
export function VideoPreview({ localUrl, saved }: Props) {
  const [fetched, setFetched] = useState<{ videoId: string; url: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [meta, setMeta] = useState<{ w: number; h: number; d: number } | null>(null);
  const [grid, setGrid] = useState(3);

  const ref = saved?.ref;
  const storedId = !localUrl && ref?.kind === 'stored' ? ref.videoId : null;
  const summary = saved?.summary;

  // Only stored videos need fetching (chunk by chunk, through the moderator API).
  useEffect(() => {
    if (!storedId || !summary || summary.source.kind !== 'stored') return;
    const controller = new AbortController();
    let release = () => undefined as void;
    loadVideo(summary.source, (i) => api.admin.videoChunk(storedId, i), () => undefined, controller.signal)
      .then((loaded) => {
        release = loaded.release;
        setFetched({ videoId: storedId, url: loaded.url });
      })
      .catch(() => {
        if (!controller.signal.aborted) setError('Could not load the saved video.');
      });
    return () => {
      controller.abort();
      release();
    };
  }, [storedId, summary]);

  const url =
    localUrl ??
    (ref?.kind === 'bundled' ? `/${ref.path}` : null) ??
    (fetched && fetched.videoId === storedId ? fetched.url : null);

  if (error) return <p className="ss-notice" data-tone="error">{error}</p>;
  if (!url) return null;

  return (
    <figure className="ss-preview">
      <div className="ss-preview-frame" style={meta ? { aspectRatio: `${meta.w} / ${meta.h}` } : undefined}>
        <video
          src={url}
          controls
          playsInline
          preload="metadata"
          onLoadedMetadata={(e) =>
            setMeta({ w: e.currentTarget.videoWidth, h: e.currentTarget.videoHeight, d: e.currentTarget.duration })
          }
          onError={() => setError('This browser cannot play the video.')}
        />
        <div
          className="ss-preview-grid"
          aria-hidden="true"
          style={{ gridTemplateColumns: `repeat(${grid}, 1fr)`, gridTemplateRows: `repeat(${grid}, 1fr)` }}
        >
          {Array.from({ length: grid * grid }, (_, i) => (
            <span key={i} />
          ))}
        </div>
      </div>
      <div className="ss-segmented" role="radiogroup" aria-label="Grid to show">
        {[3, 4, 5].map((n) => (
          <button key={n} type="button" role="radio" aria-checked={grid === n} onClick={() => setGrid(n)}>
            {n === 3 ? 'Easy' : n === 4 ? 'Medium' : 'Hard'} {n}×{n}
          </button>
        ))}
      </div>
      {meta && (
        <figcaption className="ss-preview-caption">
          {meta.w}×{meta.h}, {formatTime(meta.d)}. Lines show the squares players unlock at the selected level.
        </figcaption>
      )}
    </figure>
  );
}

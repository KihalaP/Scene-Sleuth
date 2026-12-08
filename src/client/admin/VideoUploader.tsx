import { useEffect, useRef, useState } from 'react';
import { VideoLimits } from '../../shared/constants';
import type { VideoCompleteResponse } from '../../shared/types';
import { errorMessage } from '../api/client';
import { checkVideo, probeVideo, uploadVideo } from './media';

type Props = {
  onUploaded: (result: VideoCompleteResponse, localUrl: string) => void;
};

export function VideoUploader({ onUploaded }: Props) {
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const urlRef = useRef<string | null>(null);

  useEffect(() => () => {
    if (urlRef.current) URL.revokeObjectURL(urlRef.current);
  }, []);

  const handle = async (file: File) => {
    setError(null);
    if (!VideoLimits.allowedMimeTypes.includes(file.type)) {
      setError('Only MP4 and WebM videos are supported.');
      return;
    }
    const url = URL.createObjectURL(file);
    try {
      const probed = await probeVideo(url);
      const problem = checkVideo(file, probed);
      if (problem) {
        URL.revokeObjectURL(url);
        setError(problem);
        return;
      }
      setProgress(0);
      const result = await uploadVideo(file, probed, setProgress);
      if (urlRef.current) URL.revokeObjectURL(urlRef.current);
      urlRef.current = url;
      onUploaded(result, url);
    } catch (e) {
      URL.revokeObjectURL(url);
      setError(e instanceof Error && !('status' in e) ? e.message : errorMessage(e));
    } finally {
      setProgress(null);
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  return (
    <div className="ss-uploader">
      <label className="ss-file">
        <input
          ref={inputRef}
          type="file"
          accept="video/mp4,video/webm"
          disabled={progress !== null}
          onChange={(e) => {
            const file = e.currentTarget.files?.[0];
            if (file) void handle(file);
          }}
        />
        <span className="ss-btn ss-btn-quiet">{progress === null ? 'Choose a video file' : 'Uploading…'}</span>
      </label>
      <p className="ss-field-help">
        MP4 (H.264/AAC plays everywhere) or WebM, 5 seconds to 10 minutes, up to {VideoLimits.maxBytes / 1024 / 1024} MB.
      </p>
      {progress !== null && (
        <span className="ss-load-bar ss-load-bar-wide" role="progressbar" aria-valuenow={Math.round(progress * 100)} aria-valuemin={0} aria-valuemax={100}>
          <span style={{ width: `${Math.round(progress * 100)}%` }} />
        </span>
      )}
      {error && (
        <p className="ss-notice" data-tone="error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

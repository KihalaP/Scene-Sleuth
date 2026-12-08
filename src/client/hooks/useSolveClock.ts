import { useEffect, useRef, useState } from 'react';

/**
 * Displays the server's solve clock. The server reports elapsed ms with each
 * response; between responses we count up locally from that reading, so the
 * display never depends on the device's own date/time.
 */
export function useSolveClock(serverMs: number | null, running: boolean): number | null {
  // When the current server reading arrived (performance.now()).
  const anchor = useRef<{ ms: number | null; at: number } | null>(null);
  // Local time elapsed since that reading, tagged with which reading it belongs to.
  const [tick, setTick] = useState<{ forMs: number | null; elapsed: number }>({ forMs: serverMs, elapsed: 0 });

  useEffect(() => {
    anchor.current = { ms: serverMs, at: performance.now() };
  }, [serverMs]);

  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => {
      const a = anchor.current;
      if (a) setTick({ forMs: a.ms, elapsed: performance.now() - a.at });
    }, 500);
    return () => clearInterval(id);
  }, [running]);

  if (serverMs === null) return null;
  if (!running) return serverMs;
  return serverMs + (tick.forMs === serverMs ? tick.elapsed : 0);
}

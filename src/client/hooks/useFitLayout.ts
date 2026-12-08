import { type RefObject, useLayoutEffect, useState } from 'react';

/**
 * Fits the game to whatever box Reddit gives it: inline post, the desktop
 * modal, the mobile app, or full screen. Decisions are made from the measured
 * size of the game's own root element (not device breakpoints), and the clip
 * is sized from the space actually left over after measuring every other
 * block, so nothing can overlap however the text wraps.
 */
export type FitLayout = {
  /** Clip on the left, everything else in a right-hand column. */
  mode: 'wide' | 'stacked';
  /** Small or short window: tighter type and spacing. */
  compact: boolean;
  /** Even the smallest clip doesn't fit: the page scrolls instead of overlapping. */
  cramped: boolean;
  screenWidth: number;
  screenHeight: number;
};

export type FitRefs = {
  root: RefObject<HTMLElement | null>;
  stage: RefObject<HTMLElement | null>;
  transport: RefObject<HTMLElement | null>;
  header: RefObject<HTMLElement | null>;
  side: RefObject<HTMLElement | null>;
  banner: RefObject<HTMLElement | null>;
};

/** Smallest useful clip height before we give up and let the page scroll. */
export const MIN_SCREEN_HEIGHT = 140;
const WIDE_MIN_WIDTH = 700;
const WIDE_MIN_ASPECT = 1.05;

export function chooseMode(width: number, height: number): Pick<FitLayout, 'mode' | 'compact'> {
  const mode = width >= WIDE_MIN_WIDTH && width >= height * WIDE_MIN_ASPECT ? 'wide' : 'stacked';
  const compact = height < 620 || width < 480;
  return { mode, compact };
}

/** Pure sizing maths, exported for tests. */
export function fitScreen(availableWidth: number, availableHeight: number, ratio: number) {
  const safeRatio = ratio > 0 && Number.isFinite(ratio) ? ratio : 16 / 9;
  const cramped = availableHeight < MIN_SCREEN_HEIGHT;
  const height = cramped ? MIN_SCREEN_HEIGHT : availableHeight;
  const width = Math.max(0, Math.floor(Math.min(availableWidth, height * safeRatio)));
  return { width, height: Math.floor(width / safeRatio), cramped };
}

export function useFitLayout(refs: FitRefs, ratio: number): FitLayout {
  const [layout, setLayout] = useState<FitLayout>({
    mode: 'stacked',
    compact: false,
    cramped: false,
    screenWidth: 0,
    screenHeight: 0,
  });

  useLayoutEffect(() => {
    const root = refs.root.current;
    if (!root) return;
    let frame = 0;

    const measure = () => {
      frame = 0;
      const r = refs.root.current;
      const stage = refs.stage.current;
      if (!r || !stage) return;
      const style = getComputedStyle(r);
      const padY = parseFloat(style.paddingTop) + parseFloat(style.paddingBottom);
      const rowGap = parseFloat(style.rowGap) || 0;
      const rootW = r.clientWidth;
      const rootH = r.clientHeight;
      const { mode, compact } = chooseMode(rootW, rootH);

      const h = (ref: RefObject<HTMLElement | null>) => ref.current?.getBoundingClientRect().height ?? 0;
      const bannerH = refs.banner.current ? h(refs.banner) + rowGap : 0;
      const transportH = h(refs.transport) + (parseFloat(getComputedStyle(stage).rowGap) || 0);

      // Height the clip may use: everything in its column except itself.
      let stageH = rootH - padY - bannerH;
      if (mode === 'stacked') stageH -= h(refs.header) + h(refs.side) + rowGap * 2;
      const fit = fitScreen(stage.clientWidth, stageH - transportH, ratio);

      setLayout((prev) =>
        prev.mode === mode &&
        prev.compact === compact &&
        prev.cramped === fit.cramped &&
        prev.screenWidth === fit.width &&
        prev.screenHeight === fit.height
          ? prev
          : { mode, compact, cramped: fit.cramped, screenWidth: fit.width, screenHeight: fit.height },
      );
    };

    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(measure);
    };
    const observer = new ResizeObserver(schedule);
    for (const ref of [refs.root, refs.stage, refs.transport, refs.header, refs.side, refs.banner]) {
      if (ref.current) observer.observe(ref.current);
    }
    window.addEventListener('resize', schedule);
    window.visualViewport?.addEventListener('resize', schedule);
    measure();
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', schedule);
      window.visualViewport?.removeEventListener('resize', schedule);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [refs, ratio]);

  return layout;
}

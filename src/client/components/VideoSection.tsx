type Props = {
  index: number;
  grid: number;
  unlocked: boolean;
  pending: boolean;
  cost: number;
  disabled: boolean;
  onUnlock: (index: number) => void;
};

/** One clickable square of the N×N grid. Purely an overlay: the pixels come from the shared canvas. */
export function VideoSection({ index, grid, unlocked, pending, cost, disabled, onUnlock }: Props) {
  const where = `row ${Math.floor(index / grid) + 1}, column ${(index % grid) + 1}`;
  const label = unlocked
    ? `Square at ${where}, unlocked`
    : `Unlock square at ${where}${cost > 0 ? `, costs ${cost} points` : ', free'}`;
  return (
    <button
      type="button"
      className="ss-section"
      data-unlocked={unlocked || undefined}
      data-pending={pending || undefined}
      aria-label={label}
      aria-pressed={unlocked}
      disabled={disabled && !unlocked}
      onClick={() => onUnlock(index)}
    >
      {!unlocked && (
        <span className="ss-section-cost" aria-hidden="true">
          {pending ? '…' : cost > 0 ? `−${cost}` : 'Free'}
        </span>
      )}
    </button>
  );
}

// Drag handles between My site / the page / Add & Style. The widths are remembered in this
// browser; double-click a handle (or press Home) to put that panel back to its normal width.
// Without a saved width the CSS default is used (240 px / 310 px, smaller on small screens).
import { useState, type CSSProperties, type KeyboardEvent, type PointerEvent as RPointerEvent } from 'react';

export type Side = 'left' | 'right';
const KEY: Record<Side, string> = { left: 'webcraft.leftWidth', right: 'webcraft.rightWidth' };
export const LIMITS: Record<Side, [number, number]> = { left: [180, 440], right: [260, 520] };
/** The page area keeps at least this much room. */
const MIN_CANVAS = 360;

const load = (side: Side): number | null => {
  try { const v = Number(localStorage.getItem(KEY[side])); return v > 0 ? v : null; } catch { return null; }
};
const save = (side: Side, v: number | null) => {
  try { if (v === null) localStorage.removeItem(KEY[side]); else localStorage.setItem(KEY[side], String(Math.round(v))); } catch { /* private mode */ }
};

export function usePanelWidths() {
  const [widths, setWidths] = useState<Record<Side, number | null>>(() => ({ left: load('left'), right: load('right') }));
  const set = (side: Side, v: number | null) => { save(side, v); setWidths(w => ({ ...w, [side]: v })); };
  const style: CSSProperties = {};
  if (widths.left) (style as Record<string, string>)['--left-w'] = `${widths.left}px`;
  if (widths.right) (style as Record<string, string>)['--right-w'] = `${widths.right}px`;
  return { widths, set, style };
}

interface HandleProps {
  side: Side;
  /** The .workspace element (to measure the panels). */
  workspace: () => HTMLElement | null;
  onChange: (side: Side, width: number | null) => void;
}

export function PanelHandle({ side, workspace, onChange }: HandleProps) {
  const panel = () => workspace()?.querySelector(side === 'left' ? ':scope > .left-panel' : ':scope > .right-panel') as HTMLElement | null;
  const clamp = (w: number) => {
    const ws = workspace();
    const other = workspace()?.querySelector(side === 'left' ? ':scope > .right-panel' : ':scope > .left-panel') as HTMLElement | null;
    const room = ws ? ws.clientWidth - (other?.offsetWidth || 0) - MIN_CANVAS : Infinity;
    const [lo, hi] = LIMITS[side];
    return Math.round(Math.max(lo, Math.min(hi, room, w)));
  };
  const start = (e: RPointerEvent) => {
    if (e.button !== 0) return;
    const ws = workspace();
    if (!ws) return;
    const box = ws.getBoundingClientRect();
    const move = (ev: PointerEvent) => onChange(side, clamp(side === 'left' ? ev.clientX - box.left : box.right - ev.clientX));
    const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); document.body.classList.remove('dragging'); };
    document.body.classList.add('dragging');
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    e.preventDefault();
  };
  const key = (e: KeyboardEvent) => {
    const w = panel()?.offsetWidth || 0;
    const grow = side === 'left' ? 1 : -1;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { onChange(side, clamp(w + (e.key === 'ArrowRight' ? 16 : -16) * grow)); e.preventDefault(); }
    else if (e.key === 'Home') { onChange(side, null); e.preventDefault(); }
  };
  const name = side === 'left' ? 'My site' : 'Add and Style';
  return (
    <div className={`panel-handle panel-handle-${side}`} role="separator" aria-orientation="vertical" tabIndex={0}
      aria-label={`Resize ${name} panel`} title={`Drag to make the ${name} panel wider or narrower. Double-click to put it back.`}
      aria-valuemin={LIMITS[side][0]} aria-valuemax={LIMITS[side][1]} aria-valuenow={panel()?.offsetWidth || undefined}
      onPointerDown={start} onDoubleClick={() => onChange(side, null)} onKeyDown={key} />
  );
}

// Design view's canvas is narrower than a real computer screen (about 730 px on a 1280 px screen).
// If a page has @media rules that switch on between those widths (e.g. "max-width: 768px"),
// Design view would show the tablet/phone layout while "Computer" is chosen. These helpers find out
// whether that happens, so the controller can show the page at computer width, zoomed out to fit.

/** Computer width used when the canvas is too narrow (a common school screen). */
export const COMPUTER_WIDTH = 1280;

/** Every @media condition in some CSS (top level and nested). */
export function mediaConditions(css: string): string[] {
  const out: string[] = [];
  const text = css.replace(/\/\*[\s\S]*?\*\//g, '');
  for (const m of text.matchAll(/@media\s+([^{;]+)\{/gi)) out.push(m[1].trim());
  return out;
}

const px = (v: string): number | null => {
  const m = /^(-?[\d.]+)\s*(px|em|rem)?$/i.exec(v.trim());
  if (!m) return null;
  const n = parseFloat(m[1]);
  return (m[2] || 'px').toLowerCase() === 'px' ? n : n * 16;
};

/** Does one width feature match at this viewport width? null = not a width feature we understand. */
function feature(f: string, width: number): boolean | null {
  const s = f.trim().toLowerCase();
  let m = /^(min|max)-width\s*:\s*(.+)$/.exec(s);
  if (m) { const v = px(m[2]); if (v === null) return null; return m[1] === 'min' ? width >= v : width <= v; }
  m = /^width\s*(<=|>=|<|>|=)\s*(.+)$/.exec(s);
  if (m) {
    const v = px(m[2]); if (v === null) return null;
    return m[1] === '<=' ? width <= v : m[1] === '>=' ? width >= v : m[1] === '<' ? width < v : m[1] === '>' ? width > v : width === v;
  }
  m = /^(.+?)\s*(<=|>=|<|>)\s*width$/.exec(s);
  if (m) {
    const v = px(m[1]); if (v === null) return null;
    return m[2] === '<=' ? v <= width : m[2] === '>=' ? v >= width : m[2] === '<' ? v < width : v > width;
  }
  return null;
}

/** Does a media condition match at this width? Features other than width count as "same at any width". */
export function mediaMatches(cond: string, width: number): boolean {
  return cond.split(',').some(q => {
    let t = q.trim().toLowerCase();
    let not = false;
    if (t.startsWith('not ')) { not = true; t = t.slice(4); }
    t = t.replace(/^only\s+/, '');
    if (/^print\b/.test(t)) return not;
    let ok = true;
    for (const f of t.matchAll(/\(([^()]+)\)/g)) {
      const r = feature(f[1], width);
      if (r === false) ok = false;
    }
    return not ? !ok : ok;
  });
}

/** True when some @media rule gives a different result in the canvas than on a computer screen. */
export function needsComputerWidth(css: string, canvasWidth: number): boolean {
  if (canvasWidth >= COMPUTER_WIDTH) return false;
  return mediaConditions(css).some(c => mediaMatches(c, canvasWidth) !== mediaMatches(c, COMPUTER_WIDTH));
}

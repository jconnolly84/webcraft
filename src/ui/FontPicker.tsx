// "Choose a school font": the school font library, by kind, each name shown in its own font.
// A font's preview is only downloaded when its row scrolls into view.
import { useEffect, useMemo, useRef, useState } from 'react';
import { schoolFonts, previewFont, previewFamily, CATEGORY_ORDER, type SchoolFamily } from '../lib/schoolFonts';

interface Props { current: string; onPick: (f: SchoolFamily) => void; onClose: () => void }

function FontRow({ f, current, onPick, root }: { f: SchoolFamily; current: boolean; onPick: (f: SchoolFamily) => void; root: HTMLElement | null }) {
  const ref = useRef<HTMLButtonElement>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver((entries) => {
      if (entries.some(e => e.isIntersecting)) { io.disconnect(); previewFont(f).then(setReady); }
    }, { root, rootMargin: '200px' });
    io.observe(el);
    return () => io.disconnect();
  }, [f, root]);
  return (
    <button ref={ref} type="button" className={'font-row' + (current ? ' current' : '')} aria-pressed={current} data-family={f.family}
      onClick={() => onPick(f)} title={`Use ${f.family} (${f.licence} licence)`}>
      <span className="font-sample" style={ready ? { fontFamily: previewFamily(f) } : undefined}>{f.family}</span>
      <small>{f.category}</small>
    </button>
  );
}

export function FontPicker({ current, onPick, onClose }: Props) {
  const [fonts, setFonts] = useState<SchoolFamily[] | null>(null);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [kind, setKind] = useState('');
  const listRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  useEffect(() => { schoolFonts().then(setFonts, (e) => setError(String(e.message || e))); searchRef.current?.focus(); }, []);

  const groups = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = (fonts || []).filter(f => (!kind || f.category === kind) && (!q || f.family.toLowerCase().includes(q)));
    const cats = [...new Set([...CATEGORY_ORDER, ...list.map(f => f.category)])];
    return cats.map(c => [c, list.filter(f => f.category === c)] as const).filter(([, l]) => l.length);
  }, [fonts, query, kind]);
  const count = groups.reduce((n, [, l]) => n + l.length, 0);

  return (
    <div className="modal-backdrop" role="presentation" onKeyDown={e => { if (e.key === 'Escape') onClose(); }}>
      <div className="modal font-picker" role="dialog" aria-modal="true" aria-labelledby="font-title">
        <h2 id="font-title">Choose a school font</h2>
        <p className="hint">The same fonts as PhotoCraft and VectorCraft. They are free to use on web pages: WebCraft copies the font and its licence into your site’s <code>fonts</code> folder, so it works anywhere, even offline.</p>
        <div className="font-filters">
          <label className="field"><span>Search</span><input ref={searchRef} value={query} placeholder="e.g. Lobster" onChange={e => setQuery(e.target.value)} /></label>
          <label className="field"><span>Kind</span>
            <select value={kind} onChange={e => setKind(e.target.value)}>
              <option value="">All kinds</option>
              {[...new Set([...CATEGORY_ORDER, ...(fonts || []).map(f => f.category)])].filter(c => (fonts || []).some(f => f.category === c)).map(c => <option key={c} value={c}>{c}</option>)}
            </select>
          </label>
        </div>
        <div className="font-list" ref={listRef} aria-label="Fonts">
          {error && <p className="warn">The font list could not be loaded ({error}). Check your connection and try again.</p>}
          {!fonts && !error && <p className="hint">Loading the fonts…</p>}
          {fonts && !count && <p className="hint">No font matches “{query}”.</p>}
          {groups.map(([cat, list]) => (
            <section key={cat}>
              <h3>{cat}</h3>
              {list.map(f => <FontRow key={f.family} f={f} current={f.family.toLowerCase() === current.toLowerCase()} onPick={onPick} root={listRef.current} />)}
            </section>
          ))}
        </div>
        <div className="dialog-actions">
          <span className="hint">{fonts ? `${count} font${count === 1 ? '' : 's'}` : ''}</span>
          <button type="button" className="btn-plain" onClick={onClose}>Cancel</button>
        </div>
      </div>
    </div>
  );
}

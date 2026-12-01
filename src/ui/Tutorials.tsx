import { useEffect, useRef, useState } from 'react';
import { Icon } from './icons';

interface Video { id: string; title: string; length?: string }
interface List { playlist?: string; guide?: string; videos: Video[] }

/** Top-bar "Tutorials" drop-down: the WebCraft video guides (public/tutorials.json). Each opens on YouTube in a new tab. */
export function TutorialsMenu() {
  const [open, setOpen] = useState(false);
  const [list, setList] = useState<List | null>(null);
  const [failed, setFailed] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open || list) return;
    fetch('./tutorials.json', { cache: 'no-cache' }).then(r => r.json()).then(setList).catch(() => setFailed(true));
  }, [open, list]);
  useEffect(() => {
    if (!open) return;
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(false); button.current?.focus(); } };
    const away = (e: PointerEvent) => { if (wrap.current && !wrap.current.contains(e.target as Node)) setOpen(false); };
    const blur = () => setOpen(false); // a click inside the page editor (an iframe)
    document.addEventListener('keydown', key); document.addEventListener('pointerdown', away); window.addEventListener('blur', blur);
    return () => { document.removeEventListener('keydown', key); document.removeEventListener('pointerdown', away); window.removeEventListener('blur', blur); };
  }, [open]);

  const watch = (v: Video) => `https://www.youtube.com/watch?v=${encodeURIComponent(v.id)}${list?.playlist ? '&list=' + encodeURIComponent(list.playlist) : ''}`;
  return (
    <div className="menu-wrap" ref={wrap}>
      <button ref={button} type="button" className="tb-icon" onClick={() => setOpen(!open)} aria-expanded={open} title="Video tutorials: build your site step by step (they open in a new tab)" aria-label="Tutorials"><Icon name="video" /><span>Tutorials</span></button>
      {open && (
        <div className="menu tut-menu">
          <p className="hint">Each video opens in a new tab, so you can watch, pause, then do it here.</p>
          {!list && !failed && <p className="hint">Loading…</p>}
          {failed && <p className="hint">The list could not load. Try again when you are online.</p>}
          {list && (
            <ol>
              {list.videos.map(v => (
                <li key={v.id}><a href={watch(v)} target="_blank" rel="noopener" onClick={() => setOpen(false)}>{v.title}{v.length && <small> {v.length}</small>}</a></li>
              ))}
            </ol>
          )}
          {list?.playlist && <a className="tut-all" href={`https://www.youtube.com/playlist?list=${encodeURIComponent(list.playlist)}`} target="_blank" rel="noopener" onClick={() => setOpen(false)}>All WebCraft tutorials</a>}
          {list?.guide && <a className="tut-all" href={list.guide} target="_blank" rel="noopener" onClick={() => setOpen(false)}>The website building guide (with screenshots)</a>}
        </div>
      )}
    </div>
  );
}

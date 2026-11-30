// Welcome card, Help panel, "Check my site" panel, picture chooser and the tip tour.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Component } from 'grapesjs';
import { TEMPLATES } from '../lib/templates';
import { canUseFolders, site } from '../lib/site';
import { checkSite, type Problem } from '../lib/checker';
import { isImage, slug, ext } from '../lib/paths';
import { Icon } from './icons';

// ---------- Welcome ----------

interface WelcomeProps {
  remembered: string | null;
  browserSite: string | null;
  onTemplate: (id: string) => void;
  onFolder: () => void;
  onReconnect: () => void;
  onZip: () => void;
  onContinueBrowser: () => void;
  onClose?: () => void;
}

export function Welcome({ remembered, browserSite, onTemplate, onFolder, onReconnect, onZip, onContinueBrowser, onClose }: WelcomeProps) {
  const [picking, setPicking] = useState(false);
  return (
    <div className="modal-backdrop welcome-backdrop">
      <div className="modal welcome" role="dialog" aria-modal="true" aria-labelledby="welcome-title">
        <div className="welcome-head">
          <img src="./favicon.svg" alt="" width="56" height="56" />
          <div>
            <h1 id="welcome-title">Welcome to WebCraft</h1>
            <p>Build web pages by dragging and dropping, and see the real code as you go.</p>
          </div>
          {onClose && <button type="button" className="icon-btn" onClick={onClose} aria-label="Close" title="Close"><Icon name="close" /></button>}
        </div>
        {(remembered || browserSite) && (
          <div className="welcome-resume">
            {remembered && <button type="button" className="btn-primary big" onClick={onReconnect} title="Open the folder you used last time">
              <Icon name="folder" /> Carry on with “{remembered}”</button>}
            {browserSite && <button type="button" className="btn-primary big" onClick={onContinueBrowser} title="Open the site saved in this browser">
              <Icon name="page" /> Carry on with “{browserSite}” (saved in this browser)</button>}
          </div>
        )}
        {!picking ? (
          <div className="welcome-choices">
            <button type="button" className="choice" onClick={() => setPicking(true)}>
              <Icon name="plus" size={32} /><strong>Start a new site from a template</strong><span>A ready-made site to change. Saved in this browser until you download it.</span>
            </button>
            <button type="button" className="choice" onClick={onFolder} disabled={!canUseFolders}
              title={canUseFolders ? 'Choose a folder on your computer. WebCraft saves straight into it.' : 'Your browser can\'t open folders. Use Chrome or Edge, or open a .zip instead.'}>
              <Icon name="folder" size={32} /><strong>Open a folder on my computer</strong>
              <span>{canUseFolders ? 'Your pages are saved straight into the folder.' : 'Needs Chrome or Edge. Use a .zip in this browser.'}</span>
            </button>
            <button type="button" className="choice" onClick={onZip}>
              <Icon name="zip" size={32} /><strong>Open a .zip</strong><span>A site you downloaded from WebCraft (or zipped up) before.</span>
            </button>
          </div>
        ) : (
          <div className="welcome-templates">
            <h2>Pick a template</h2>
            {TEMPLATES.map(t => (
              <button type="button" key={t.id} className="choice" onClick={() => onTemplate(t.id)}>
                <strong>{t.name}</strong><span>{t.description}</span>
              </button>
            ))}
            <button type="button" className="btn-plain" onClick={() => setPicking(false)}>Back</button>
          </div>
        )}
        <p className="welcome-foot">Everything stays on your computer: nothing is uploaded.</p>
      </div>
    </div>
  );
}

// ---------- Help ----------

const HOWTOS: [string, string[]][] = [
  ['Add a new page', ['Click “New page” in My site (on the left).', 'Type a name, e.g. “Gallery”. WebCraft makes gallery.html with the same navigation bar.', 'Link to it from your other pages (see below).']],
  ['Link your pages together', ['Click a link or button on your page.', 'Open the Style tab and choose a page in “Link goes to”.', 'Or add a Navigation bar from Add: it links to all your pages.']],
  ['Add a picture', ['Click “Add picture” in My site to copy a picture into your images folder.', 'Drag “Image” from Add onto your page and choose the picture.', 'Type alt text that describes the picture.']],
  ['Change colours and fonts', ['Click the part you want to change.', 'Open Style. Choose what to change: one part, a class, or all parts of that kind.', 'Pick a colour, font or size. Your stylesheet (css/style.css) is updated for you.']],
  ['Change words', ['Double-click any text on the page and type.', 'Click outside the text when you have finished.']],
  ['Save your work', ['Press Save (or Ctrl+S).', 'If you opened a folder, your files are saved into it.', 'If your site is in this browser, it saves here: use ⋯ More > Download .zip to keep a copy.']],
  ['Check your site', ['Click “Check my site”.', 'Fix each problem in the list: click one to jump to it.', 'Check again until the list is empty.']],
  ['Hand in or share', ['Use ⋯ More > Download .zip.', 'The .zip has every page, picture and stylesheet, ready to open in any browser.']],
];

export function HelpPanel({ onClose, onTour }: { onClose: () => void; onTour: () => void }) {
  return (
    <aside className="side-sheet" role="dialog" aria-labelledby="help-title">
      <div className="sheet-head"><h2 id="help-title">Help</h2><button type="button" className="icon-btn" onClick={onClose} aria-label="Close help" title="Close"><Icon name="close" /></button></div>
      <button type="button" className="btn-primary wide" onClick={onTour}>Show me around (5 quick tips)</button>
      {HOWTOS.map(([title, steps]) => (
        <details key={title}><summary>{title}</summary><ol>{steps.map(s => <li key={s}>{s}</li>)}</ol></details>
      ))}
      <details><summary>Keyboard shortcuts</summary><ul>
        <li><kbd>Ctrl</kbd>+<kbd>S</kbd> Save</li><li><kbd>Ctrl</kbd>+<kbd>Z</kbd> Undo, <kbd>Ctrl</kbd>+<kbd>Y</kbd> Redo</li>
        <li><kbd>Ctrl</kbd>+<kbd>Enter</kbd> (in Code) update Design view now</li><li><kbd>Ctrl</kbd>+<kbd>P</kbd> Preview in a new tab</li>
      </ul></details>
      <details><summary>About WebCraft</summary>
        <p>WebCraft is a free visual web page editor for students. It runs fully in your browser and works offline after the first visit.</p>
        <p>Built with <a href="https://grapesjs.com" target="_blank" rel="noopener">GrapesJS</a> (BSD-3-Clause) and <a href="https://codemirror.net" target="_blank" rel="noopener">CodeMirror</a> (MIT). WebCraft is MIT licensed: <a href="https://github.com/jconnolly84/webcraft" target="_blank" rel="noopener">source code</a>.</p>
      </details>
    </aside>
  );
}

// ---------- Check my site ----------

export function CheckPanel({ onClose, onJump, version }: { onClose: () => void; onJump: (p: Problem) => void; version: number }) {
  const [problems, setProblems] = useState<Problem[]>(() => checkSite());
  useEffect(() => { setProblems(checkSite()); }, [version]);
  return (
    <aside className="side-sheet" role="dialog" aria-labelledby="check-title">
      <div className="sheet-head"><h2 id="check-title">Check my site</h2><button type="button" className="icon-btn" onClick={onClose} aria-label="Close" title="Close"><Icon name="close" /></button></div>
      {problems.length === 0 ? (
        <p className="all-good">✓ No problems found. Every link, picture, alt text and page title checks out.</p>
      ) : (
        <>
          <p>{problems.length} thing{problems.length === 1 ? '' : 's'} to fix. Click one to jump to it.</p>
          <ol className="problems">
            {problems.map((p, i) => (
              <li key={i}><button type="button" onClick={() => onJump(p)}><strong>{p.message}</strong><span>{p.fix}</span></button></li>
            ))}
          </ol>
        </>
      )}
      <p className="hint">Tip: screenshot this list before and after fixing problems as testing evidence.</p>
    </aside>
  );
}

// ---------- Picture chooser ----------

interface PictureProps {
  cmp: Component;
  isNew: boolean;
  onDone: (path: string | null, alt: string) => void;
}

export async function addPictureFiles(files: FileList | File[], folder = 'images'): Promise<string[]> {
  const added: string[] = [];
  for (const f of Array.from(files)) {
    if (!f.type.startsWith('image/') && !isImage(f.name)) continue;
    const e = ext(f.name) || 'png';
    let name = `${slug(f.name)}.${e}`;
    let n = 2;
    while (site.has(`${folder}/${name}`)) name = `${slug(f.name)}-${n++}.${e}`;
    const path = `${folder}/${name}`;
    site.write(path, e === 'svg' ? await f.text() : f);
    added.push(path);
  }
  await site.flush();
  return added;
}

export function PictureModal({ cmp, isNew, onDone }: PictureProps) {
  const current = cmp.getAttributes().alt || '';
  const [alt, setAlt] = useState(current);
  const [chosen, setChosen] = useState<string | null>(null);
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [, force] = useState(0);
  const fileRef = useRef<HTMLInputElement>(null);
  const pictures = site.paths().filter(isImage);
  useEffect(() => {
    const map: Record<string, string> = {};
    for (const p of pictures) {
      const d = site.read(p);
      if (d === undefined) continue;
      map[p] = URL.createObjectURL(typeof d === 'string' ? new Blob([d], { type: 'image/svg+xml' }) : d);
    }
    setUrls(map);
    return () => Object.values(map).forEach(u => URL.revokeObjectURL(u));
  }, [pictures.join('|')]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="modal-backdrop">
      <form className="modal picture-modal" role="dialog" aria-modal="true" aria-labelledby="pic-title" onSubmit={e => { e.preventDefault(); onDone(chosen, alt.trim()); }}>
        <h2 id="pic-title">{isNew ? 'Choose a picture' : 'Change picture'}</h2>
        <div className="pic-grid">
          {pictures.map(p => (
            <button key={p} type="button" className={'pic' + (chosen === p ? ' chosen' : '')} onClick={() => setChosen(p)} aria-pressed={chosen === p} title={p}>
              {urls[p] && <img src={urls[p]} alt="" />}<span>{p.split('/').pop()}</span>
            </button>
          ))}
          <button type="button" className="pic add" onClick={() => fileRef.current?.click()} title="Copy a picture from your computer into your images folder">
            <Icon name="plus" size={32} /><span>From my computer…</span>
          </button>
        </div>
        <input ref={fileRef} type="file" accept="image/*" hidden onChange={async e => {
          if (!e.target.files?.length) return;
          const added = await addPictureFiles(e.target.files);
          if (added[0]) setChosen(added[0]);
          e.target.value = '';
          force(n => n + 1);
        }} />
        <label className="field">
          <span>Alt text: describe the picture for people who can't see it</span>
          <input value={alt} onChange={e => setAlt(e.target.value)} placeholder="e.g. Students working together in the library" required={Boolean(chosen)} />
        </label>
        <div className="dialog-actions">
          <button type="button" className="btn-plain" onClick={() => onDone(null, alt)}>{isNew ? 'Not now' : 'Cancel'}</button>
          <button type="submit" className="btn-primary" disabled={!chosen && alt.trim() === current}>Use this picture</button>
        </div>
      </form>
    </div>
  );
}

// ---------- Tip tour ----------

const TOUR: { target: string; title: string; text: string }[] = [
  { target: 'files', title: '1. My site', text: 'All your pages, pictures and stylesheets. Click a page to open it. Use New page and Add picture here.' },
  { target: 'canvas', title: '2. Your page', text: 'This is your page. Click something to select it, double-click text to change the words.' },
  { target: 'right', title: '3. Add and Style', text: 'Drag new parts (headings, pictures, columns) from Add. Change colours, fonts and spacing in Style.' },
  { target: 'views', title: '4. Design and Code', text: 'Switch to Code to see the real HTML and CSS. Change the code and Design view updates too.' },
  { target: 'save', title: '5. Save, Preview, Check', text: 'Save often (Ctrl+S). Preview opens your site in a new tab. Check my site finds broken links and missing alt text.' },
];

export function Tour({ step, setStep }: { step: number; setStep: (n: number | null) => void }) {
  const [rect, setRect] = useState<DOMRect | null>(null);
  const t = TOUR[step];
  useLayoutEffect(() => {
    const el = document.querySelector(`[data-tour="${t.target}"]`);
    setRect(el ? el.getBoundingClientRect() : null);
  }, [step, t.target]);
  const w = 320;
  let left = 16, top = 80;
  if (rect) {
    left = Math.min(Math.max(16, rect.left + rect.width / 2 - w / 2), window.innerWidth - w - 16);
    top = rect.bottom + 12 + 200 < window.innerHeight ? rect.bottom + 12 : Math.max(16, rect.top + 40);
  }
  return (
    <>
      {rect && <div className="tour-ring" style={{ left: rect.left - 4, top: rect.top - 4, width: rect.width + 8, height: rect.height + 8 }} />}
      <div className="tour-card" role="dialog" aria-labelledby="tour-title" style={{ left, top, width: w }}>
        <h2 id="tour-title">{t.title}</h2>
        <p>{t.text}</p>
        <div className="dialog-actions">
          <button type="button" className="btn-plain" onClick={() => setStep(null)}>Skip tips</button>
          {step > 0 && <button type="button" className="btn-plain" onClick={() => setStep(step - 1)}>Back</button>}
          <button type="button" className="btn-primary" onClick={() => setStep(step + 1 < TOUR.length ? step + 1 : null)}>{step + 1 < TOUR.length ? 'Next' : 'Done'}</button>
        </div>
      </div>
    </>
  );
}

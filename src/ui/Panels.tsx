// Welcome card, Help panel, "Check my site" panel, picture chooser and the tip tour.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Component } from 'grapesjs';
import { TEMPLATES } from '../lib/templates';
import { canUseFolders, site } from '../lib/site';
import { checkSite, type Problem } from '../lib/checker';
import { isImage, slug, ext, PLAYABLE_AUDIO, PLAYABLE_VIDEO } from '../lib/paths';
import { BIG_MEDIA } from '../lib/checker';
import { ctl, type MediaOptions } from '../editor/controller';
import type { AiCleanResult } from '../lib/aiClean';
import { Icon } from './icons';
import { useZipDrop, DropHint } from './zipDrop';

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
  /** Files dropped on the card (a .zip opens like "Open a .zip"). */
  onDropFiles?: (files: File[]) => void;
}

export function Welcome({ remembered, browserSite, onTemplate, onFolder, onReconnect, onZip, onContinueBrowser, onClose, onDropFiles }: WelcomeProps) {
  const [picking, setPicking] = useState(false);
  const { over, dropProps } = useZipDrop(onDropFiles);
  return (
    <div className="modal-backdrop welcome-backdrop" {...dropProps}>
      <div className={'modal welcome' + (over ? ' drop-over' : '')} role="dialog" aria-modal="true" aria-labelledby="welcome-title">
        <DropHint show={over} />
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
              title={canUseFolders ? 'Choose the folder that holds your website (not Desktop, Downloads or a whole drive). WebCraft saves straight into it.' : 'Your browser can\'t open folders. Use Chrome or Edge, or open a .zip instead.'}>
              <Icon name="folder" size={32} /><strong>Open a folder on my computer</strong>
              <span>{canUseFolders ? 'Pick your website’s own folder (not OneDrive, Desktop, Documents or Downloads). Your pages are saved straight into it.' : 'Needs Chrome or Edge. Use a .zip in this browser.'}</span>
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
  ['Rename a page or picture', ['In My site, point at the file and click the pencil (or right-click it and choose Rename…).', 'Type the new name. WebCraft keeps the ending (.html, .jpg…) for you.', 'Every link to it on every page (and in your stylesheet) is updated for you. Rename files in WebCraft, not in File Explorer: renaming them outside WebCraft breaks the links (Check my site will find them).']],
  ['Link your pages together', ['Click a link or button on your page.', 'Open the Style tab and choose a page in “Link goes to”.', 'Or add a Navigation bar from Add: it links to all your pages.']],
  ['Put a logo next to your site name', ['Drag “Logo and title” from Add onto your page and choose your logo.', 'Double-click the words to type your site name and a short line about it. They stay lined up in the middle of the logo.', 'To make the logo bigger or smaller, click it and drag a corner, or change Width in Style.', 'Logo made in a design app with lots of empty space round it? Click the logo, open Style and click “Trim the empty edges and make it smaller”.', 'Already have a logo and a heading? Put them in one box, click the box, and in Style choose Parts inside: “Side by side” and Line up inside: “Middle”.']],
  ['Add a picture', ['Click “Add picture” in My site to copy a picture into your images folder.', 'Drag “Image” from Add onto your page and choose the picture.', 'Type alt text that describes the picture.']],
  ['Copy a part to another page', ['Right-click the part you want (e.g. a styled button) and choose Copy. You can also press Ctrl+C, or click Copy at the top of Style.', 'Open the other page in My site. Right-click the part it should go after and choose Paste (or press Ctrl+V).', 'Its styles (and any pictures it needs) come with it, so it looks the same. Undo takes all of it away again, even after you open another page.', 'Duplicate makes a second copy just after it on the same page.']],
  ['Use the right-click menu', ['Right-click any part of your page in Design view (or in Page parts) to Copy, Paste, Duplicate or Delete it.', '“Select parent” picks the part around it, e.g. the whole navigation bar instead of one link.', 'Greyed-out choices can’t be used yet (Paste needs something copied first).', 'Keyboard: click a part, then press Shift+F10 or the menu key. Use the arrow keys and Enter; Esc closes the menu.']],
  ['Add a YouTube video', ['Drag “Video (YouTube)” from Add onto your page.', 'Copy the video’s address from YouTube and paste it into “YouTube link” in Style.', 'Online (and in Preview) the video plays in your page. Opened straight from your folder, YouTube won’t play inside a page, so it shows the video’s picture with a play button that opens it on YouTube. That is expected.']],
  ['Add a map', ['Drag “Map” from Add onto your page (e.g. your Find us page).', 'In Style, type a UK postcode (or a town or place) into “Postcode or place” and pick “How close”.', 'Click “Show on the map”. WebCraft finds the place once, now; your page then shows an OpenStreetMap map with a marker, even when opened from your folder (it needs the internet).']],
  ['Add an image gallery', ['Drag “Gallery” from Add onto your page and choose the first picture.', 'Double-click each picture to change it, and give every picture alt text.', 'Select the gallery and click “Add another picture” in Style for more.', 'In Preview (and your finished site) click a picture to see it big. Back and Next move through them; Esc closes.']],
  ['Add code (from AI)', ['Ask an AI for one part of a page (e.g. a quiz) with HTML, CSS and JavaScript together and no links to other websites. Never share personal details with an AI.', 'Drag “Add code (from AI)” from Add onto your page, paste the AI’s answer into the box and click “Tidy and add”.', 'Read “What I tidied”: WebCraft removes chat text and the page wrapper, keeps the styles inside this part only and moves the script into its own file.', 'Test it in Preview (scripts don’t run in Design view). Say in your project that you used AI.']],
  ['Add a sound (audio)', ['Drag “Audio” from Add onto your page (or click it).', 'Pick a sound from your site, or “Add a file from my computer” (MP3 is best; WAV and OGG work too). It is copied into your audio folder.', 'Press ▶ on the player to listen. To change it later, select it and click “Change file or options” in Style.']],
  ['Add a video file', ['Drag “Video file” from Add onto your page (or click it).', 'Pick a video from your site, or “Add a file from my computer” (MP4 is best; WebM works too). It is copied into your video folder.', 'Choose a width, a cover picture and a caption if you like. Press ▶ to play it, and drag the bar to jump to any point.', 'Keep videos short: Check my site warns about files over 50 MB. For YouTube videos use “Video (YouTube)”.']],
  ['Change colours and fonts', ['Click the part you want to change.', 'Open Style. Choose what to change: one part, a class, or all parts of that kind.', 'Pick a colour, font or size. Your stylesheet (css/style.css) is updated for you.']],
  ['Use a school font on your web page', ['Click the text you want to change (or “Style the whole page” for every page).', 'Open Style and click “Choose a school font…” (or pick “School fonts…” in the Font list). Search or pick a kind, e.g. Handwritten.', 'Click a font. WebCraft copies it and its licence into your fonts folder and adds it to your stylesheet, so it shows on every computer, in Preview, in the .zip and when you open the page from a folder.', 'These fonts are free to use on websites. Keep the licence file next to the font. Use one or two fonts per site, so it is easy to read.']],
  ['Change words', ['Double-click any text on the page and type.', 'Click outside the text when you have finished.']],
  ['Save your work', ['Press Save (or Ctrl+S).', 'If you opened a folder, your files are saved into it.', 'If your site is in this browser, it saves here: use ⋯ More > Download .zip to keep a copy.', 'If WebCraft says a file is busy, close other programs that have your site’s files open (and let OneDrive finish syncing), then press Save again. Download a .zip if it keeps happening.']],
  ['Open my website folder', ['Keep each website in its own folder, e.g. “My website” with your pages, css and images inside it.', 'Click “Open a folder on my computer”, go into that folder and click “Select folder”.', 'Don’t pick OneDrive, Desktop, Downloads, Documents or a whole drive (like C: or H:), or a folder that has one of those inside it. The browser blocks these and says the folder “contains system files”, even when it doesn’t. Make a new folder inside Documents (for example “My website”), move your site’s files into it and pick that folder.', 'If it still won’t open, zip your website folder and use “Open a .zip”.']],
  ['Check your site', ['Click “Check my site”.', 'Fix each problem in the list: click one to jump to it.', 'Check again until the list is empty.']],
  ['Hand in or share', ['Use ⋯ More > Download .zip.', 'The .zip has every page, picture and stylesheet, ready to open in any browser.']],
  ['Put a picture on the left, in the middle or on the right', ['Click the picture and open Style.', 'In “Size and spacing”, click Position: Left, Centre or Right. Only the picture moves: the text keeps its own line-up.', 'For Left or Right, tick “Text flows around it” if you want the text next to the picture. Click the chosen position again to take it away.']],
  ['Use my own font', ['Only use fonts you are allowed to use: the font’s licence must say you may use it on a website (for example the SIL Open Font License).', 'Click the text, open Style and click “Use my own font…” (under “Choose a school font…”). Pick a .ttf, .otf, .woff or .woff2 file and check its name.', 'WebCraft copies the file into your fonts folder and adds it to your stylesheet. It is then in the Font list under “In your site”.', 'Fonts your page links from Google Fonts are in the Font list too. They only show when the computer is online.']],
  ['Open a .zip by dragging it', ['Drag a .zip of a website from your computer onto the welcome card or onto My site.', 'Drop it when you see “Drop your .zip here to open it”. It opens just like “Open a .zip”.']],
  ['Make the side panels wider or narrower', ['Drag the edge between My site and your page, or between your page and Add / Style.', 'Double-click the edge to put the panel back to its normal width. WebCraft remembers the widths in this browser.']],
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
      <details className="about"><summary>About WebCraft</summary>
        <p>WebCraft is a free visual web page editor for students. It runs fully in your browser and works offline after the first visit.</p>
        <p>Built with <a href="https://grapesjs.com" target="_blank" rel="noopener">GrapesJS</a> (BSD-3-Clause) and <a href="https://codemirror.net" target="_blank" rel="noopener">CodeMirror</a> (MIT). WebCraft is MIT licensed: <a href="https://github.com/jconnolly84/webcraft" target="_blank" rel="noopener">source code</a>.</p>
        <p><a href="./licences.txt" target="_blank" rel="noopener">Licences</a> of WebCraft and the software it is built with (GrapesJS, CodeMirror, React, JSZip).</p>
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
        <p className="all-good">✓ No problems found. Every link, picture, sound, video, alt text and page title checks out.</p>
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

// ---------- Sound and video chooser ----------

const MB = 1024 * 1024;

/** Copy sound/video files from the computer into audio/ or video/. Returns [added paths, problems]. */
export async function addMediaFiles(files: FileList | File[], kind: 'audio' | 'video'): Promise<[string[], string[]]> {
  const ok = kind === 'audio' ? PLAYABLE_AUDIO : PLAYABLE_VIDEO;
  const added: string[] = [], problems: string[] = [];
  for (const f of Array.from(files)) {
    const e = ext(f.name);
    if (!ok.includes(e)) {
      problems.push(`${f.name} can't be used: choose ${kind === 'audio' ? 'an MP3, WAV or OGG sound' : 'an MP4 or WebM video'}${['mov', 'avi', 'wmv', 'mkv'].includes(e) ? ' (convert it to MP4 first)' : ''}.`);
      continue;
    }
    if (f.size > 300 * MB) { problems.push(`${f.name} is too big (${Math.round(f.size / MB)} MB). Use a shorter or smaller file.`); continue; }
    let name = `${slug(f.name)}.${e}`;
    let n = 2;
    while (site.has(`${kind}/${name}`)) name = `${slug(f.name)}-${n++}.${e}`;
    const path = `${kind}/${name}`;
    site.write(path, f);
    added.push(path);
  }
  await site.flush();
  return [added, problems];
}

function fileSize(path: string | null): number {
  const d = path ? site.read(path) : undefined;
  return d === undefined ? 0 : typeof d === 'string' ? d.length : d.size;
}
function sizeLabel(path: string) {
  const n = fileSize(path);
  return n >= MB ? `${(n / MB).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`;
}

interface MediaProps {
  kind: 'audio' | 'video';
  isNew: boolean;
  initial: MediaOptions;
  onDone: (o: MediaOptions | null) => void;
}

export function MediaModal({ kind, isNew, initial, onDone }: MediaProps) {
  const [o, setO] = useState<MediaOptions>(initial);
  const [msg, setMsg] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);
  const ok = kind === 'audio' ? PLAYABLE_AUDIO : PLAYABLE_VIDEO;
  const files = site.paths().filter(p => ok.includes(ext(p)));
  const pictures = site.paths().filter(isImage);
  const set = (patch: Partial<MediaOptions>) => setO(prev => ({ ...prev, ...patch }));
  const word = kind === 'audio' ? 'sound' : 'video';
  const chosenSize = fileSize(o.path);

  return (
    <div className="modal-backdrop">
      <form className="modal picture-modal media-modal" role="dialog" aria-modal="true" aria-labelledby="media-title" onSubmit={e => { e.preventDefault(); onDone(o); }}>
        <h2 id="media-title">{isNew ? `Choose a ${word}` : `Change the ${word}`}</h2>
        <div className="media-list" aria-label={`${word} files in your site`}>
          {files.length === 0 && <p className="hint">Your site has no {word} files yet. Add one from your computer.</p>}
          {files.map(p => (
            <button key={p} type="button" aria-pressed={o.path === p} className={'media-item' + (o.path === p ? ' chosen' : '')} onClick={() => set({ path: p })} title={p}>
              <Icon name={kind} /><span className="media-name">{p}</span><small>{sizeLabel(p)}</small>
            </button>
          ))}
        </div>
        <button type="button" className="btn-plain wide" onClick={() => fileRef.current?.click()} title={`Copy a ${word} from your computer into your ${kind} folder`}>
          <Icon name="plus" /> Add a file from my computer ({kind === 'audio' ? 'MP3, WAV or OGG' : 'MP4 or WebM'})…
        </button>
        <input ref={fileRef} type="file" hidden accept={kind === 'audio' ? '.mp3,.wav,.ogg,audio/mpeg,audio/wav,audio/ogg' : '.mp4,.webm,video/mp4,video/webm'} onChange={async e => {
          if (!e.target.files?.length) return;
          const [added, problems] = await addMediaFiles(e.target.files, kind);
          if (added[0]) set({ path: added[0] });
          setMsg([...added.map(a => `Added ${a}.`), ...problems].join(' '));
          e.target.value = '';
        }} />
        {msg && <p className="hint" role="status">{msg}</p>}
        {chosenSize > BIG_MEDIA && <p className="warn">This file is big ({Math.round(chosenSize / MB)} MB), so your page will load slowly. Try a shorter clip{kind === 'video' ? ' or a smaller MP4 (e.g. 720p)' : ' or an MP3'}.</p>}

        <div className="media-options">
          {kind === 'video' && (
            <>
              <label className="field"><span>Width</span>
                <select value={o.width} onChange={e => set({ width: e.target.value })}>
                  <option value="">Full width (fits the page)</option><option value="640">Large (640 px)</option><option value="480">Medium (480 px)</option><option value="320">Small (320 px)</option>
                  {o.width && !['640', '480', '320'].includes(o.width) && <option value={o.width}>{o.width} px</option>}
                </select>
              </label>
              <label className="field" title="A picture shown before the video starts"><span>Cover picture (optional)</span>
                <select value={o.poster || ''} onChange={e => set({ poster: e.target.value || null })}>
                  <option value="">None (shows the first frame)</option>
                  {pictures.map(p => <option key={p} value={p}>{p}</option>)}
                </select>
              </label>
            </>
          )}
          <label className="field" title="Words shown under the player"><span>Caption (optional)</span>
            <input value={o.caption} onChange={e => set({ caption: e.target.value })} placeholder={kind === 'audio' ? 'e.g. Our school song' : 'e.g. Our trip to the science museum'} />
          </label>
          <label className="check"><input type="checkbox" checked={o.loop} onChange={e => set({ loop: e.target.checked })} /> Play again from the start when it ends (loop)</label>
          {kind === 'video' && <label className="check" title="Browsers only let videos start by themselves with the sound off"><input type="checkbox" checked={o.autoplay} onChange={e => set({ autoplay: e.target.checked })} /> Start playing by itself, with the sound off</label>}
        </div>
        <div className="dialog-actions">
          <button type="button" className="btn-plain" onClick={() => onDone(null)}>{isNew ? 'Not now' : 'Cancel'}</button>
          <button type="submit" className="btn-primary" disabled={!o.path}>Use this {word}</button>
        </div>
      </form>
    </div>
  );
}

// ---------- Add code (from AI) ----------

export function AiCodeModal({ cmp, onClose }: { cmp: Component; onClose: (added: boolean) => void }) {
  const [text, setText] = useState('');
  const [keep, setKeep] = useState(false);
  const [result, setResult] = useState<AiCleanResult | null>(null);
  const tidy = () => {
    const r = ctl.addAiCode(cmp, text, keep);
    setResult(r);
  };
  const worked = !!result && (!!result.html || !!result.js);
  return (
    <div className="modal-backdrop">
      <div className="modal picture-modal ai-modal" role="dialog" aria-modal="true" aria-labelledby="ai-title">
        <h2 id="ai-title">Add code (from AI)</h2>
        {!worked && (
          <>
            <p className="hint">Ask an AI for one part of a page (for example a quiz) with the HTML, CSS and JavaScript together and no links to other websites. Copy its whole answer and paste it here. WebCraft tidies it so it works inside your page and can't break the rest of your site.</p>
            <label className="field"><span>Paste the code here</span>
              <textarea className="ai-paste" rows={12} value={text} onChange={e => setText(e.target.value)} spellCheck={false} placeholder="Paste the AI's answer here (the code box, or the whole answer)" autoFocus />
            </label>
            <label className="check" title="Only if the code really needs a library from the internet. Your site will then need the internet to work."><input type="checkbox" checked={keep} onChange={e => setKeep(e.target.checked)} /> Keep links to code on the internet (not recommended)</label>
            {result && <p className="warn" role="alert">{result.problems.join(' ') || 'There was no code to add.'}</p>}
            <div className="dialog-actions">
              <button type="button" className="btn-plain" onClick={() => onClose(false)}>Cancel</button>
              <button type="button" className="btn-primary" disabled={!text.trim()} onClick={tidy}>Tidy and add</button>
            </div>
          </>
        )}
        {worked && result && (
          <>
            <h3>What I tidied</h3>
            {result.tidied.length ? <ul className="ai-list">{result.tidied.map((t, i) => <li key={i}>{t}</li>)}</ul> : <p className="hint">Nothing needed tidying.</p>}
            {result.problems.length > 0 && (<><h3>Please check</h3><ul className="ai-list warn">{result.problems.map((t, i) => <li key={i}>{t}</li>)}</ul></>)}
            <p className="hint">Now click Preview and test it: try every button and answer. Scripts from AI run in Preview and on your finished site, not in Design view.</p>
            <div className="dialog-actions">
              <button type="button" className="btn-primary" onClick={() => onClose(true)} autoFocus>Done</button>
            </div>
          </>
        )}
      </div>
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

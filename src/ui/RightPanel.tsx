import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { Component } from 'grapesjs';
import { ctl } from '../editor/controller';
import { SIMPLE_BLOCKS } from '../editor/blocks';
import { site } from '../lib/site';
import { clipboard, copySelected, pasteClipboard, duplicateSelected } from '../editor/clipboard';
import { Icon } from './icons';
import { isImage, relativePath, resolveRef } from '../lib/paths';
import { addSchoolFont, firstFamily, type SchoolFamily } from '../lib/schoolFonts';
import { addOwnFont, familyFromFile, linkedGoogleFamilies, siteFontFamilies } from '../lib/siteFonts';
import { promptDialog } from './dialogs';
import { FontPicker } from './FontPicker';
import { findPlace, mapUrls, type MapZoom } from '../lib/map';
import { canTrim, sizeText, trimPicture } from '../lib/trimPicture';

export type RightTab = 'add' | 'style' | 'allstyles' | 'settings' | 'layers';

interface Props {
  more: boolean;
  tab: RightTab;
  setTab: (t: RightTab) => void;
  version: number;
  onChangePicture: (cmp: Component) => void;
  onChangeMedia: (cmp: Component) => void;
  mounts: { styles: React.RefObject<HTMLDivElement | null>; layers: React.RefObject<HTMLDivElement | null>; traits: React.RefObject<HTMLDivElement | null>; selectors: React.RefObject<HTMLDivElement | null> };
  editorReady: boolean;
}

const FONTS = [
  ['', 'Same as the page'], ['Arial, Helvetica, sans-serif', 'Arial'], ['Verdana, Geneva, sans-serif', 'Verdana'],
  ['Tahoma, Geneva, sans-serif', 'Tahoma'], ['"Trebuchet MS", Helvetica, sans-serif', 'Trebuchet MS'],
  ['Georgia, serif', 'Georgia'], ['"Times New Roman", Times, serif', 'Times New Roman'],
  ['"Courier New", Courier, monospace', 'Courier New'], ['Impact, Charcoal, sans-serif', 'Impact'],
  ['"Comic Sans MS", "Comic Sans", cursive', 'Comic Sans MS'],
];
const SIZES = ['', '12px', '14px', '16px', '18px', '20px', '24px', '28px', '32px', '40px', '48px', '64px'];
const SPACING: [string, string][] = [['', 'Not set'], ['0', 'None'], ['8px', 'Small'], ['16px', 'Medium'], ['32px', 'Large']];
const CORNERS: [string, string][] = [['', 'Not set'], ['0', 'Square'], ['6px', 'Slightly round'], ['16px', 'Round'], ['999px', 'Pill / circle']];
const WIDTHS: [string, string][] = [['', 'Not set'], ['auto', 'Automatic'], ['25%', 'Quarter'], ['50%', 'Half'], ['75%', 'Three quarters'], ['100%', 'Full width']];

function toHex(c: string | undefined): string {
  if (!c) return '#000000';
  const ctx = document.createElement('canvas').getContext('2d')!;
  ctx.fillStyle = '#000000';
  ctx.fillStyle = c;
  const v = ctx.fillStyle;
  return v.startsWith('#') ? v : '#000000';
}

type PicAlign = '' | 'left' | 'center' | 'right';

/** Where a picture sits, from its CSS (display:block + auto margins, or float to let text flow around it). */
function pictureAlign(s: Record<string, string>): { where: PicAlign; wrap: boolean } {
  if (s.float === 'left' || s.float === 'right') return { where: s.float, wrap: true };
  if (s.display !== 'block') return { where: '', wrap: false };
  const l = s['margin-left'], r = s['margin-right'];
  if (l === 'auto' && r === 'auto') return { where: 'center', wrap: false };
  if (l === 'auto') return { where: 'right', wrap: false };
  if (r === 'auto') return { where: 'left', wrap: false };
  return { where: '', wrap: false };
}

/** The CSS for a picture position ('' takes it away again). Text alignment is not touched. */
function PIC_ALIGN_CSS(where: PicAlign, wrap: boolean): Record<string, string> {
  if (!where) return { display: '', float: '', 'margin-left': '', 'margin-right': '' };
  if (wrap && where !== 'center') return { display: '', float: where, 'margin-left': where === 'right' ? '16px' : '', 'margin-right': where === 'left' ? '16px' : '' };
  return { display: 'block', float: '', 'margin-left': where === 'left' ? '0' : 'auto', 'margin-right': where === 'right' ? '0' : 'auto' };
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return <fieldset className="style-section"><legend>{title}</legend>{children}</fieldset>;
}

function Choice({ label, value, options, onChange, title }: { label: string; value: string; options: [string, string][]; onChange: (v: string) => void; title?: string }) {
  return (
    <label className="field" title={title}>
      <span>{label}</span>
      <select value={options.some(o => o[0] === value) ? value : '__custom'} onChange={e => e.target.value !== '__custom' && onChange(e.target.value)}>
        {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        {!options.some(o => o[0] === value) && <option value="__custom">{value}</option>}
      </select>
    </label>
  );
}

function ColourField({ label, value, onChange, title }: { label: string; value: string | undefined; onChange: (v: string) => void; title: string }) {
  return (
    <div className="field colour-field" title={title}>
      <span>{label}</span>
      <div className="row-inline">
        <input type="color" aria-label={label} value={toHex(value)} onChange={e => onChange(e.target.value)} />
        <code>{value || 'not set'}</code>
        {value && <button type="button" className="btn-small" onClick={() => onChange('')} title={`Remove the ${label.toLowerCase()}`}>Clear</button>}
      </div>
    </div>
  );
}

/** First part inside c (at any depth) with this tag. (GrapesJS's find() can't see iframes.) */
function findTag(c: Component, tag: string): Component | undefined {
  for (const k of c.components().models as Component[]) {
    if ((k.get('tagName') || '').toLowerCase() === tag) return k;
    const r = findTag(k, tag);
    if (r) return r;
  }
  return undefined;
}

/** The nearest part (this one or a parent) with the given class. */
function boxWith(c: Component, cls: string): Component | null {
  let x: Component | undefined = c;
  while (x) { if (x.getClasses?.().includes(cls)) return x; x = x.parent(); }
  return null;
}

function MapSettings({ box }: { box: Component }) {
  const a = box.getAttributes();
  const [place, setPlace] = useState<string>(a['data-place'] || '');
  const [zoom, setZoom] = useState<MapZoom>((a['data-zoom'] as MapZoom) || 'street');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { const at = box.getAttributes(); setPlace(at['data-place'] || ''); setZoom((at['data-zoom'] as MapZoom) || 'street'); setMsg(''); }, [box]);
  const show = async () => {
    if (!place.trim() || busy) return;
    setBusy(true); setMsg('Finding it…');
    try {
      const p = await findPlace(place);
      if (!p) { setMsg("We couldn't find that. Check the postcode (for example SW1A 1AA) or type a town name."); return; }
      const u = mapUrls(p, zoom);
      box.addAttributes({ 'data-place': p.label, 'data-zoom': zoom });
      const ifr = findTag(box, 'iframe');
      if (ifr) { ifr.set?.('src', u.embed); ifr.addAttributes({ src: u.embed, title: `Map of ${p.label}` }); }
      box.find('a')[0]?.addAttributes({ href: u.link, target: '_blank', rel: 'noopener' });
      setPlace(p.label);
      ctl.designToCode();
      setMsg(`The map now shows ${p.label}.`);
    } catch { setMsg('Finding a place needs the internet. Try again when you are online.'); } finally { setBusy(false); }
  };
  return (
    <Section title="Map">
      <label className="field" title="Type a UK postcode, or the name of a town or place">
        <span>Postcode or place</span>
        <input value={place} placeholder="e.g. SW1A 1AA" onChange={e => setPlace(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') show(); }} />
      </label>
      <label className="field" title="How much of the area around it to show">
        <span>How close</span>
        <select value={zoom} onChange={e => setZoom(e.target.value as MapZoom)}>
          <option value="street">Street</option><option value="area">Local area</option><option value="town">Whole town</option>
        </select>
      </label>
      <button type="button" className="btn-primary wide" disabled={busy || !place.trim()} onClick={show}>Show on the map</button>
      {msg && <p className="hint" role="status">{msg}</p>}
      <p className="hint">WebCraft finds the place once, now. Your page then shows the map from OpenStreetMap, even when you open it from your folder (it needs the internet).</p>
    </Section>
  );
}

function GallerySettings({ box, onChangePicture }: { box: Component; onChangePicture: (c: Component) => void }) {
  const count = box.find('img').length;
  const addOne = () => {
    const added = box.append('<img alt="">') as unknown as Component[];
    const img = Array.isArray(added) ? added[0] : (added as unknown as Component);
    ctl.designToCode();
    if (img) onChangePicture(img);
  };
  return (
    <Section title="Gallery">
      <p className="hint">{count} picture{count === 1 ? '' : 's'}. Double-click a picture to change it, and give each one alt text. On your finished page, clicking a picture shows it big, with Back and Next.</p>
      <button type="button" className="btn-primary wide" onClick={addOne} title="Add one more picture to this gallery">Add another picture</button>
    </Section>
  );
}

function ElementSettings({ cmp, onChangePicture, onChangeMedia }: { cmp: Component; onChangePicture: (c: Component) => void; onChangeMedia: (c: Component) => void }) {
  const tag = (cmp.get('tagName') || '').toLowerCase();
  const type = cmp.get('type');
  const attrs = cmp.getAttributes();
  const [alt, setAlt] = useState<string>(attrs.alt || '');
  const [href, setHref] = useState<string>(attrs.href || '');
  const [yt, setYt] = useState('');
  const [trimming, setTrimming] = useState(false);
  useEffect(() => { setAlt(cmp.getAttributes().alt || ''); setHref(cmp.getAttributes().href || ''); }, [cmp]);

  const mapBox = boxWith(cmp, 'map-wrap');
  const aiBox = boxWith(cmp, 'wc-ai');
  if (aiBox) return (
    <Section title="Code from AI">
      <p className="hint">This part holds code an AI made. Its styles only apply inside it. Test it in Preview.</p>
      <button type="button" className="btn-primary wide" onClick={() => ctl.onAiCode?.(aiBox)} title="Paste a new version of the code from the AI">Paste new code</button>
    </Section>
  );
  if (mapBox) return <MapSettings box={mapBox} />;
  const gallery = boxWith(cmp, 'gallery');
  if (gallery && !(type === 'image' || tag === 'img')) return <GallerySettings box={gallery} onChangePicture={onChangePicture} />;
  if (type === 'image' || tag === 'img') {
    return (
      <>
      <Section title="Picture">
        <button type="button" className="btn-primary wide" onClick={() => onChangePicture(cmp)} title="Choose a different picture from your images folder">Change picture</button>
        <label className="field" title="Describe the picture for people who can't see it. Screen readers read this out.">
          <span>Alt text (describe the picture)</span>
          <input value={alt} placeholder="e.g. A red bike leaning on a wall" onChange={e => { setAlt(e.target.value); cmp.addAttributes({ alt: e.target.value }); ctl.designToCode(); }} />
        </label>
        {!alt.trim() && <p className="warn">Add alt text: it is needed for accessibility.</p>}
        {(() => {
          const src = String(cmp.getAttributes().src || cmp.get('src') || '');
          const path = src && ctl.pagePath ? resolveRef(ctl.pagePath, src) : '';
          if (!path || !canTrim(path) || !site.has(path)) return null;
          const trim = async () => {
            setTrimming(true);
            try {
              const r = await trimPicture(path);
              if (!r.path) { say('This picture has no empty edges to trim, and it is already a good size.'); return; }
              ctl.setImage(cmp, r.path, cmp.getAttributes().alt || '');
              await site.flush();
              say(`Trimmed: ${r.before.w} × ${r.before.h} → ${r.after.w} × ${r.after.h} pixels (${sizeText(r.before.bytes)} → ${sizeText(r.after.bytes)}). Saved as ${r.path}; the original is still in your site. You may want to resize it on the page now.`);
            } catch (e) {
              say(`Could not trim the picture: ${(e as Error).message}`);
            } finally { setTrimming(false); }
          };
          return (
            <button type="button" className="btn-plain wide" disabled={trimming} onClick={() => void trim()}
              title="Cut off the empty space around the picture (e.g. round a logo) and make the file a sensible size for a web page. Saves a new copy; the original is kept.">
              {trimming ? 'Trimming…' : 'Trim the empty edges and make it smaller'}
            </button>
          );
        })()}
      </Section>
      {gallery && <GallerySettings box={gallery} onChangePicture={onChangePicture} />}
      </>
    );
  }
  if (tag === 'audio' || tag === 'video') {
    const info = ctl.mediaInfo(cmp);
    const word = tag === 'audio' ? 'Sound' : 'Video';
    return (
      <Section title={word}>
        <p className="media-file">{info.path ? <><Icon name={tag} size={18} /> {info.path}</> : <span className="warn">No file chosen yet.</span>}</p>
        <button type="button" className="btn-primary wide" onClick={() => onChangeMedia(cmp)} title={`Choose a different ${word.toLowerCase()} file, caption, loop${tag === 'video' ? ', width or cover picture' : ''}`}>Change file or options</button>
        <p className="hint">Press ▶ on the player to play it here. Drag its bar to jump.</p>
      </Section>
    );
  }
  const linkCmp = tag === 'a' ? cmp : null;
  if (linkCmp) {
    const pages = ctl.pageLinkOptions();
    const target = attrs.target === '_blank';
    return (
      <Section title="Link">
        <label className="field" title="Pick one of your pages, or type a web address">
          <span>Link goes to</span>
          <select value={pages.some(p => p.href === href) ? href : '__other'} onChange={e => { if (e.target.value === '__other') return; setHref(e.target.value); linkCmp.addAttributes({ href: e.target.value }); ctl.designToCode(); }}>
            {pages.map(p => <option key={p.href} value={p.href}>{p.label}</option>)}
            <option value="__other">Another address (type it below)</option>
          </select>
        </label>
        <label className="field">
          <span>Address</span>
          <input value={href} placeholder="about.html or https://…" onChange={e => { setHref(e.target.value); linkCmp.addAttributes({ href: e.target.value }); ctl.designToCode(); }} />
        </label>
        <label className="check" title="Opens the link in a new browser tab">
          <input type="checkbox" checked={target} onChange={e => { if (e.target.checked) linkCmp.addAttributes({ target: '_blank', rel: 'noopener' }); else { linkCmp.removeAttributes(['target', 'rel']); } ctl.designToCode(); }} /> Open in a new tab
        </label>
        <p className="hint">Double-click the link on the page to change its words.</p>
      </Section>
    );
  }
  const frame = type === 'video' || tag === 'iframe' ? cmp : findTag(cmp, 'iframe');
  if (frame) {
    const setVideo = (url: string) => {
      setYt(url);
      const m = /(?:youtu\.be\/|v=|embed\/|shorts\/)([\w-]{11})/.exec(url);
      if (!m) return;
      if (frame.get('type') === 'video') frame.set({ provider: 'ytnc', videoId: m[1] });
      else { const src = `https://www.youtube-nocookie.com/embed/${m[1]}`; frame.set?.('src', src); frame.addAttributes({ src, referrerpolicy: 'strict-origin-when-cross-origin' }); }
      ctl.designToCode();
      ctl.ensureRuntime();
    };
    return (
      <Section title="Video">
        <label className="field" title="Copy the address of a YouTube video and paste it here">
          <span>YouTube link</span>
          <input value={yt} placeholder="https://www.youtube.com/watch?v=…" onChange={e => setVideo(e.target.value)} />
        </label>
        <p className="hint">The video plays in Preview when you are online. Opened from your folder, it shows the video's picture, which opens it on YouTube.</p>
      </Section>
    );
  }
  return null;
}

const say = (m: string) => ctl.onNotice?.(m);

/** Copy / Paste / Duplicate for the selected part. */
function PartActions() {
  return (
    <div className="part-actions" role="group" aria-label="Copy and paste">
      <button type="button" onClick={() => say(copySelected())} title="Copy this part with its styles (Ctrl+C). Then open any page and Paste."><Icon name="copy" size={18} /> Copy</button>
      <button type="button" onClick={() => say(pasteClipboard())} disabled={!clipboard.clip} title={clipboard.clip ? `Paste “${clipboard.clip.label}” after this part (Ctrl+V)` : 'Copy something first'}><Icon name="paste" size={18} /> Paste</button>
      <button type="button" onClick={() => say(duplicateSelected())} title="Make a copy of this part just after it, on this page"><Icon name="duplicate" size={18} /> Duplicate</button>
    </div>
  );
}

/** Shown in Add (and Style when nothing is selected) while something is copied. */
function PasteCard() {
  const clip = clipboard.clip;
  if (!clip) return null;
  return (
    <button type="button" className="paste-card" onClick={() => say(pasteClipboard())} title="Paste it after the selected part, or at the end of the page (Ctrl+V)">
      <Icon name="paste" size={22} /><span><strong>Paste</strong> {clip.label}<small>copied from {clip.from}{clip.siteName !== site.name ? ` (${clip.siteName})` : ''}</small></span>
    </button>
  );
}

function SimpleStyle({ cmp, onChangePicture, onChangeMedia }: { cmp: Component | undefined; onChangePicture: (c: Component) => void; onChangeMedia: (c: Component) => void }) {
  const [targetSel, setTargetSel] = useState<string>('');
  const [, force] = useState(0);
  const [picker, setPicker] = useState(false);
  const editor = ctl.editor;
  const wrapper = editor?.getWrapper();
  const targets = cmp ? (cmp === wrapper ? [{ selector: 'body', label: 'The whole page', note: 'Changes the background and text of every page that uses this stylesheet.' }] : ctl.styleTargets(cmp)) : [];
  const selKey = cmp ? cmp.cid : '';
  useEffect(() => { setTargetSel(targets[0]?.selector || ''); }, [selKey]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!cmp) {
    return (
      <div className="style-empty">
        <p><strong>Click something on your page</strong> to change how it looks.</p>
        {clipboard.clip && <PasteCard />}
        <button type="button" className="btn-plain wide" onClick={() => wrapper && editor?.select(wrapper)} title="Change the background colour and text of the whole page">Style the whole page</button>
      </div>
    );
  }
  const target = targets.find(t => t.selector === targetSel) || targets[0];
  const style = target ? ctl.getStyle(target.selector) : {};
  const set = (prop: string, value: string) => {
    if (!target) return;
    let sel = target.selector;
    if (sel === '__new__') { sel = ctl.resolveTarget(cmp, sel); setTargetSel(sel); }
    ctl.setStyle(sel, prop, value);
    force(n => n + 1);
  };
  const setMany = (values: Record<string, string>) => {
    if (!target) return;
    let sel = target.selector;
    if (sel === '__new__') { sel = ctl.resolveTarget(cmp, sel); setTargetSel(sel); }
    ctl.setStyles(sel, values);
    force(n => n + 1);
  };
  const isPicture = (cmp.get('tagName') || '').toLowerCase() === 'img';
  // Boxes that hold other parts can put them side by side (flexbox), e.g. a logo next to a heading.
  const isBox = /^(div|section|header|footer|main|article|aside|nav|figure|form)$/.test((cmp.get('tagName') || 'div').toLowerCase())
    && cmp !== wrapper && cmp.components().length > 1;
  const shown = isBox ? cmp.getEl()?.ownerDocument.defaultView?.getComputedStyle(cmp.getEl()!) : undefined;
  const sideBySide = !!shown && /flex$/.test(shown.display) && !/^column/.test(shown.flexDirection);
  const lineUp = shown && sideBySide ? (shown.alignItems === 'center' ? 'center' : shown.alignItems === 'flex-end' || shown.alignItems === 'end' ? 'flex-end' : shown.alignItems === 'flex-start' || shown.alignItems === 'start' ? 'flex-start' : '') : '';
  const setArrange = (side: boolean) => {
    if (side === sideBySide) return;
    if (side) setMany({ display: 'flex', 'flex-direction': '', 'flex-wrap': 'wrap', 'align-items': style['align-items'] || 'center', gap: style.gap || '16px' });
    else setMany({ display: style.display === 'flex' ? '' : 'block', 'flex-wrap': '', 'align-items': '', gap: '' });
    // A rule elsewhere (e.g. a class) may still make it side by side.
    window.setTimeout(() => {
      const el = cmp.getEl();
      if (!side && el && /flex$/.test(getComputedStyle(el).display) && target) setMany({ display: 'block' });
    }, 50);
  };
  const position = pictureAlign(style);
  const setPosition = (where: PicAlign, wrap: boolean) => {
    if (where === position.where && wrap === position.wrap) where = '';
    setMany(PIC_ALIGN_CSS(where, wrap));
  };
  const cssPath = ctl.cssPath;
  const pictures = site.paths().filter(isImage);
  const bgImg = /url\(\s*['"]?([^'")]+)['"]?\s*\)/.exec(style['background-image'] || '')?.[1] || '';
  const bgPath = bgImg && cssPath ? resolveRef(cssPath, bgImg) : '';
  const deviceNote = ctl.device !== 'desktop' ? `These changes only apply on ${ctl.device === 'mobile' ? 'phone' : 'tablet'}-sized screens.` : '';
  const name = ctl.friendlyName(cmp);
  const fontValue = style['font-family'] || '';
  const systemFont = FONTS.some(f => f[0] === fontValue);
  const schoolName = fontValue && !systemFont ? firstFamily(fontValue) : '';
  // Fonts the site already has (@font-face: school fonts and own fonts) and fonts it links from Google Fonts.
  const siteFams = siteFontFamilies(ctl.pagePath);
  const googleFams = linkedGoogleFamilies(ctl.pagePath).filter(g => !siteFams.some(f => f.toLowerCase() === g.toLowerCase()));
  const curFirst = schoolName.toLowerCase();
  const famValue = (fam: string) => (curFirst === fam.toLowerCase() ? fontValue : `'${fam.replace(/'/g, "\\'")}', sans-serif`);
  const listed = systemFont || [...siteFams, ...googleFams].some(f => f.toLowerCase() === curFirst);
  const fromGoogle = googleFams.find(f => f.toLowerCase() === curFirst);
  const pickOwnFont = async (file: File) => {
    const name = await promptDialog('Use my own font', 'Font name', familyFromFile(file.name),
      <><p>Only use fonts you're allowed to use: check the font's licence says you may use it on a website (for example “SIL Open Font License”, or “free for commercial use”).</p><p>WebCraft copies <strong>{file.name}</strong> into your site's <code>fonts</code> folder, so it works anywhere, even offline.</p></>, 'Add font');
    if (!name || !name.trim()) return;
    try {
      const cssPath = ctl.ensureStylesheet();
      const r = await addOwnFont(file, name.trim(), cssPath);
      await site.flush();
      set('font-family', r.value);
      ctl.refreshFonts();
      say(`Font: ${name.trim()}. Copied ${file.name} into ${r.path.split('/').slice(0, 2).join('/')}/${r.ruleAdded ? ` and added it to ${cssPath}.` : '.'}`);
    } catch (e) {
      say(`Could not add the font: ${(e as Error).message}`);
    }
  };
  const pickSchool = async (f: SchoolFamily) => {
    setPicker(false);
    try {
      const cssPath = ctl.ensureStylesheet();
      const r = await addSchoolFont(f, cssPath);
      await site.flush();
      set('font-family', r.value);
      ctl.refreshFonts();
      say(`Font: ${f.family}.${r.added.length ? ` Copied it and its licence into ${r.added[0].split('/').slice(0, 2).join('/')}/` : ''}${r.rulesAdded ? ` and added it to ${cssPath}.` : ''}`);
    } catch (e) {
      say(`Could not add the font ${f.family}: ${(e as Error).message}`);
    }
  };

  return (
    <div className="simple-style">
      <p className="selected-name">Selected: <strong>{name}</strong></p>
      {cmp !== wrapper && <PartActions />}
      <ElementSettings cmp={cmp} onChangePicture={onChangePicture} onChangeMedia={onChangeMedia} />
      <label className="field" title="Choose what your changes apply to">
        <span>Apply changes to</span>
        <select value={target?.selector} onChange={e => setTargetSel(e.target.value)}>
          {targets.map(t => <option key={t.selector} value={t.selector}>{t.label}</option>)}
        </select>
      </label>
      <p className="hint">{target?.note} {deviceNote && <strong>{deviceNote}</strong>}</p>

      <Section title="Text">
        <label className="field" title="The font (typeface) of the text">
          <span>Font</span>
          <select value={listed ? fontValue : '__c'} onChange={e => { const v = e.target.value; if (v === '__school') setPicker(true); else if (v !== '__c') set('font-family', v); }}>
            {FONTS.map(([v, l]) => <option key={l} value={v}>{l}</option>)}
            {siteFams.length > 0 && <optgroup label="In your site">{siteFams.map(f => <option key={'s' + f} value={famValue(f)}>{f}</option>)}</optgroup>}
            {googleFams.length > 0 && <optgroup label="Linked from Google Fonts (need the internet)">{googleFams.map(f => <option key={'g' + f} value={famValue(f)}>{f}</option>)}</optgroup>}
            {!listed && <option value="__c">{schoolName || fontValue}</option>}
            <option value="__school">School fonts…</option>
          </select>
        </label>
        {fromGoogle && <p className="hint">“{fromGoogle}” comes from Google Fonts (your page links to it), so it only shows when the computer is online.</p>}
        <button type="button" className="btn-plain wide" onClick={() => setPicker(true)} title="Choose from the school fonts (the same fonts as PhotoCraft and VectorCraft). WebCraft copies the font into your site.">Choose a school font…</button>
        <label className="btn-plain wide file-btn" title="Add a font file from your computer (.ttf, .otf, .woff or .woff2). Only use fonts you're allowed to use.">
          Use my own font…
          <input type="file" accept=".ttf,.otf,.woff,.woff2,font/ttf,font/otf,font/woff,font/woff2" className="visually-hidden" onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void pickOwnFont(f); }} />
        </label>
        {picker && <FontPicker current={schoolName} onPick={pickSchool} onClose={() => setPicker(false)} />}
        <Choice label="Size" title="How big the text is" value={style['font-size'] || ''} options={SIZES.map(s => [s, s || 'Not set'])} onChange={v => set('font-size', v)} />
        <ColourField label="Text colour" title="The colour of the text" value={style.color} onChange={v => set('color', v)} />
        <div className="field" title="Line the text up on the left, in the middle or on the right">
          <span>Line up</span>
          <div className="seg">
            {[['left', 'Left'], ['center', 'Centre'], ['right', 'Right']].map(([v, l]) => (
              <button key={v} type="button" aria-pressed={style['text-align'] === v} onClick={() => set('text-align', style['text-align'] === v ? '' : v)}>{l}</button>
            ))}
          </div>
        </div>
        <label className="check"><input type="checkbox" checked={style['font-weight'] === 'bold' || style['font-weight'] === '700'} onChange={e => set('font-weight', e.target.checked ? 'bold' : '')} /> Bold</label>
      </Section>

      <Section title="Background">
        <ColourField label="Background colour" title="The colour behind this part" value={style['background-color'] || (style.background && !style.background.includes('url') ? style.background : undefined)} onChange={v => { if (style.background && !style.background.includes('url')) set('background', ''); set('background-color', v); }} />
        <label className="field" title="Use a picture from your site as the background">
          <span>Background picture</span>
          <select value={bgPath || ''} onChange={e => {
            const p = e.target.value;
            if (!p) { set('background-image', ''); return; }
            const from = cssPath || 'css/style.css';
            set('background-image', `url("${relativePath(from, p)}")`);
            if (!style['background-size']) set('background-size', 'cover');
          }}>
            <option value="">None</option>
            {pictures.map(p => <option key={p} value={p}>{p}</option>)}
          </select>
        </label>
      </Section>

      <Section title="Size and spacing">
        {isPicture && (
          <div className="field" title="Put the picture on the left, in the middle or on the right. The text keeps its own line-up.">
            <span>Position</span>
            <div className="seg">
              {([['left', 'Left'], ['center', 'Centre'], ['right', 'Right']] as [PicAlign, string][]).map(([v, l]) => (
                <button key={v} type="button" aria-pressed={position.where === v} onClick={() => setPosition(v, v === 'center' ? false : position.wrap)}>{l}</button>
              ))}
            </div>
          </div>
        )}
        {isPicture && (position.where === 'left' || position.where === 'right') && (
          <label className="check" title="Let the text next to the picture flow around it"><input type="checkbox" checked={position.wrap} onChange={e => setPosition(position.where, e.target.checked)} /> Text flows around it</label>
        )}
        {isBox && (
          <div className="field" title="Put the parts inside this box one under another, or side by side (e.g. a logo next to a heading)">
            <span>Parts inside</span>
            <div className="seg">
              <button type="button" aria-pressed={!sideBySide} onClick={() => setArrange(false)}>One under another</button>
              <button type="button" aria-pressed={sideBySide} onClick={() => setArrange(true)}>Side by side</button>
            </div>
          </div>
        )}
        {isBox && sideBySide && (
          <div className="field" title="Line up the parts at the top, in the middle or at the bottom">
            <span>Line up inside</span>
            <div className="seg">
              {[['flex-start', 'Top'], ['center', 'Middle'], ['flex-end', 'Bottom']].map(([v, l]) => (
                <button key={v} type="button" aria-pressed={lineUp === v} onClick={() => set('align-items', v)}>{l}</button>
              ))}
            </div>
          </div>
        )}
        <Choice label="Width" title="How wide this part is" value={style.width || ''} options={WIDTHS} onChange={v => set('width', v)} />
        <Choice label="Space inside (padding)" title="Space between the edge and the content" value={style.padding || ''} options={SPACING} onChange={v => set('padding', v)} />
        <Choice label="Space outside (margin)" title="Space around the outside of this part" value={style.margin || ''} options={SPACING} onChange={v => set('margin', v)} />
      </Section>

      <Section title="Corners and border">
        <Choice label="Corners" title="Make the corners rounded" value={style['border-radius'] || ''} options={CORNERS} onChange={v => set('border-radius', v)} />
        <Choice label="Border" title="A line around this part" value={style.border || ''} options={[['', 'Not set'], ['0', 'None'], ['1px solid #999999', 'Thin grey'], ['3px solid #1f4d36', 'Thick green'], ['2px dashed #999999', 'Dashed']]} onChange={v => set('border', v)} />
      </Section>
      <button type="button" className="btn-danger wide" onClick={() => { cmp.remove(); ctl.designToCode(); }} title="Remove this part from the page (you can Undo)">Delete this part</button>
    </div>
  );
}

export function RightPanel({ more, tab, setTab, version, onChangePicture, onChangeMedia, mounts, editorReady }: Props) {
  const blocksRef = useRef<HTMLDivElement>(null);
  const cmp = ctl.selected;
  const [, setClipV] = useState(0);
  useEffect(() => clipboard.subscribe(() => setClipV(n => n + 1)), []);

  useEffect(() => {
    const editor = ctl.editor;
    if (!editor || !blocksRef.current) return;
    const all = editor.Blocks.getAll().filter(() => true);
    const list = more ? all : all.filter(b => SIMPLE_BLOCKS.includes(b.getId()));
    const el = editor.Blocks.render(list, { external: true }) as HTMLElement | undefined;
    if (el) blocksRef.current.replaceChildren(el);
  }, [more, editorReady]);

  useEffect(() => { if (!more && (tab === 'allstyles' || tab === 'settings' || tab === 'layers')) setTab('style'); }, [more, tab, setTab]);

  const tabs: [RightTab, string, string][] = [
    ['add', 'Add', 'Drag new parts onto your page'],
    ['style', 'Style', 'Change how the selected part looks'],
    ...(more ? [['allstyles', 'All styles', 'Every CSS setting for the selected part'], ['settings', 'Settings', 'Attributes such as id, title and link target'], ['layers', 'Page parts', 'Every part of the page, as a tree']] as [RightTab, string, string][] : []),
  ];

  return (
    <aside className="right-panel" aria-label="Add and style" data-tour="right">
      <div className="tabs" role="tablist">
        {tabs.map(([id, label, title]) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} className={tab === id ? 'active' : ''} onClick={() => setTab(id)} title={title}>{label}</button>
        ))}
      </div>
      <div className="tab-body" hidden={tab !== 'add'}>
        <PasteCard />
        <p className="hint">Drag a part onto your page, or click it to add it after the selected part.</p>
        <div ref={blocksRef} className="blocks" />
      </div>
      <div className="tab-body" hidden={tab !== 'style'} data-version={version}>
        <SimpleStyle cmp={cmp} onChangePicture={onChangePicture} onChangeMedia={onChangeMedia} />
      </div>
      <div className="tab-body gjs-host" hidden={tab !== 'allstyles'}>
        <p className="hint">Classes on the selected part. Style changes are saved into your stylesheet.</p>
        <div ref={mounts.selectors} />
        <div ref={mounts.styles} />
      </div>
      <div className="tab-body gjs-host" hidden={tab !== 'settings'}><div ref={mounts.traits} /></div>
      <div className="tab-body gjs-host" hidden={tab !== 'layers'}><div ref={mounts.layers} /></div>
    </aside>
  );
}

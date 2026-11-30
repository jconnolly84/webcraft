import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { Component } from 'grapesjs';
import { ctl } from '../editor/controller';
import { SIMPLE_BLOCKS } from '../editor/blocks';
import { site } from '../lib/site';
import { clipboard, copySelected, pasteClipboard, duplicateSelected } from '../editor/clipboard';
import { Icon } from './icons';
import { isImage, relativePath, resolveRef } from '../lib/paths';
import { addSchoolFont, firstFamily, type SchoolFamily } from '../lib/schoolFonts';
import { FontPicker } from './FontPicker';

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

function ElementSettings({ cmp, onChangePicture, onChangeMedia }: { cmp: Component; onChangePicture: (c: Component) => void; onChangeMedia: (c: Component) => void }) {
  const tag = (cmp.get('tagName') || '').toLowerCase();
  const type = cmp.get('type');
  const attrs = cmp.getAttributes();
  const [alt, setAlt] = useState<string>(attrs.alt || '');
  const [href, setHref] = useState<string>(attrs.href || '');
  const [yt, setYt] = useState('');
  useEffect(() => { setAlt(cmp.getAttributes().alt || ''); setHref(cmp.getAttributes().href || ''); }, [cmp]);

  if (type === 'image' || tag === 'img') {
    return (
      <Section title="Picture">
        <button type="button" className="btn-primary wide" onClick={() => onChangePicture(cmp)} title="Choose a different picture from your images folder">Change picture</button>
        <label className="field" title="Describe the picture for people who can't see it. Screen readers read this out.">
          <span>Alt text (describe the picture)</span>
          <input value={alt} placeholder="e.g. A red bike leaning on a wall" onChange={e => { setAlt(e.target.value); cmp.addAttributes({ alt: e.target.value }); ctl.designToCode(); }} />
        </label>
        {!alt.trim() && <p className="warn">Add alt text: it is needed for accessibility.</p>}
      </Section>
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
  const frame = type === 'video' || tag === 'iframe' ? cmp : cmp.find('iframe')[0];
  if (frame) {
    const setVideo = (url: string) => {
      setYt(url);
      const m = /(?:youtu\.be\/|v=|embed\/|shorts\/)([\w-]{11})/.exec(url);
      if (!m) return;
      if (frame.get('type') === 'video') frame.set({ provider: 'ytnc', videoId: m[1] });
      else frame.addAttributes({ src: `https://www.youtube-nocookie.com/embed/${m[1]}` });
      ctl.designToCode();
    };
    return (
      <Section title="Video">
        <label className="field" title="Copy the address of a YouTube video and paste it here">
          <span>YouTube link</span>
          <input value={yt} placeholder="https://www.youtube.com/watch?v=…" onChange={e => setVideo(e.target.value)} />
        </label>
        <p className="hint">The video plays in Preview when you are online.</p>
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
  const cssPath = ctl.cssPath;
  const pictures = site.paths().filter(isImage);
  const bgImg = /url\(\s*['"]?([^'")]+)['"]?\s*\)/.exec(style['background-image'] || '')?.[1] || '';
  const bgPath = bgImg && cssPath ? resolveRef(cssPath, bgImg) : '';
  const deviceNote = ctl.device !== 'desktop' ? `These changes only apply on ${ctl.device === 'mobile' ? 'phone' : 'tablet'}-sized screens.` : '';
  const name = ctl.friendlyName(cmp);
  const fontValue = style['font-family'] || '';
  const systemFont = FONTS.some(f => f[0] === fontValue);
  const schoolName = fontValue && !systemFont ? firstFamily(fontValue) : '';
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
          <select value={systemFont ? fontValue : '__c'} onChange={e => { const v = e.target.value; if (v === '__school') setPicker(true); else if (v !== '__c') set('font-family', v); }}>
            {FONTS.map(([v, l]) => <option key={l} value={v}>{l}</option>)}
            {!systemFont && <option value="__c">{schoolName || fontValue}</option>}
            <option value="__school">School fonts…</option>
          </select>
        </label>
        <button type="button" className="btn-plain wide" onClick={() => setPicker(true)} title="Choose from the school fonts (the same fonts as PhotoCraft and VectorCraft). WebCraft copies the font into your site.">Choose a school font…</button>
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

// WebCraft clipboard: copy a part of one page and paste it on another page (or another site
// opened later in this browser). WebCraft reloads the Design canvas for each page, so the
// clipboard lives here (memory + IndexedDB), not in GrapesJS.
//
// A copied part keeps:
//  - its clean HTML, with links and file paths stored as site paths so they can be made
//    relative again from the page it is pasted into (pages can be in different folders);
//  - the CSS rules it needs (rules whose class/id selectors all belong to the copied part,
//    including :hover and @media versions);
//  - small copies of the files it uses, so pasting into another site still shows them.

import type { Component, Editor } from 'grapesjs';
import { site } from '../lib/site';
import { metaGet, metaSet } from '../lib/idb';
import { readHead } from '../lib/page';
import { allRules, normMedia, normSelector, type StyleMap } from '../lib/cssPatch';
import { relativePath, resolveRef } from '../lib/paths';
import { ctl } from './controller';
import { beginPaste, installPasteHistory } from './pasteHistory';

export interface ClipRule { selector: string; media: string; style: StyleMap }
export interface Clip {
  html: string;
  rules: ClipRule[];
  label: string;
  from: string;
  siteName: string;
  files: Record<string, string | Blob>;
  time: number;
}

const MARK = 'wc-site:';
const URL_ATTRS = ['src', 'href', 'poster', 'action', 'data'];
const ID_REF_ATTRS = ['for', 'aria-labelledby', 'aria-describedby', 'aria-controls', 'list', 'form'];
const MAX_FILE_COPY = 40 * 1024 * 1024; // total bytes of files carried with a copy

let current: Clip | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach(fn => fn());

export const clipboard = {
  get clip() { return current; },
  subscribe(fn: () => void) { listeners.add(fn); return () => { listeners.delete(fn); }; },
  async load() {
    try { const c = await metaGet<Clip>('clipboard'); if (c && c.html) { current = c; emit(); } } catch { /* no clipboard yet */ }
  },
};

function fragment(html: string): DocumentFragment {
  const t = document.createElement('template');
  t.innerHTML = html;
  return t.content;
}
function fragHtml(f: DocumentFragment): string {
  // A <template> is inert: unlike a <div>, pictures inside it are not loaded by the browser.
  const t = document.createElement('template');
  t.content.appendChild(f.cloneNode(true));
  return t.innerHTML;
}

function splitRef(ref: string): [string, string] {
  const i = ref.search(/[?#]/);
  return i < 0 ? [ref, ''] : [ref.slice(0, i), ref.slice(i)];
}

/** "../images/a.png" written on fromFile -> "wc-site:images/a.png" */
function toSite(fromFile: string, ref: string): string {
  const p = resolveRef(fromFile, ref);
  if (p === null) return ref;
  return MARK + p + splitRef(ref.trim())[1];
}
/** "wc-site:images/a.png" -> path relative to toFile */
function fromSite(toFile: string, ref: string): string {
  if (!ref.startsWith(MARK)) return ref;
  const [p, rest] = splitRef(ref.slice(MARK.length));
  if (!p) return rest || '#';
  return relativePath(toFile, p) + rest;
}

const CSS_URL = /url\(\s*(['"]?)([^'")]+)\1\s*\)/g;
const mapCssUrls = (value: string, fn: (ref: string) => string) => value.replace(CSS_URL, (all, q: string, ref: string) => (ref.startsWith('data:') ? all : `url(${q}${fn(ref)}${q})`));

function mapUrls(frag: DocumentFragment, fn: (ref: string) => string) {
  frag.querySelectorAll('*').forEach((el) => {
    for (const a of URL_ATTRS) { const v = el.getAttribute(a); if (v !== null && v !== '') el.setAttribute(a, fn(v)); }
    const st = el.getAttribute('style');
    if (st && st.includes('url(')) el.setAttribute('style', mapCssUrls(st, fn));
  });
}

function tokensOf(frag: DocumentFragment): Set<string> {
  const set = new Set<string>();
  frag.querySelectorAll('*').forEach((el) => {
    if (el.id) set.add('#' + el.id);
    el.classList.forEach(c => set.add('.' + c));
  });
  return set;
}

function splitSelectors(sel: string): string[] {
  const out: string[] = [];
  let depth = 0, start = 0;
  for (let i = 0; i < sel.length; i++) {
    const c = sel[i];
    if (c === '(' || c === '[') depth++;
    else if (c === ')' || c === ']') depth--;
    else if (c === ',' && depth === 0) { out.push(sel.slice(start, i).trim()); start = i + 1; }
  }
  out.push(sel.slice(start).trim());
  return out.filter(Boolean);
}

/** The CSS rules a copied part needs from the page's stylesheets. */
function rulesFor(page: string, tokens: Set<string>): ClipRule[] {
  const html = site.readText(page) || '';
  const sheets = readHead(page, html).stylesheets.filter(p => site.has(p));
  const byKey = new Map<string, ClipRule>();
  for (const sheet of sheets) {
    for (const r of allRules(site.readText(sheet) || '')) {
      for (const part of splitSelectors(r.selector)) {
        const toks = part.match(/[.#]-?[_a-zA-Z][-\w]*/g);
        if (!toks || !toks.every(t => tokens.has(t))) continue;
        const style: StyleMap = {};
        for (const [k, v] of Object.entries(r.style)) style[k] = v.includes('url(') ? mapCssUrls(v, ref => toSite(sheet, ref)) : v;
        const key = normMedia(r.media) + '|' + normSelector(part);
        const prev = byKey.get(key);
        byKey.set(key, { selector: part, media: r.media, style: { ...(prev?.style || {}), ...style } });
      }
    }
  }
  return [...byKey.values()];
}

function filesFor(html: string, rules: ClipRule[]): Record<string, string | Blob> {
  const refs = new Set<string>();
  const re = new RegExp(MARK.replace(/[-:]/g, '\\$&') + '([^"\'\\s)?#]+)', 'g');
  for (const text of [html, ...rules.flatMap(r => Object.values(r.style))]) for (const m of text.matchAll(re)) refs.add(m[1]);
  const files: Record<string, string | Blob> = {};
  let total = 0;
  for (const p of refs) {
    if (/\.html?$/i.test(p)) continue; // pages are not carried, links to them stay as links
    const d = site.read(p);
    if (d === undefined) continue;
    const size = typeof d === 'string' ? d.length : d.size;
    if (total + size > MAX_FILE_COPY) continue;
    total += size;
    files[p] = d;
  }
  return files;
}

/** Build a clip from a part of the open page. */
function makeClip(cmp: Component): Clip | null {
  const page = ctl.pagePath;
  if (!page || !ctl.editor || cmp === ctl.editor.getWrapper()) return null;
  ctl.designToCode(); // make sure the stylesheet file has the latest Design changes
  const frag = fragment(ctl.cleanIds(cmp.toHTML()));
  mapUrls(frag, ref => toSite(page, ref));
  const html = fragHtml(frag);
  const rules = rulesFor(page, tokensOf(frag));
  return { html, rules, label: ctl.friendlyName(cmp), from: page, siteName: site.name, files: filesFor(html, rules), time: Date.now() };
}

/** Copy the selected part. Returns a message for the student. */
export function copySelected(): string {
  const cmp = ctl.selected;
  if (!cmp || cmp === ctl.editor?.getWrapper()) return 'Click a part of your page first (for example a button), then Copy.';
  const clip = makeClip(cmp);
  if (!clip) return 'That part can\'t be copied.';
  current = clip;
  emit();
  void metaSet('clipboard', clip).catch(() => { /* still in memory */ });
  // Also put the HTML on the computer's clipboard, so it can be pasted into Code view.
  try {
    const frag = fragment(clip.html);
    mapUrls(frag, ref => fromSite(clip.from, ref));
    void navigator.clipboard?.writeText(fragHtml(frag)).catch(() => {});
  } catch { /* not allowed: WebCraft's own clipboard still works */ }
  const n = clip.rules.length;
  return `Copied: ${clip.label}${n ? ` (with ${n} style rule${n === 1 ? '' : 's'})` : ''}. Open another page and click Paste (Ctrl+V).`;
}

function uniqueId(base: string, used: Set<string>): string {
  const stem = base.replace(/-\d+$/, '');
  let n = 2;
  while (used.has(`${stem}-${n}`)) n++;
  return `${stem}-${n}`;
}

/** Paste a clip after the selected part (or at the end of the page). Returns a message. */
function pasteClip(clip: Clip, verb: 'Paste' | 'Duplicate' = 'Paste'): string {
  const editor = ctl.editor;
  const page = ctl.pagePath;
  if (!editor || !page) return 'Open a page first.';
  ctl.designToCode();
  const rec = beginPaste(verb, Object.keys(clip.files || {}));
  const ruleRecs: { selector: string; opts: Record<string, string>; before: StyleMap | null; after: StyleMap }[] = [];
  const frag = fragment(clip.html);

  // 1. Ids: rename any that are already used on this page.
  const wrapper = editor.getWrapper()!;
  const used = new Set<string>();
  [wrapper, ...wrapper.find('[id]')].forEach(c => { const id = c.getAttributes().id; if (id) used.add(id); });
  for (const m of (site.readText(page) || '').matchAll(/\sid\s*=\s*["']([^"']+)["']/g)) used.add(m[1]);
  const renames = new Map<string, string>();
  frag.querySelectorAll('[id]').forEach((el) => {
    if (!used.has(el.id)) { used.add(el.id); return; }
    const next = uniqueId(el.id, used);
    used.add(next);
    renames.set(el.id, next);
    el.id = next;
  });
  if (renames.size) {
    frag.querySelectorAll('*').forEach((el) => {
      for (const a of ID_REF_ATTRS) { const v = el.getAttribute(a); if (v) el.setAttribute(a, v.split(/\s+/).map(x => renames.get(x) || x).join(' ')); }
      const href = el.getAttribute('href');
      if (href?.startsWith('#') && renames.has(href.slice(1))) el.setAttribute('href', '#' + renames.get(href.slice(1)));
    });
  }
  const renameSel = (sel: string) => sel.replace(/#(-?[_a-zA-Z][-\w]*)/g, (all, id: string) => (renames.has(id) ? '#' + renames.get(id) : all));

  // 2. Paths: make them relative to this page.
  mapUrls(frag, ref => fromSite(page, ref));
  // "You are here" marks from the old page don't belong on this one.
  if (clip.from !== page) frag.querySelectorAll('[aria-current="page"]').forEach(el => el.removeAttribute('aria-current'));

  // 3. Files the part uses that this site doesn't have (pasting into another site).
  const addedFiles: string[] = [];
  for (const [p, data] of Object.entries(clip.files || {})) if (!site.has(p)) { site.write(p, data); addedFiles.push(p); }
  if (addedFiles.length) void site.flush(); // so the Design canvas can show them straight away

  // 4. CSS rules: add the ones this page's stylesheets don't have yet.
  const sheets = readHead(page, site.readText(page) || '').stylesheets.filter(p => site.has(p));
  const mainCss = ctl.cssPath || 'css/style.css';
  const existing = new Map<string, { style: StyleMap; sheet: string }>();
  for (const sheet of sheets) for (const r of allRules(site.readText(sheet) || '')) for (const part of splitSelectors(r.selector)) {
    const key = normMedia(r.media) + '|' + normSelector(part);
    existing.set(key, { style: { ...(existing.get(key)?.style || {}), ...r.style }, sheet });
  }
  let addedRules = 0, kept = 0;
  for (const r of clip.rules) {
    const selector = renameSel(r.selector);
    const style: StyleMap = {};
    for (const [k, v] of Object.entries(r.style)) style[k] = v.includes(MARK) ? mapCssUrls(v, ref => fromSite(mainCss, ref)) : v;
    const opts: Record<string, string> = r.media ? { atRuleType: 'media', atRuleParams: r.media } : {};
    const have = existing.get(normMedia(r.media) + '|' + normSelector(selector));
    if (!have) { editor.Css.setRule(selector, style, opts); ruleRecs.push({ selector, opts, before: null, after: style }); addedRules++; continue; }
    const missing = Object.entries(style).filter(([k]) => !(k in have.style));
    const differs = Object.entries(style).some(([k, v]) => k in have.style && have.style[k] !== v);
    if (differs) kept++;
    if (missing.length && have.sheet === ctl.cssPath) {
      const rule = editor.Css.getRule(selector, opts);
      const prevStyle = { ...((rule?.getStyle() as StyleMap) || {}) };
      const nextStyle = { ...prevStyle, ...Object.fromEntries(missing) };
      editor.Css.setRule(selector, nextStyle, opts);
      ruleRecs.push({ selector, opts, before: prevStyle, after: nextStyle });
      addedRules++;
    }
  }

  // 5. Put the part on the page: after the selected part, or at the end of the main content.
  const sel = ctl.insertAnchor(editor.getSelected());
  const html = fragHtml(frag);
  let added: Component[];
  if (sel && sel !== wrapper && sel.parent()) added = sel.parent()!.components().add(html, { at: sel.index() + 1 }) as unknown as Component[];
  else added = (wrapper.find('main')[0] || wrapper).append(html);
  const cmp = Array.isArray(added) ? added[0] : (added as unknown as Component);
  if (cmp) { editor.select(cmp); cmp.getEl()?.scrollIntoView({ block: 'center', behavior: 'smooth' }); }
  if (rec) rec.finish(ruleRecs, clip.label); else ctl.designToCode();

  const bits = [`Pasted: ${clip.label}`];
  if (addedRules) bits.push(`added ${addedRules} style rule${addedRules === 1 ? '' : 's'} to ${ctl.cssPath || mainCss}`);
  if (renames.size) bits.push(`renamed id ${[...renames].map(([a, b]) => `“${a}” to “${b}”`).join(', ')} so ids stay unique`);
  if (addedFiles.length) bits.push(`copied ${addedFiles.join(', ')} into this site`);
  if (kept) bits.push(`kept this site's own version of ${kept} style rule${kept === 1 ? '' : 's'}`);
  return bits.join('; ') + '.';
}

export function pasteClipboard(): string {
  if (!current) return 'Nothing copied yet. Click a part of a page and press Copy (Ctrl+C) first.';
  return pasteClip(current);
}

/** Make a copy of the selected part just after it (doesn't change the clipboard). */
export function duplicateSelected(): string {
  const cmp = ctl.selected;
  if (!cmp || cmp === ctl.editor?.getWrapper()) return 'Click a part of your page first, then Duplicate.';
  const clip = makeClip(cmp);
  if (!clip) return 'That part can\'t be duplicated.';
  return pasteClip({ ...clip, files: {} }, 'Duplicate').replace(/^Pasted:/, 'Duplicated:');
}

// ---------- keyboard shortcuts and the selected-part toolbar ----------

const svg = (d: string) => `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/></svg>`;
const COPY_ICON = svg('M9 9h11v11H9zM5 15H4V4h11v1');
const DUPLICATE_ICON = svg('M8 8h12v12H8zM4 16V4h12M14 11v6M11 14h6');
const PASTE_ICON = svg('M9 4h6v3H9zM7 5H5v16h14V5h-2M12 11v7M9 15l3 3 3-3');

/** Is the student typing somewhere (a box, Code view, or text on the page)? Then leave the keys alone. */
function typingSomewhere(editor: Editor): boolean {
  if ((editor as unknown as { getEditing: () => unknown }).getEditing()) return true;
  const ae = document.activeElement as HTMLElement | null;
  if (ae && ae.tagName !== 'IFRAME' && (ae.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName))) return true;
  return false;
}
function hasTextSelection(editor: Editor): boolean {
  const sels = [window.getSelection(), editor.Canvas.getWindow()?.getSelection()];
  return sels.some(s => s && !s.isCollapsed && s.toString().trim() !== '');
}

export function installClipboard(editor: Editor) {
  const say = (m: string) => ctl.onNotice?.(m);
  const cmds = editor.Commands;
  // Buttons (toolbar and panel).
  cmds.add('wc:copy', { run: () => say(copySelected()) });
  cmds.add('wc:paste', { run: () => say(pasteClipboard()) });
  cmds.add('tlb-clone', { run: () => say(duplicateSelected()) });
  // Ctrl+C / Ctrl+V (GrapesJS runs these commands from its keyboard shortcuts).
  cmds.add('core:copy', { run: () => { if (ctl.designVisible && !typingSomewhere(editor) && !hasTextSelection(editor) && ctl.selected) say(copySelected()); } });
  cmds.add('core:paste', { run: () => { if (ctl.designVisible && !typingSomewhere(editor)) say(pasteClipboard()); } });
  // GrapesJS skips its shortcuts whenever anything but the page body has focus (even a link or
  // one of WebCraft's buttons), so run these two anyway; typingSomewhere() decides instead.
  editor.Keymaps.add('core:copy', '⌘+c, ctrl+c', 'core:copy', { force: true });
  editor.Keymaps.add('core:paste', '⌘+v, ctrl+v', 'core:paste', { force: true });

  const titles: Record<string, string> = { 'tlb-move': 'Drag to move this part', 'tlb-clone': 'Duplicate: make a copy just after it', 'tlb-delete': 'Delete this part (you can Undo)' };
  const fixToolbar = (cmp: Component) => {
    const tb = cmp.get('toolbar') as { command: unknown; label?: string; attributes?: Record<string, unknown> }[] | undefined;
    if (!tb || cmp.get('wcToolbar')) return;
    const items = tb.map(it => ({ ...it, ...(it.command === 'tlb-clone' ? { label: DUPLICATE_ICON } : {}), attributes: { ...(it.attributes || {}), title: typeof it.command === 'string' ? titles[it.command] || '' : 'Select the part around this one' } }));
    const at = items.findIndex(it => it.command === 'tlb-clone');
    items.splice(at < 0 ? Math.max(0, items.length - 1) : at, 0,
      { command: 'wc:copy', label: COPY_ICON, attributes: { title: 'Copy (Ctrl+C), then paste it on any page' } },
      { command: 'wc:paste', label: PASTE_ICON, attributes: { title: 'Paste after this part (Ctrl+V)' } });
    cmp.set({ toolbar: items, wcToolbar: true } as any); // eslint-disable-line @typescript-eslint/no-explicit-any
  };
  editor.on('component:mount', fixToolbar);
  editor.on('component:selected', fixToolbar);
  installPasteHistory(editor);
  void clipboard.load();
}

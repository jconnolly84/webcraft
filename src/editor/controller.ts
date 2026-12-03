// Connects the GrapesJS Design canvas to the site files.
// Code is the source of truth: Design view only edits the page's body content and
// writes style changes into the real stylesheet (see lib/cssPatch.ts).

import grapesjs, { type Editor, type Component } from 'grapesjs';
import blocksBasic from 'grapesjs-blocks-basic';
import presetWebpage from 'grapesjs-preset-webpage';
import { site } from '../lib/site';
import { splitPage, joinPage, readHead, formatBodyHtml, addStylesheetLink, type PageParts } from '../lib/page';
import { applyRuleChanges, liftComputerWidthRules, normMedia, normSelector, selectorsIn, simpleRules, type RuleChange, type StyleMap } from '../lib/cssPatch';
import { dirname, relativePath, resolveRef, isImage, basename } from '../lib/paths';
import { registerBlocks, registerMediaTypes } from './blocks';
import { fontFacesFor } from '../lib/schoolFonts';
import { RUNTIME_JS, RUNTIME_PATH, RUNTIME_VERSION, addRuntimeScript } from '../lib/runtime';
import { cleanAiCode, wrapJs, type AiCleanResult } from '../lib/aiClean';
import { COMPUTER_WIDTH, needsComputerWidth } from '../lib/mediaFit';

export type DeviceId = 'desktop' | 'tablet' | 'mobile';

interface Snap { selector: string; media: string; style: StyleMap }

export const SITE_BASE = new URL('./site/', window.location.href).href;
/** The Design canvas loads this real page (inside the service worker's scope) so the
 *  service worker controls it and can serve the site's pictures, CSS and fonts. */
const FRAME_URL = new URL('./canvas-frame.html', window.location.href).href;

// grapesjs plugins are published as UMD bundles; get the plugin function whatever the bundler gives us.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const pluginFn = (m: any): ((...a: any[]) => void) | null => (typeof m === 'function' ? m : typeof m?.default === 'function' ? m.default : typeof m?.default?.default === 'function' ? m.default.default : null);

export interface MediaOptions { path: string | null; caption: string; loop: boolean; autoplay: boolean; width: string; poster: string | null }

export interface StyleTarget { selector: string; label: string; note: string }

type Listener = () => void;

class EditorController {
  editor: Editor | null = null;
  pagePath: string | null = null;
  cssPath: string | null = null;
  device: DeviceId = 'desktop';
  /** True when Computer view shows the page at computer width, zoomed out (see fitComputer). */
  zoomed = false;
  swReady = false;
  /** Set by the UI: called when a picture needs choosing (new image, or double-click on one). */
  onPickImage: ((cmp: Component, isNew: boolean) => void) | null = null;
  onNotice: ((msg: string) => void) | null = null;
  /** Set by the UI: called when a sound or video file needs choosing. */
  onPickMedia: ((cmp: Component, isNew: boolean) => void) | null = null;
  /** Set by the UI: called when an "Add code (from AI)" part needs its code pasted. */
  onAiCode: ((cmp: Component) => void) | null = null;
  /** True while Design view is on screen (keyboard copy/paste only works then). */
  designVisible = true;
  /** Goes up by one each time a page is (re)loaded into Design view (which clears GrapesJS's undo list). */
  loadCount = 0;
  /** Set by the UI: open a page (used when Undo/Redo of a paste happens on another page). */
  onOpenPage: ((path: string) => void) | null = null;
  /** Set by editor/pasteHistory.ts: Undo/Redo of pastes made before the page was reloaded or switched. */
  fileUndo: (() => boolean) | null = null;
  fileRedo: (() => boolean) | null = null;

  private parts: PageParts = { before: '', body: '', scripts: [], after: '' };
  private baselineHtml = '';
  private snap = new Map<string, Snap>();
  private syncing = 0;
  private designTimer: number | undefined;
  private codeTimer: number | undefined;
  private listeners = new Set<Listener>();
  private blobUrls: string[] = [];

  subscribe(fn: Listener) { this.listeners.add(fn); return () => { this.listeners.delete(fn); }; }
  emit() { this.listeners.forEach(fn => fn()); }

  get selected(): Component | undefined { return this.editor?.getSelected(); }

  init(container: HTMLElement, mounts: { styles: HTMLElement; layers: HTMLElement; traits: HTMLElement; selectors: HTMLElement }) {
    if (this.editor) return this.editor;
    const editor: Editor = grapesjs.init({
      container,
      height: '100%',
      width: 'auto',
      fromElement: false,
      storageManager: false,
      avoidInlineStyle: true,
      protectedCss: '',
      panels: { defaults: [] },
      selectorManager: { componentFirst: false, appendTo: mounts.selectors },
      styleManager: { appendTo: mounts.styles },
      layerManager: { appendTo: mounts.layers },
      traitManager: { appendTo: mounts.traits },
      blockManager: {
        // Clicking a block adds it too (easier than dragging on touch screens and Chromebooks).
        appendOnClick: (block: any) => this.addBlock(block), // eslint-disable-line @typescript-eslint/no-explicit-any
      },
      assetManager: { upload: false },
      deviceManager: {
        devices: [
          { id: 'desktop', name: 'Computer', width: '' },
          { id: 'tablet', name: 'Tablet', width: '768px', widthMedia: '768px' },
          { id: 'mobile', name: 'Phone', width: '375px', widthMedia: '480px' },
          // Computer view at computer width, zoomed out to fit (see fitComputer). Not a button.
          // widthMedia '': it is still the Computer view, so resizing a picture here must not save the
          // size inside @media (max-width: 1280px) (GrapesJS uses the width when this is left out).
          { id: 'desktop-wide', name: 'Computer', width: `${COMPUTER_WIDTH}px`, widthMedia: '' },
        ],
      },
      // frameStyle '': GrapesJS's own frame styles (white body background, thin scrollbars) would
      // override the site's styles, so Design view would not look like the real browser.
      canvas: { notTextable: [], frameContent: '', frameStyle: '' },
      undoManager: { trackSelection: false },
      // 'wc-space' counts as text for the "is this box all text?" test, but isn't a text node (see keepSpaces).
      parser: { textTypes: ['text', 'textnode', 'comment', 'wc-space'] },
      richTextEditor: { actions: ['bold', 'italic', 'underline', 'link'] },
    } as any); // eslint-disable-line @typescript-eslint/no-explicit-any
    this.editor = editor;
    try { pluginFn(blocksBasic)?.(editor, { flexGrid: true, category: 'More parts' }); } catch (e) { console.warn('basic blocks', e); }
    try { pluginFn(presetWebpage)?.(editor, { useCustomTheme: false, showStylesOnChange: false, blocks: ['link-block', 'quote', 'text-basic'] }); } catch (e) { console.warn('preset', e); }
    registerMediaTypes(editor);
    registerBlocks(editor);

    // Our own picture chooser instead of the built-in asset manager.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (editor.Assets as any).open = (opts: any = {}) => {
      const target = opts.target || editor.getSelected();
      if (target && this.onPickImage) this.onPickImage(target, false);
    };

    const schedule = () => this.scheduleDesignSync();
    editor.on('update', schedule);
    editor.on('component:update component:add component:remove component:styleUpdate style:property:update canvas:drop', schedule);
    editor.on('component:toggled component:selected component:deselected', () => this.emit());
    editor.on('block:drag:stop', (cmp: Component | undefined, block: any) => this.afterBlockDrop(cmp, block)); // eslint-disable-line @typescript-eslint/no-explicit-any
    editor.on('component:add', (cmp: Component) => { if (!this.swReady) this.fallbackMedia(); if (cmp.get('type') === 'image' && cmp.get('activate')) cmp.set('activate', false); });
    // GrapesJS starts its canvas as about:blank, which the service worker can't serve files to.
    // Point the frame at a real page in scope; GrapesJS re-renders into it when it loads.
    editor.on('load', () => { if (!this.useControlledFrame()) { this.prepareFrame(); if (this.pagePath) this.loadPage(this.pagePath); } });
    editor.on('canvas:frame:load:body', () => { if (this.frameMoved) { this.prepareFrame(); if (this.pagePath) this.loadPage(this.pagePath); this.emit(); } });
    // The canvas changes size with the window and the side panels.
    let fitQueued = 0;
    new ResizeObserver(() => { cancelAnimationFrame(fitQueued); fitQueued = requestAnimationFrame(() => this.fitComputer()); }).observe(container);
    return editor;
  }

  private frameMoved = false;

  private useControlledFrame(): boolean {
    const frame = this.editor?.Canvas.getFrameEl();
    if (!frame || !this.swReady || frame.getAttribute('src')) return false;
    if (frame.contentWindow?.navigator.serviceWorker?.controller) return false;
    this.frameMoved = true;
    frame.src = FRAME_URL;
    return true;
  }

  /** True once the canvas can show the site's own files. */
  get canvasReady(): boolean {
    const w = this.editor?.Canvas.getWindow();
    return Boolean(w?.document.body && (!this.swReady || w.navigator.serviceWorker?.controller));
  }

  /** A friendly name for the selected part. */
  friendlyName(cmp: Component): string {
    if (cmp === this.editor?.getWrapper()) return 'The whole page';
    const tag = (cmp.get('tagName') || '').toLowerCase();
    const names: Record<string, string> = { audio: 'Sound player (audio)', video: 'Video player (video)', figure: 'Figure (with caption)', figcaption: 'Caption', h1: 'Main heading (h1)', h2: 'Heading (h2)', h3: 'Heading (h3)', h4: 'Heading (h4)', p: 'Paragraph (p)', a: 'Link (a)', img: 'Picture (img)', nav: 'Navigation bar (nav)', footer: 'Footer', header: 'Header', main: 'Main content (main)', section: 'Section', ul: 'List (ul)', ol: 'Numbered list (ol)', li: 'List item (li)', form: 'Form', input: 'Input box', textarea: 'Text box', button: 'Button', label: 'Label', iframe: 'Video / embedded page', hr: 'Divider (hr)', table: 'Table', span: 'Text (span)' };
    const cls = (cmp.getClasses() as string[])[0];
    const base = names[tag] || (tag === 'div' ? 'Box (div)' : `<${tag}>`);
    return cls ? `${base} · .${cls}` : base;
  }

  // ---------- loading a page ----------

  private prepareFrame() {
    const doc = this.editor?.Canvas.getDocument();
    if (!doc || !this.pagePath) return;
    doc.querySelectorAll('[data-wc]').forEach(el => el.remove());
    const base = doc.createElement('base');
    base.setAttribute('data-wc', '');
    base.href = SITE_BASE + (dirname(this.pagePath) ? dirname(this.pagePath).split('/').map(encodeURIComponent).join('/') + '/' : '');
    doc.head.prepend(base);
    const html = site.readText(this.pagePath) || '';
    const head = readHead(this.pagePath, html);
    const stamp = Date.now();
    // Stylesheets go in the same order as in the page. The main stylesheet is shown by GrapesJS
    // (its rules sit in the canvas body), so sheets the page lists after it go at the end of the body.
    const mainAt = this.cssPath ? head.order.findIndex(o => o.kind === 'local' && o.value === this.cssPath) : -1;
    const late: HTMLElement[] = [];
    const place = (el: HTMLElement, isLate: boolean) => { el.setAttribute('data-wc', ''); if (isLate) late.push(el); else doc.head.appendChild(el); };
    head.order.forEach((o, i) => {
      if (i === mainAt) return;
      const isLate = mainAt >= 0 && i > mainAt;
      let el: HTMLElement;
      if (o.kind === 'inline') {
        el = doc.createElement('style');
        el.textContent = o.value;
      } else {
        if (o.kind === 'local' && !site.has(o.value)) return;
        const l = doc.createElement('link');
        l.rel = 'stylesheet';
        l.href = o.kind === 'local' ? SITE_BASE + o.value.split('/').map(encodeURIComponent).join('/') + '?v=' + stamp : o.value;
        el = l;
      }
      place(el, isLate);
      // Rules written for "body > ..." need the same help as the main stylesheet's (see refreshShim).
      const css = o.kind === 'inline' ? o.value : o.kind === 'local' ? site.readText(o.value) || '' : '';
      const extra = css ? bodyChildShim(css) : '';
      if (extra) { const s = doc.createElement('style'); s.textContent = extra; place(s, isLate); }
    });
    // @import lines in the main stylesheet (often Google Fonts) are not kept by GrapesJS.
    const imports = this.cssPath ? mainImports(this.cssPath, site.readText(this.cssPath) || '') : '';
    if (imports) {
      const s = doc.createElement('style');
      s.textContent = imports;
      place(s, false);
    }
    const shim = doc.createElement('style');
    shim.setAttribute('data-wc-shim', '');
    place(shim, false);
    // <style>/<link> inside a hidden <div> still apply; the div keeps the late ones together at the
    // end of the body, after GrapesJS's copy of the main stylesheet.
    const tail = doc.createElement('div');
    tail.setAttribute('data-wc', '');
    tail.setAttribute('data-wc-late', '');
    tail.hidden = true;
    const tailShim = doc.createElement('style');
    tailShim.setAttribute('data-wc-shim-main', '');
    tail.appendChild(tailShim);
    late.forEach(el => tail.appendChild(el));
    doc.body.appendChild(tail);
    this.watchFrame(doc);
    this.refreshFonts();
    this.refreshShim();
  }

  /** Design view helpers that keep the canvas looking like the real browser:
   *  - GrapesJS puts the page inside an extra <div> (the "wrapper"), so rules for "body > header"
   *    get a copy that also matches inside it, and when the page's body is a flex or grid box
   *    the wrapper is made invisible to layout (display: contents);
   *  - the wrapper's padding from GrapesJS stops margins working like in a browser. */
  refreshShim() {
    const doc = this.editor?.Canvas.getDocument();
    const el = doc?.querySelector('style[data-wc-shim]');
    if (!doc || !el) return;
    const W = '[data-gjs-type="wrapper"]';
    let css = `body > ${W} { padding-top: 0; }\n`;
    const body = doc.body;
    const wrapper = body.querySelector(`:scope > ${W}`) as HTMLElement | null;
    if (wrapper) {
      const keep = wrapper.style.display;
      wrapper.style.display = 'none'; // the body's own display, without the wrapper's
      const d = doc.defaultView!.getComputedStyle(body).display;
      wrapper.style.display = keep;
      if (/flex|grid/.test(d)) css += `body > ${W} { display: contents; }\n`;
    }
    if (el.textContent !== css) el.textContent = css;
    // The main stylesheet's copy for "body > ..." goes after GrapesJS's rules.
    const tailShim = doc.querySelector('style[data-wc-shim-main]');
    const main = bodyChildShim(this.cssPath ? site.readText(this.cssPath) || '' : '');
    if (tailShim && tailShim.textContent !== main) tailShim.textContent = main;
    const late = body.querySelector(':scope > div[data-wc-late]');
    if (late && late !== body.lastElementChild) body.appendChild(late);
    this.fitComputer();
  }

  /** All the CSS this page uses from the site (its stylesheets and <style> blocks). */
  private pageCss(): string {
    if (!this.pagePath) return '';
    const head = readHead(this.pagePath, site.readText(this.pagePath) || '');
    return head.order.map(o => (o.kind === 'inline' ? o.value : o.kind === 'local' ? site.readText(o.value) || '' : '')).join('\n');
  }

  /** In Computer view, if the canvas is narrower than a computer screen and the page has @media
   *  rules that would switch to a tablet/phone layout at the canvas width, show the page at
   *  computer width zoomed out to fit, so Design view looks like the real browser. */
  fitComputer() {
    const e = this.editor;
    const el = e?.Canvas.getElement();
    if (!e || !el) return;
    const w = el.clientWidth, h = el.clientHeight;
    if (!w || !h) return;
    const want = this.device === 'desktop' && Boolean(this.pagePath) && needsComputerWidth(this.pageCss(), w);
    if (!want) {
      if (!this.zoomed) return;
      this.zoomed = false;
      e.Canvas.setZoom(100);
      e.Canvas.setCoords(0, 0);
      if (this.device === 'desktop') e.setDevice('desktop');
      this.emit();
      return;
    }
    const z = w / COMPUTER_WIDTH;
    e.Devices.get('desktop-wide')?.set('height', `${Math.floor(h / z)}px`);
    if (e.getDevice() !== 'desktop-wide') e.setDevice('desktop-wide');
    e.Canvas.setZoom(z * 100);
    // GrapesJS zooms around the middle of the canvas; move the frame back to the top left.
    e.Canvas.setCoords(-(w / 2) * (1 - z), -(h / 2) * (1 - z));
    if (!this.zoomed) { this.zoomed = true; this.emit(); }
  }

  /** Canvas-only fixes that follow GrapesJS as it re-draws parts. */
  private watchFrame(doc: Document) {
    const w = doc as Document & { __wcWatch?: MutationObserver };
    const fix = (root: ParentNode) => {
      // Second and later uses of the same id (GrapesJS only allows one) - see keepDuplicateIds.
      root.querySelectorAll('[data-wc-dupid]').forEach(el => { const id = el.getAttribute('data-wc-dupid')!; if (el.id !== id) el.id = id; });
      // Addresses starting with "/" mean "from the top of the site" on a real web host.
      root.querySelectorAll('img[src^="/"], source[src^="/"], video[src^="/"], audio[src^="/"], video[poster^="/"]').forEach(el => {
        for (const a of ['src', 'poster']) {
          const v = el.getAttribute(a);
          if (v && v.startsWith('/') && !v.startsWith('//')) el.setAttribute(a, SITE_BASE + v.slice(1).split('/').map(x => { try { return encodeURIComponent(decodeURIComponent(x)); } catch { return x; } }).join('/'));
        }
      });
    };
    fix(doc);
    if (w.__wcWatch) return;
    w.__wcWatch = new MutationObserver(list => {
      for (const m of list) {
        const t = (m.type === 'attributes' ? m.target.parentNode : m.target) as ParentNode | null;
        if (t && 'querySelectorAll' in t) fix(t);
      }
    });
    w.__wcWatch.observe(doc.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ['id', 'src', 'poster', 'data-wc-dupid'] });
  }

  /** The main stylesheet's @font-face rules in Design view. They are kept out of the editor's
   *  copy of the stylesheet (see loadPage) because their files are relative to the stylesheet,
   *  so here they get full addresses. Call again after a font was added. */
  refreshFonts() {
    const doc = this.editor?.Canvas.getDocument();
    if (!doc) return;
    doc.querySelectorAll('[data-wc-fonts]').forEach(el => el.remove());
    const fonts = this.cssPath ? fontFacesFor(this.cssPath, site.readText(this.cssPath) || '', SITE_BASE) : '';
    if (!fonts) return;
    const s = doc.createElement('style');
    s.setAttribute('data-wc', '');
    s.setAttribute('data-wc-fonts', '');
    s.textContent = fonts;
    doc.head.appendChild(s);
  }

  /** Load (or reload from code) a page into Design view. */
  loadPage(path: string) {
    this.pagePath = path;
    const editor = this.editor;
    const html = site.readText(path) ?? '';
    this.parts = splitPage(html);
    const head = readHead(path, html);
    this.cssPath = head.stylesheets.find(p => site.has(p)) ?? null;
    if (this.cssPath) {
      // Repair picture sizes that older WebCraft saved for screens up to 1280px only.
      const css = site.readText(this.cssPath) || '';
      const fixed = liftComputerWidthRules(css, COMPUTER_WIDTH);
      if (fixed !== css) { site.write(this.cssPath, fixed); this.onNotice?.('WebCraft fixed picture sizes that weren’t saving properly.'); }
    }
    if (!editor || !editor.Canvas.getDocument()) { this.emit(); return; }
    this.syncing++;
    try {
      this.prepareFrame();
      editor.select(undefined as any); // eslint-disable-line @typescript-eslint/no-explicit-any
      // @font-face rules are added to the canvas by prepareFrame (with the right file addresses).
      editor.setStyle(this.cssPath ? (site.readText(this.cssPath) || '').replace(/@font-face\s*\{[^}]*\}/gi, '') : '');
      editor.setComponents(keepDuplicateIds(keepSpaces(this.parts.body)));
      editor.UndoManager.clear();
      this.loadCount++;
    } finally {
      window.setTimeout(() => {
        this.baselineHtml = this.currentBodyHtml();
        this.snap = this.snapshot();
        this.syncing--;
        if (!this.swReady) this.fallbackMedia();
        this.refreshShim();
      }, 0);
    }
    this.emit();
  }

  private currentBodyHtml(): string {
    const html = this.editor?.getHtml() || '';
    return this.cleanIds(html.replace(/^\s*<body[^>]*>/i, '').replace(/<\/body>\s*$/i, ''));
  }

  /** GrapesJS gives parts made-up ids (e.g. id="i3k9x") when they are selected. Keep only ids
   *  the student wrote (or set in Settings) and ids that are actually styled. */
  cleanIds(html: string): string {
    const editor = this.editor;
    if (!editor) return html;
    const keep = new Set<string>();
    const wrapper = editor.getWrapper();
    // Ids already in the page's code are the student's, so they stay.
    const source = site.readText(this.pagePath || '') || '';
    for (const m of source.matchAll(/\sid\s*=\s*["']([^"']+)["']/g)) keep.add(m[1]);
    // GrapesJS's own ids look like "iqrwm" or "i3k9-2"; any other id was typed by the student.
    const madeUp = /^i[a-z0-9]{3,6}(-\d+)?$/;
    if (wrapper) [wrapper, ...wrapper.find('*')].forEach(c => { const id = (c.get('attributes') as Record<string, string> | undefined)?.id; if (id && !madeUp.test(id)) keep.add(id); });
    editor.Css.getRules().forEach(r => { const m = /^#([-\w]+)$/.exec(r.selectorsToString()); if (m && Object.keys(r.getStyle()).length) keep.add(m[1]); });
    return html.replace(/\sid="([^"]*)"/g, (all, id: string) => (keep.has(id) ? all : ''))
      .replace(/\sdata-wc-dupid="([^"]*)"/g, ' id="$1"');
  }

  // ---------- Design -> Code ----------

  private scheduleDesignSync() {
    if (this.syncing) return;
    window.clearTimeout(this.designTimer);
    this.designTimer = window.setTimeout(() => this.designToCode(), 250);
  }

  /** Write Design view changes into the page file and stylesheet. Safe to call any time. */
  designToCode() {
    window.clearTimeout(this.designTimer);
    if (this.syncing || !this.editor || !this.pagePath) return;
    const page = this.pagePath;
    const html = this.currentBodyHtml();
    if (html !== this.baselineHtml) {
      this.baselineHtml = html;
      const current = site.readText(page) ?? '';
      this.parts = splitPage(current);
      site.write(page, joinPage(this.parts, formatBodyHtml(html)));
    }
    const next = this.snapshot();
    const changes: RuleChange[] = [];
    for (const key of new Set([...this.snap.keys(), ...next.keys()])) {
      const a = this.snap.get(key), b = next.get(key);
      if (JSON.stringify(a?.style) === JSON.stringify(b?.style)) continue;
      const ref = b || a!;
      changes.push({ selector: ref.selector, media: ref.media, before: a ? a.style : null, after: b ? b.style : null });
    }
    this.snap = next;
    if (changes.length) {
      const cssPath = this.ensureStylesheet();
      site.write(cssPath, applyRuleChanges(site.readText(cssPath) || '', changes));
      this.refreshShim();
    }
    this.emit();
  }

  /** The page's stylesheet; creates css/style.css and links it if the page has none. */
  ensureStylesheet(): string {
    if (this.cssPath) return this.cssPath;
    const page = this.pagePath!;
    let path = 'css/style.css';
    if (!site.has(path)) site.write(path, '/* Styles for the whole site. */\n');
    const html = site.readText(page) || '';
    site.write(page, addStylesheetLink(html, relativePath(page, path)));
    this.parts = splitPage(site.readText(page) || '');
    this.cssPath = path;
    this.onNotice?.(`WebCraft made a stylesheet for your styles: ${path}`);
    return path;
  }

  /** Writes js/webcraft.js (YouTube when opened from a folder, gallery viewer) and links it
   *  from this page. Used by the YouTube, Gallery and other parts that need it. */
  ensureRuntime() {
    const page = this.pagePath;
    if (!page) return;
    const cur = site.readText(RUNTIME_PATH);
    if (cur === undefined || (cur.includes('Made by WebCraft') && !cur.includes(RUNTIME_VERSION))) site.write(RUNTIME_PATH, RUNTIME_JS);
    const html = site.readText(page) || '';
    const next = addRuntimeScript(html, relativePath(page, RUNTIME_PATH));
    if (next !== html) { site.write(page, next); this.parts = splitPage(next); }
  }

  /** "Add code (from AI)": tidy the pasted code and put it into the part. The part gets its own class
   *  (wc-ai-N); its styles go to css/ai-part-N.css (limited to the part) and its script to js/ai-part-N.js. */
  addAiCode(cmp: Component, text: string, keepExternal: boolean): AiCleanResult | null {
    const page = this.pagePath;
    if (!page) return null;
    let n = 1;
    const pageText = site.readText(page) || '';
    const used = (k: number) => site.has(`css/ai-part-${k}.css`) || site.has(`js/ai-part-${k}.js`) || new RegExp(`wc-ai-${k}(?![0-9])`).test(pageText);
    const old = (cmp.getClasses() as string[]).map(c => /^wc-ai-(\d+)$/.exec(c)).find(Boolean);
    if (old) n = Number(old[1]); else while (used(n)) n++;
    const scope = `.wc-ai-${n}`;
    const r = cleanAiCode(text, scope, keepExternal);
    if (!r.html && !r.js) return r;
    if (!old) cmp.addClass(`wc-ai-${n}`);
    cmp.components(r.html || '<p></p>');
    let html = site.readText(page) || '';
    const cssFile = `css/ai-part-${n}.css`, jsFile = `js/ai-part-${n}.js`;
    if (r.css.trim()) {
      site.write(cssFile, `/* Styles for the code from AI in part ${scope}, tidied by WebCraft. They only apply inside that part. */
${r.css}`);
      const href = relativePath(page, cssFile);
      if (!html.includes(href)) html = addStylesheetLink(html, href);
    }
    if (r.js.trim()) {
      site.write(jsFile, wrapJs(r.js, scope, r.html));
      const src = relativePath(page, jsFile);
      if (!html.includes(src)) {
        const tag = `  <script src="${src}" defer></script>
`;
        const i = html.search(/<\/head\s*>/i);
        html = i >= 0 ? html.slice(0, i) + tag + html.slice(i) : tag + html;
      }
    }
    if (keepExternal) {
      for (const e of r.externals) {
        if (html.includes(e)) continue;
        const tag = /\.css(\?|$)/i.test(e) ? `  <link rel="stylesheet" href="${e}">
` : `  <script src="${e}"></script>
`;
        const i = html.search(/<\/head\s*>/i);
        html = i >= 0 ? html.slice(0, i) + tag + html.slice(i) : tag + html;
      }
    }
    if (html !== site.readText(page)) { site.write(page, html); this.parts = splitPage(html); }
    this.designToCode();
    return r;
  }

  private snapshot(): Map<string, Snap> {
    const map = new Map<string, Snap>();
    const editor = this.editor;
    if (!editor) return map;
    editor.Css.getRules().forEach((rule) => {
      const at = rule.get('atRuleType') || '';
      if ((at && at !== 'media') || rule.get('singleAtRule')) return;
      const selector = rule.selectorsToString();
      if (!selector) return;
      const media = at === 'media' ? rule.get('mediaText') || '' : '';
      const style: StyleMap = {};
      const raw = rule.getStyle() as Record<string, unknown>;
      for (const k of Object.keys(raw).sort()) if (!k.startsWith('__') && raw[k] !== undefined && raw[k] !== '') style[k] = String(raw[k]);
      if (!Object.keys(style).length) return; // empty rules (made when a part is selected) aren't written
      map.set(normMedia(media) + '|' + normSelector(selector), { selector, media, style });
    });
    return map;
  }

  // ---------- Code -> Design ----------

  /** Call when a file was edited in Code view. Design view catches up after a short pause. */
  codeEdited(path: string) {
    if (path !== this.pagePath && path !== this.cssPath && !path.endsWith('.css')) return;
    window.clearTimeout(this.codeTimer);
    this.codeTimer = window.setTimeout(() => this.codeToDesign(), 600);
  }

  codeToDesign() {
    window.clearTimeout(this.codeTimer);
    if (this.pagePath) this.loadPage(this.pagePath);
  }

  // ---------- blocks ----------

  /** Add a block after the selected part, or at the end of <main> (or the page). */
  addBlock(block: any) { // eslint-disable-line @typescript-eslint/no-explicit-any
    const editor = this.editor;
    if (!editor || !this.pagePath) return;
    const sel = this.insertAnchor(editor.getSelected());
    const wrapper = editor.getWrapper()!;
    let added: Component[];
    if (sel && sel !== wrapper && sel.parent()) {
      const parent = sel.parent()!;
      added = parent.components().add(block.get('content'), { at: sel.index() + 1 }) as unknown as Component[];
    } else {
      const main = wrapper.find('main')[0] || wrapper;
      added = main.append(block.get('content'));
    }
    const cmp = Array.isArray(added) ? added[0] : (added as unknown as Component);
    this.afterBlockDrop(cmp, block);
    if (cmp) { editor.select(cmp); cmp.getEl()?.scrollIntoView({ block: 'center', behavior: 'smooth' }); }
  }

  /** New parts go after the selected part; a player inside its caption <figure> counts as the figure. */
  insertAnchor(sel: Component | undefined): Component | undefined {
    const p = sel?.parent();
    if (sel && p && (p.get('tagName') || '').toLowerCase() === 'figure' && /^(audio|video|img|iframe|figcaption)$/i.test(sel.get('tagName') || '')) return p;
    if (sel && p && (p.getClasses?.() || []).includes('gallery')) return p; // never add parts inside a gallery
    const ai = sel?.closest?.('.wc-ai');
    if (ai) return ai; // or inside code from AI
    return sel;
  }

  private afterBlockDrop(cmp: Component | undefined, block: any) { // eslint-disable-line @typescript-eslint/no-explicit-any
    const css: string | undefined = block?.get?.('wcCss');
    if (css && this.editor) {
      const existing = this.cssPath ? selectorsIn(site.readText(this.cssPath) || '') : new Set<string>();
      for (const { selector, style } of simpleRules(css)) {
        if (existing.has('|' + normSelector(selector))) continue;
        if (this.editor.Css.getRule(selector)) continue;
        this.editor.Css.setRule(selector, style);
      }
    }
    if (block?.get?.('wcRuntime')) this.ensureRuntime();
    if (cmp && (cmp.get('type') === 'wc-audio' || cmp.get('type') === 'wc-video-file')) {
      if (this.onPickMedia) this.onPickMedia(cmp, true);
    } else if (cmp && (block?.get?.('id') === 'wc-gallery' || block?.get?.('id') === 'wc-logo-title')) {
      const img = cmp.find('img')[0];
      if (img && this.onPickImage) this.onPickImage(img, true);
    } else if (cmp && block?.get?.('id') === 'wc-ai') {
      this.editor?.select(cmp);
      this.onAiCode?.(cmp);
    } else if (cmp && block?.get?.('id') === 'wc-map') {
      this.editor?.select(cmp);
      this.onNotice?.('Map added. Type your postcode in Style, then click “Show on the map”.');
    } else if (cmp && (cmp.get('type') === 'image' || block?.get?.('id') === 'wc-image')) {
      const img = cmp.get('type') === 'image' ? cmp : cmp.find('img')[0];
      if (img && this.onPickImage) this.onPickImage(img, true);
    }
    this.scheduleDesignSync();
  }

  // ---------- devices, undo ----------

  setDevice(id: DeviceId) {
    this.device = id;
    const e = this.editor;
    if (e && this.zoomed && id !== 'desktop') { this.zoomed = false; e.Canvas.setZoom(100); e.Canvas.setCoords(0, 0); }
    e?.setDevice(id);
    if (id === 'desktop') this.fitComputer();
    this.emit();
  }

  mediaForDevice(): string {
    if (this.device === 'tablet') return '(max-width: 768px)';
    if (this.device === 'mobile') return '(max-width: 480px)';
    return '';
  }

  /** Undo: changes made in Design view since this page was opened first, then pastes made
   *  earlier (even on another page, see editor/pasteHistory.ts). */
  undo() {
    const um = this.editor?.UndoManager;
    if (um?.hasUndo()) { um.undo(); this.scheduleDesignSync(); return; }
    if (!this.fileUndo?.()) this.onNotice?.('Nothing to undo.');
  }
  redo() {
    const um = this.editor?.UndoManager;
    if (um?.hasRedo()) { um.redo(); this.scheduleDesignSync(); return; }
    if (!this.fileRedo?.()) this.onNotice?.('Nothing to redo.');
  }

  /** The page file as Design view would write it now (body formatted the same way as designToCode). */
  pageTextNow(): string | undefined {
    if (!this.pagePath) return undefined;
    const current = site.readText(this.pagePath);
    if (current === undefined) return undefined;
    return joinPage(splitPage(current), formatBodyHtml(this.currentBodyHtml()));
  }

  // ---------- simple Style panel helpers ----------

  styleTargets(cmp: Component): StyleTarget[] {
    const out: StyleTarget[] = [];
    const tag = (cmp.get('tagName') || 'div').toLowerCase();
    const classes = cmp.getClasses() as string[];
    for (const c of classes) out.push({ selector: '.' + c, label: `Class “${c}”`, note: `Changes every part with the class “${c}”, on every page that uses this stylesheet.` });
    const friendly: Record<string, string> = { h1: 'main headings', h2: 'headings (h2)', h3: 'headings (h3)', p: 'paragraphs', a: 'links', img: 'pictures', button: 'buttons', nav: 'navigation bars', footer: 'footers', body: 'the whole page' };
    if (tag !== 'div' && tag !== 'span') out.push({ selector: tag, label: `All ${friendly[tag] || '<' + tag + '>'}`, note: `Changes every <${tag}> on every page that uses this stylesheet.` });
    out.push({ selector: '__new__', label: 'Only this one', note: 'Gives this part its own class name, so only it changes.' });
    return out;
  }

  /** Resolve the special "only this one" target into a real class. */
  resolveTarget(cmp: Component, selector: string): string {
    if (selector !== '__new__') return selector;
    const tag = (cmp.get('tagName') || 'box').toLowerCase();
    const base = ({ h1: 'heading', h2: 'heading', h3: 'heading', p: 'text', img: 'picture', a: 'link', div: 'box', section: 'section', nav: 'nav', button: 'button' } as Record<string, string>)[tag] || tag;
    const used = new Set<string>();
    this.editor!.Css.getRules().forEach(r => { const s = r.selectorsToString(); (s.match(/\.[-_a-zA-Z0-9]+/g) || []).forEach(c => used.add(c.slice(1))); });
    this.editor!.getWrapper()!.find('[class]').forEach(c => (c.getClasses() as string[]).forEach(x => used.add(x)));
    let n = 1;
    while (used.has(`${base}-${n}`)) n++;
    const cls = `${base}-${n}`;
    cmp.addClass(cls);
    return '.' + cls;
  }

  getStyle(selector: string): StyleMap {
    if (!this.editor || selector === '__new__') return {};
    const media = this.mediaForDevice();
    const rule = media ? this.editor.Css.getRule(selector, { atRuleType: 'media', atRuleParams: media }) : this.editor.Css.getRule(selector);
    const base = this.editor.Css.getRule(selector);
    const merged: StyleMap = { ...((base?.getStyle() as StyleMap) || {}), ...(media ? ((rule?.getStyle() as StyleMap) || {}) : {}) };
    return merged;
  }

  setStyle(selector: string, prop: string, value: string) {
    if (!this.editor) return;
    const media = this.mediaForDevice();
    const opts = media ? { atRuleType: 'media', atRuleParams: media } : {};
    const rule = this.editor.Css.getRule(selector, opts);
    const style: StyleMap = { ...((rule?.getStyle() as StyleMap) || {}) };
    if (value === '') delete style[prop]; else style[prop] = value;
    this.editor.Css.setRule(selector, style, opts);
    this.designToCode();
  }

  /** Set several properties of one rule at once ('' removes a property). */
  setStyles(selector: string, values: Record<string, string>) {
    if (!this.editor) return;
    const media = this.mediaForDevice();
    const opts = media ? { atRuleType: 'media', atRuleParams: media } : {};
    const rule = this.editor.Css.getRule(selector, opts);
    const style: StyleMap = { ...((rule?.getStyle() as StyleMap) || {}) };
    for (const [prop, value] of Object.entries(values)) { if (value === '') delete style[prop]; else style[prop] = value; }
    this.editor.Css.setRule(selector, style, opts);
    this.designToCode();
  }

  // ---------- pictures ----------

  /** Path for <img src> from the current page. */
  srcFor(path: string) { return this.pagePath ? relativePath(this.pagePath, path) : path; }

  setImage(cmp: Component, sitePath: string, alt: string) {
    cmp.addAttributes({ alt });
    cmp.set('src', this.srcFor(sitePath));
    if (!this.swReady) this.fallbackMedia();
    this.designToCode();
  }

  // ---------- sound and video ----------

  /** Read the current settings of an <audio>/<video> part (for the chooser). */
  mediaInfo(cmp: Component): MediaOptions {
    const a = cmp.getAttributes() as Record<string, unknown>;
    const page = this.pagePath || '';
    const src = String(a.src ?? cmp.find('source')[0]?.getAttributes().src ?? '');
    const parent = cmp.parent();
    const cap = parent && (parent.get('tagName') || '').toLowerCase() === 'figure' ? parent.find('figcaption')[0] : undefined;
    const on = (k: string) => a[k] !== undefined && a[k] !== false;
    return {
      path: src ? resolveRef(page, src) : null,
      caption: cap ? (cap.getEl()?.textContent || '').trim() : '',
      loop: on('loop'),
      autoplay: on('autoplay'),
      width: a.width !== undefined ? String(a.width) : '',
      poster: a.poster ? resolveRef(page, String(a.poster)) : null,
    };
  }

  /** Set the file and options of an <audio>/<video> part. Writes clean HTML. */
  setMedia(cmp: Component, o: MediaOptions) {
    const isVideo = (cmp.get('tagName') || '').toLowerCase() === 'video';
    const attrs: Record<string, unknown> = { controls: true };
    if (o.path) attrs.src = this.srcFor(o.path);
    cmp.find('source').forEach(s => s.remove()); // one clear src="" is easiest to read
    const drop: string[] = [];
    if (o.loop) attrs.loop = true; else drop.push('loop');
    if (isVideo) {
      if (o.autoplay) Object.assign(attrs, { autoplay: true, muted: true, playsinline: true }); else drop.push('autoplay', 'muted', 'playsinline');
      if (o.width) attrs.width = o.width; else drop.push('width');
      if (o.poster) attrs.poster = this.srcFor(o.poster); else drop.push('poster');
    }
    cmp.removeAttributes(drop);
    cmp.addAttributes(attrs);
    // Caption: a <figure> around the player with a <figcaption>.
    const parent = cmp.parent();
    const inFigure = parent && (parent.get('tagName') || '').toLowerCase() === 'figure';
    const esc = o.caption.replace(/&/g, '&amp;').replace(/</g, '&lt;');
    if (o.caption) {
      if (inFigure) {
        const cap = parent!.find('figcaption')[0];
        if (cap) cap.components(esc); else parent!.append(`<figcaption>${esc}</figcaption>`);
      } else if (parent) {
        const at = cmp.index();
        const html = cmp.toHTML();
        const fig = parent.components().add(`<figure class="media">${html}<figcaption>${esc}</figcaption></figure>`, { at }) as unknown as Component | Component[];
        cmp.remove();
        const f = Array.isArray(fig) ? fig[0] : fig;
        const inner = f?.find(isVideo ? 'video' : 'audio')[0];
        if (inner) this.editor?.select(inner);
      }
    } else if (inFigure) {
      parent!.find('figcaption').forEach(c => c.remove());
    }
    this.designToCode();
  }

  /** When the service worker can't run (rare), show pictures with temporary blob URLs. Saved code keeps the real paths. */
  fallbackMedia() {
    const doc = this.editor?.Canvas.getDocument();
    if (!doc || !this.pagePath) return;
    doc.querySelectorAll('img').forEach((img) => {
      const src = img.getAttribute('src') || '';
      const p = resolveRef(this.pagePath!, src);
      if (!p || !isImage(p)) return;
      const data = site.read(p);
      if (data === undefined) return;
      const blob = typeof data === 'string' ? new Blob([data], { type: p.endsWith('.svg') ? 'image/svg+xml' : 'text/plain' }) : data;
      const url = URL.createObjectURL(blob);
      this.blobUrls.push(url);
      img.src = url;
    });
  }

  /** Find a component on the current page for the checker's "click to jump". */
  findAndSelect(attr: 'src' | 'href' | undefined, value: string | undefined, index?: number): boolean {
    const editor = this.editor;
    if (!editor) return false;
    let found: Component | undefined;
    if (attr && value !== undefined) {
      const all = editor.getWrapper()!.find(attr === 'src' ? 'img, source, video, audio, script' : 'a, link');
      found = all.find(c => (c.getAttributes()[attr] ?? c.get(attr)) === value);
    }
    if (!found && index !== undefined) found = editor.getWrapper()!.find('img')[index];
    if (!found) return false;
    editor.select(found);
    found.getEl()?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    return true;
  }

  pageLinkOptions(): { label: string; href: string }[] {
    if (!this.pagePath) return [];
    return site.pages().map(p => ({ label: basename(p), href: relativePath(this.pagePath!, p) }));
  }
}

export const ctl = new EditorController();

/** GrapesJS gives every part a unique id, so a page that uses the same id twice (it happens:
 *  e.g. id="toplink" on every nav link) would lose its styles in Design view and lose the ids
 *  when saved. The second and later uses are kept as data-wc-dupid, shown as the real id in the
 *  canvas (see watchFrame) and written back as id="..." (see cleanIds). */
export function keepDuplicateIds(html: string): string {
  const seen = new Set<string>();
  return html.replace(/(<[a-z][\w-]*\b[^>]*?)\sid\s*=\s*(?:"([^"]*)"|'([^']*)')/gi, (all, pre: string, a?: string, b?: string) => {
    const id = a ?? b ?? '';
    if (!id || !seen.has(id)) { seen.add(id); return all; }
    return `${pre} data-wc-dupid="${id.replace(/"/g, '&quot;')}"`;
  });
}

/** For rules whose selector has "body > ...", a copy that also matches inside GrapesJS's wrapper
 *  (same specificity thanks to :where). Media rules are kept around their copies. */
export function bodyChildShim(css: string): string {
  if (!/body\s*>/i.test(css)) return '';
  let sheet: CSSStyleSheet;
  try { sheet = new CSSStyleSheet(); sheet.replaceSync(css.replace(/@import\s+(?:url\(\s*(?:"[^"]*"|'[^']*'|[^)]*)\s*\)|"[^"]*"|'[^']*')[^;]*;/gi, '')); } catch { return ''; }
  const W = ':where([data-gjs-type="wrapper"])';
  const walk = (rules: CSSRuleList): string => {
    let out = '';
    for (const r of Array.from(rules)) {
      if (r instanceof CSSStyleRule) {
        if (!/\bbody\s*>/i.test(r.selectorText)) continue;
        const sel = r.selectorText.split(',').filter(x => /\bbody\s*>/i.test(x)).map(x => x.replace(/\bbody\s*>/gi, `body > ${W} >`)).join(', ');
        out += `${sel} { ${r.style.cssText} }\n`;
      } else if (r instanceof CSSMediaRule) {
        const inner = walk(r.cssRules);
        if (inner) out += `@media ${r.conditionText} {\n${inner}}\n`;
      } else if (typeof CSSSupportsRule !== 'undefined' && r instanceof CSSSupportsRule) {
        const inner = walk(r.cssRules);
        if (inner) out += `@supports ${r.conditionText} {\n${inner}}\n`;
      }
    }
    return out;
  };
  return walk(sheet.cssRules);
}

/** The main stylesheet's @import lines with addresses that work from the canvas. */
export function mainImports(cssPath: string, css: string): string {
  const out: string[] = [];
  for (const m of css.matchAll(/@import\s+(?:url\(\s*(?:"([^"]*)"|'([^']*)'|([^)\s]*))\s*\)|"([^"]*)"|'([^']*)')([^;]*);/gi)) {
    const ref = (m[1] ?? m[2] ?? m[3] ?? m[4] ?? m[5] ?? '').trim();
    if (!ref) continue;
    const local = resolveRef(cssPath, ref);
    const url = local ? SITE_BASE + local.split('/').map(encodeURIComponent).join('/') : ref;
    out.push(`@import url("${url}")${m[6].trim() ? ' ' + m[6].trim() : ''};`);
  }
  return out.join('\n');
}

/** A line break between two tags shows as a space in a browser (e.g. a small gap between nav links),
 *  but GrapesJS drops it. Mark it as a <wc-space> part (see blocks.ts: shown and saved as one space,
 *  not selectable, and it doesn't turn the box around it into one big text box). Not inside
 *  <pre>/<textarea>, and not inside text GrapesJS edits as a whole (only between two tags). */
export function keepSpaces(html: string): string {
  return html.split(/(<(pre|textarea)\b[\s\S]*?<\/\2\s*>)/i).map((part, i) => (i % 3 === 0 ? part.replace(/>[ \t\r]*\n\s*</g, '><wc-space></wc-space><') : i % 3 === 1 ? part : '')).join('');
}

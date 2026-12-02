import { useCallback, useEffect, useRef, useState } from 'react';
import type { Component } from 'grapesjs';
import { site, canUseFolders, fileProblem } from './lib/site';
import { isHtml, slug, relativePath, basename, dirname } from './lib/paths';
import { newPageHtml } from './lib/templates';
import { findNav, splitPage } from './lib/page';
import { ctl, SITE_BASE, type DeviceId } from './editor/controller';
import { navBlockHtml } from './editor/blocks';
import { installClipboard } from './editor/clipboard';
import { installPartMenu } from './editor/partMenu';
import { PartMenu } from './ui/PartMenu';
import { TutorialsMenu } from './ui/Tutorials';
import type { Problem } from './lib/checker';
import { FileTree } from './ui/FileTree';
import { RightPanel, type RightTab } from './ui/RightPanel';
import { CodePane, codeUndo, codeRedo } from './ui/CodePane';
import { Welcome, HelpPanel, CheckPanel, PictureModal, MediaModal, AiCodeModal, Tour, addPictureFiles } from './ui/Panels';
import { DialogHost, confirmDialog, promptDialog, alertDialog } from './ui/dialogs';
import { Icon } from './ui/icons';
import { useZipDrop, DropHint } from './ui/zipDrop';
import { usePanelWidths, PanelHandle } from './ui/panelResize';
import { renamePath, nameProblem, joinPath } from './lib/rename';

type View = 'design' | 'split' | 'code';

function useStored<T extends string | boolean>(key: string, initial: T): [T, (v: T) => void] {
  const [v, setV] = useState<T>(() => {
    try { const s = localStorage.getItem(key); if (s !== null) return JSON.parse(s) as T; } catch { /* private mode */ }
    return initial;
  });
  const set = (nv: T) => { setV(nv); try { localStorage.setItem(key, JSON.stringify(nv)); } catch { /* ignore */ } };
  return [v, set];
}

function pageLabel(path: string) {
  const name = basename(path).replace(/\.html?$/i, '');
  if (name === 'index') return 'Home';
  return name.replace(/[-_]+/g, ' ').replace(/^\w/, c => c.toUpperCase());
}

function download(blob: Blob, name: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}

export default function App() {
  const [version, setVersion] = useState(0);
  const [more, setMore] = useStored<boolean>('webcraft.moreTools', false);
  const [theme, setTheme] = useStored<string>('webcraft.theme', 'light');
  const [tourSeen, setTourSeen] = useStored<boolean>('webcraft.tourSeen', false);
  const [view, setView] = useState<View>('design');
  const [page, setPage] = useState<string | null>(null);
  const [extraFiles, setExtraFiles] = useState<string[]>([]);
  const [activeCode, setActiveCode] = useState<string | null>(null);
  const [rightTab, setRightTab] = useState<RightTab>('add');
  const [welcome, setWelcome] = useState(false);
  const [remembered, setRemembered] = useState<string | null>(null);
  const [browserSite, setBrowserSite] = useState<string | null>(null);
  const [help, setHelp] = useState(false);
  const [check, setCheck] = useState(false);
  const [tour, setTour] = useState<number | null>(null);
  const [picker, setPicker] = useState<{ cmp: Component; isNew: boolean } | null>(null);
  const [mediaPick, setMediaPick] = useState<{ cmp: Component; isNew: boolean } | null>(null);
  const [aiPart, setAiPart] = useState<Component | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [menu, setMenu] = useState(false);
  const [editorReady, setEditorReady] = useState(false);
  const [split, setSplit] = useState(50);
  const [wrap, setWrap] = useStored<boolean>('webcraft.wrap', true);
  const panels = usePanelWidths();
  const workspaceRef = useRef<HTMLDivElement>(null);
  const [busy, setBusy] = useState(false);
  const lastFocus = useRef<'design' | 'code'>('design');
  const canvasRef = useRef<HTMLDivElement>(null);
  const zipRef = useRef<HTMLInputElement>(null);
  const picRef = useRef<HTMLInputElement>(null);
  const mounts = { styles: useRef<HTMLDivElement>(null), layers: useRef<HTMLDivElement>(null), traits: useRef<HTMLDivElement>(null), selectors: useRef<HTMLDivElement>(null) };
  const mainRef = useRef<HTMLDivElement>(null);

  const notify = useCallback((m: string) => { setToast(m); window.setTimeout(() => setToast(t => (t === m ? null : t)), 4500); }, []);

  useEffect(() => { document.documentElement.dataset.theme = theme; }, [theme]);
  // A file dropped anywhere except the welcome card or My site must not make the browser leave WebCraft.
  useEffect(() => {
    const guard = (e: DragEvent) => {
      if (!Array.from(e.dataTransfer?.types || []).includes('Files')) return;
      if ((e.target as Element | null)?.closest?.('[data-zip-drop]')) return;
      e.preventDefault();
      if (e.type === 'dragover' && e.dataTransfer) e.dataTransfer.dropEffect = 'none';
    };
    window.addEventListener('dragover', guard);
    window.addEventListener('drop', guard);
    return () => { window.removeEventListener('dragover', guard); window.removeEventListener('drop', guard); };
  }, []);
  useEffect(() => site.subscribe(() => setVersion(v => v + 1)), []);
  useEffect(() => ctl.subscribe(() => setVersion(v => v + 1)), []);

  // ---------- start-up ----------
  useEffect(() => {
    site.confirm = (m) => confirmDialog('Please check', <p style={{ whiteSpace: 'pre-wrap' }}>{m}</p>, 'Yes');
    ctl.onNotice = notify;
    ctl.onPickImage = (cmp, isNew) => setPicker({ cmp, isNew });
    ctl.onPickMedia = (cmp, isNew) => setMediaPick({ cmp, isNew });
    ctl.onAiCode = (cmp) => setAiPart(cmp);
    ctl.onOpenPage = (p) => openPage(p);
    (window as unknown as { webcraft: unknown }).webcraft = { site, ctl };
    (async () => {
      if ('serviceWorker' in navigator) {
        try {
          await navigator.serviceWorker.register('./sw.js', { scope: './' });
          await navigator.serviceWorker.ready;
          if (!navigator.serviceWorker.controller) {
            await new Promise<void>(res => {
              navigator.serviceWorker.addEventListener('controllerchange', () => res(), { once: true });
              window.setTimeout(res, 4000);
            });
          }
          ctl.swReady = Boolean(navigator.serviceWorker.controller);
        } catch (e) { console.warn('Service worker unavailable', e); }
      }
      // Start the Design canvas once the service worker is in charge, so it can serve the site.
      const editor = ctl.init(canvasRef.current!, { styles: mounts.styles.current!, layers: mounts.layers.current!, traits: mounts.traits.current!, selectors: mounts.selectors.current! });
      installClipboard(editor);
      installPartMenu(editor, mounts.layers.current!);
      await new Promise<void>(res => {
        const t0 = Date.now();
        const tick = () => (ctl.canvasReady || Date.now() - t0 > 8000 ? res() : window.setTimeout(tick, 100));
        editor.on('load', tick);
        tick();
      });
      setEditorReady(true);
      const rem = await site.rememberedFolder();
      setRemembered(rem?.name ?? null);
      const bs = await site.browserSiteName();
      setBrowserSite(bs);
      if (bs && await site.loadBrowser()) afterOpen();
      else setWelcome(true);
    })();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Keep the Navigation bar block pointing at this site's pages.
  useEffect(() => {
    const b = ctl.editor?.Blocks.get('wc-nav');
    if (b && page) b.set('content', navBlockHtml(site.pages().map(p => ({ label: pageLabel(p), href: relativePath(page, p) }))));
  }, [version, page]);

  useEffect(() => { ctl.designVisible = view !== 'code'; }, [view]);

  // Re-measure the canvas when the layout changes.
  useEffect(() => { window.setTimeout(() => ctl.editor?.refresh(), 50); }, [view, more, split, help, check, panels.widths]);

  // ---------- opening ----------
  function afterOpen(prefer?: string) {
    setWelcome(false);
    if (site.mode === 'folder' && site.unreadable.length) {
      const list = site.unreadable;
      void alertDialog('Some files could not be opened', `WebCraft couldn’t read ${list.length} file${list.length === 1 ? '' : 's'}: ${list.slice(0, 6).join(', ')}${list.length > 6 ? '…' : ''}. Another program may have ${list.length === 1 ? 'it' : 'them'} open, or OneDrive (or the school network) may still be copying ${list.length === 1 ? 'it' : 'them'}. Close other programs, wait a moment and open the folder again. Nothing in your folder was changed.`);
    }
    setExtraFiles([]);
    const pages = site.pages();
    const first = prefer && site.has(prefer) ? prefer : pages.includes('index.html') ? 'index.html' : pages[0];
    if (first) openPage(first);
    else { setPage(null); notify('This site has no web pages yet. Click “New page” to make one.'); }
    if (!tourSeen) { setTourSeen(true); window.setTimeout(() => setTour(0), 400); }
  }

  function openPage(path: string) {
    ctl.designToCode();
    setPage(path);
    ctl.loadPage(path);
    setActiveCode(path);
  }

  function openFile(path: string) {
    if (isHtml(path)) { openPage(path); return; }
    if (!extraFiles.includes(path)) setExtraFiles([...extraFiles, path]);
    setActiveCode(path);
    if (view === 'design') setView(more ? 'split' : 'code');
  }

  async function guardUnsaved(): Promise<boolean> {
    if (!site.isOpen || site.dirtyCount === 0 || site.mode !== 'folder') {
      if (site.mode === 'browser') {
        return confirmDialog('Replace the site in this browser?', 'Your current site is kept in this browser. Opening another one replaces it. Download a .zip first (⋯ More) if you want to keep a copy.', 'Replace it', { danger: true });
      }
      return true;
    }
    return confirmDialog('You have unsaved changes', `${site.dirtyCount} file(s) have changes that are not saved to your folder. Open something else anyway? Your changes will be lost.`, 'Lose changes', { danger: true });
  }

  async function run(fn: () => Promise<void>) {
    setBusy(true);
    try { await fn(); } catch (e) {
      const name = (e as any)?.name;
      const fileError = ['NotReadableError', 'NoModificationAllowedError', 'InvalidStateError', 'NotFoundError', 'NotAllowedError', 'SecurityError', 'QuotaExceededError'].includes(name);
      await alertDialog('Something went wrong', fileError
        ? `WebCraft couldn’t finish because ${fileProblem(e)} Your work is still here in WebCraft. Close other programs that use your site’s files, wait a few seconds and try again. To be safe, use ⋯ More > Download .zip to keep a copy.`
        : String((e as Error)?.message || e));
    } finally { setBusy(false); }
  }

  const startTemplate = (id: string) => run(async () => {
    if (site.isOpen && !(await guardUnsaved())) return;
    await site.startTemplate(id, id === 'kiosk' ? 'My kiosk' : 'My website');
    setBrowserSite(site.name);
    afterOpen();
    notify('Your new site is saved in this browser. Use ⋯ More > Download .zip to keep a copy.');
  });
  const openFolder = () => run(async () => {
    if (site.isOpen && !(await guardUnsaved())) return;
    if (await site.openFolder()) { setRemembered(site.name); afterOpen(); notify(`Opened the folder “${site.name}”. Save writes straight into it.`); }
    else notify('No folder opened. Pick the folder that holds your website (for example “My website”), not OneDrive, Desktop, Downloads, Documents or a whole drive. If the browser says it “contains system files”, make a new folder for your site inside Documents, move your site’s files into it and pick that folder.');
  });
  const reconnect = () => run(async () => {
    const { recovered } = await site.reconnect();
    afterOpen();
    notify(recovered.length ? `Brought back unsaved changes in ${recovered.length} file(s). Press Save to keep them.` : `Opened “${site.name}”.`);
  });
  const continueBrowser = () => run(async () => { if (await site.loadBrowser()) afterOpen(); });
  const openZip = () => zipRef.current?.click();
  /** A file dropped on the welcome card or My site: a .zip opens like "Open a .zip". */
  const onDropFiles = (files: File[]) => {
    const zip = files.find(f => /\.zip$/i.test(f.name) || /zip/.test(f.type));
    if (zip) { onZipChosen(zip); return; }
    notify('Drop a .zip of a website here to open it. To add pictures, use “Add picture”.');
  };
  const onZipChosen = (f: File | undefined) => f && run(async () => {
    if (site.isOpen && !(await guardUnsaved())) return;
    await site.importZip(f, f.name);
    setBrowserSite(site.name);
    afterOpen();
    notify(`Opened ${f.name}. It is saved in this browser.`);
  });

  // ---------- commands ----------
  const save = () => run(async () => {
    ctl.designToCode();
    const { saved, skipped, failed } = await site.save();
    if (failed.length) {
      const why = [...new Set(failed.map(f => f.why))].join(' Or ');
      const zip = await confirmDialog('Some files were not saved',
        `${saved ? `Saved ${saved} file${saved === 1 ? '' : 's'}, but ` : ''}WebCraft couldn’t save ${failed.map(f => f.path).join(', ')} because ${why} Your changes are still here. Close other programs that use your site’s files, wait a few seconds and press Save again. If it keeps happening, download a .zip so you have a safe copy (and keep your site folder somewhere OneDrive doesn’t sync).`,
        'Download .zip', { cancel: 'OK' });
      if (zip) { download(await site.exportZip(), `${slug(site.name) || 'website'}.zip`); notify('Downloaded a .zip of your whole site.'); }
      return;
    }
    notify(site.mode === 'folder'
      ? `Saved ✓ ${saved} file${saved === 1 ? '' : 's'} into “${site.name}”${skipped.length ? `. Not saved: ${skipped.join(', ')}` : ''}`
      : 'Saved in this browser ✓ Use ⋯ More > Download .zip to keep a copy.');
  });

  const preview = () => run(async () => {
    if (!page) return;
    ctl.designToCode();
    await site.flush();
    if (ctl.swReady) { window.open(SITE_BASE + page.split('/').map(encodeURIComponent).join('/'), '_blank', 'noopener'); return; }
    // Fallback without a service worker: one page with its stylesheet built in.
    let html = site.readText(page) || '';
    if (ctl.cssPath) html = html.replace(/<\/head>/i, `<style>${site.readText(ctl.cssPath) || ''}</style></head>`);
    window.open(URL.createObjectURL(new Blob([html], { type: 'text/html' })), '_blank');
    notify('Preview is limited in this browser: links between pages and pictures may not work.');
  });

  const exportZip = () => run(async () => {
    ctl.designToCode();
    download(await site.exportZip(), `${slug(site.name) || 'website'}.zip`);
    notify('Downloaded a .zip of your whole site.');
  });

  const newPage = () => run(async () => {
    const name = await promptDialog('New page', 'Page name', '', 'For example “Gallery” or “Contact us”. WebCraft makes the file name for you.', 'Make page');
    if (!name || !name.trim()) return;
    // The home page is always index.html (the page a browser opens first).
    const path = /^(home|home page|index)$/i.test(name.trim()) && !site.has('index.html') ? 'index.html' : `${slug(name)}.html`;
    if (site.has(path)) { await alertDialog('That page already exists', `Your site already has ${path}. Choose a different name.`); return; }
    const from = page && site.has(page) ? page : site.pages()[0];
    const fromHtml = from ? site.readText(from) || '' : '';
    const css = ctl.cssPath || (site.has('css/style.css') ? 'css/style.css' : null);
    let nav = fromHtml ? findNav(fromHtml) : null;
    if (nav && from) nav = nav.replace(/\s+aria-current="page"/g, '');
    // Copy the template's header (logo, nav bar) and footer too, so every page matches.
    const body = fromHtml ? splitPage(fromHtml).body : '';
    const header = /<header\b[\s\S]*?<\/header\s*>/i.exec(body)?.[0].replace(/\s+aria-current="page"/g, '') || null;
    const footer = /<footer\b[\s\S]*?<\/footer\s*>/i.exec(body)?.[0] || null;
    let top = header ? (nav && !/<nav\b/i.test(header) ? header + '\n' + nav : header) : nav;
    // The first page of a new site gets a header ready for the logo and navigation bar (the template page).
    if (!fromHtml) top = '<header class="site-header">\n  <p>Put your logo and navigation bar here.</p>\n</header>';
    let fresh = newPageHtml(name.trim(), css ? relativePath(path, css) : null, top);
    if (footer) fresh = fresh.replace(/<\/main>\n/, `</main>\n${footer}\n`);
    site.write(path, fresh);
    const withNav = site.pages().filter(p => p !== path && /<nav\b[^>]*class="[^"]*site-nav/i.test(site.readText(p) || ''));
    if (withNav.length && await confirmDialog('Add it to the navigation bar?', `Add a link to “${name.trim()}” in the navigation bar on your other ${withNav.length} page(s)?`, 'Yes, add the link', { cancel: 'No thanks' })) {
      ctl.designToCode();
      for (const p of withNav) {
        const html = site.readText(p) || '';
        const updated = html.replace(/(<nav\b[^>]*class="[^"]*site-nav[^"]*"[^>]*>[\s\S]*?)(\n?\s*<\/nav>)/i, (_m, a: string, b: string) => {
          const indent = /\n([ \t]*)<a\b/.exec(a)?.[1] ?? '  ';
          return `${a}\n${indent}<a href="${relativePath(p, path)}">${name.trim().replace(/</g, '&lt;')}</a>${b}`;
        });
        site.write(p, updated);
      }
      // Also update the open new page's own nav copy.
      const own = site.readText(path) || '';
      site.write(path, own.replace(/(<nav\b[^>]*class="[^"]*site-nav[^"]*"[^>]*>[\s\S]*?)(\n?\s*<\/nav>)/i, (_m, a: string, b: string) => {
        const indent = /\n([ \t]*)<a\b/.exec(a)?.[1] ?? '  ';
        return a.includes(`href="${basename(path)}"`) ? a + b : `${a}\n${indent}<a href="${basename(path)}" aria-current="page">${name.trim().replace(/</g, '&lt;')}</a>${b}`;
      }));
    }
    openPage(path);
    notify(`Made ${path}.`);
  });

  const newFolder = () => run(async () => {
    const name = await promptDialog('New folder', 'Folder name', '', 'For example “images” or “css”.', 'Make folder');
    if (!name || !name.trim()) return;
    site.createFolder(slug(name));
    notify(`Made the folder ${slug(name)}. ${site.mode === 'folder' ? 'It is created on your computer when you Save.' : ''}`);
  });

  const addPicture = () => picRef.current?.click();

  const deleteFile = (path: string) => run(async () => {
    const ok = await confirmDialog(`Delete ${path}?`, site.mode === 'folder'
      ? 'This deletes the file from your folder on your computer straight away. It can\'t be undone in WebCraft.'
      : 'This deletes the file from your site. It can\'t be undone.', 'Delete', { danger: true });
    if (!ok) return;
    await site.deleteFile(path);
    setExtraFiles(f => f.filter(x => x !== path));
    if (path === page) { const next = site.pages()[0]; if (next) openPage(next); else setPage(null); }
    notify(`Deleted ${path}.`);
  });

  /** My site > Folders: rename a file or folder; links to it are updated on every page. */
  const renameItem = (path: string, isFolder: boolean) => run(async () => {
    const old = basename(path);
    const name = await promptDialog(isFolder ? 'Rename folder' : 'Rename file', 'New name', old,
      isFolder ? 'Links to the files in this folder are updated on every page.' : 'Links to this file are updated on every page.', 'Rename');
    if (name === null) return;
    let n = name.trim();
    if (!n || n === old) return;
    const problem = nameProblem(n);
    if (problem) { await alertDialog('That name can\'t be used', problem); return; }
    const oldExt = /\.[^./]+$/.exec(old)?.[0] || '';
    if (!isFolder && oldExt && !/\.[^./]+$/.test(n)) n += oldExt; // "about" -> "about.html"
    if (!isFolder && oldExt.toLowerCase() !== (/\.[^./]+$/.exec(n)?.[0] || '').toLowerCase()) {
      await alertDialog('Keep the same ending', `Keep “${oldExt}” at the end of the name, so the file still works.`); return;
    }
    const to = joinPath(dirname(path), n);
    if (to.toLowerCase() !== path.toLowerCase() && (site.has(to) || site.allFolders().includes(to))) { await alertDialog('That name is already used', `There is already “${to}” in your site. Choose a different name.`); return; }
    ctl.designToCode();
    const { moved, updated } = await renamePath(path, to, isFolder);
    setExtraFiles(f => f.map(x => moved.get(x) ?? x));
    await site.flush(); // Design view loads pictures from the browser's copy of the site
    if (page) {
      // Reload Design view: the page (or its stylesheet or pictures) may have a new name.
      const next = moved.get(page) ?? page;
      setPage(next); ctl.loadPage(next); setActiveCode(next);
    }
    notify(`Renamed ${path} to ${to}.${updated.length ? ` Links updated in ${updated.length} file${updated.length === 1 ? '' : 's'}.` : ''}`);
  });

  const deleteFolder = (path: string) => run(async () => {
    const files = site.paths().filter(p => p.startsWith(path + '/'));
    const ok = await confirmDialog(`Delete the folder ${path}?`, (files.length ? `It has ${files.length} file${files.length === 1 ? '' : 's'} in it, which will be deleted too. ` : 'The folder is empty. ')
      + (site.mode === 'folder' ? 'Files are deleted from your folder on your computer straight away. It can\'t be undone in WebCraft.' : 'It can\'t be undone.'), 'Delete', { danger: true });
    if (!ok) return;
    for (const f of files) await site.deleteFile(f);
    site.renameFolder(path, null);
    setExtraFiles(f => f.filter(x => !x.startsWith(path + '/')));
    if (page && page.startsWith(path + '/')) { const next = site.pages()[0]; if (next) openPage(next); else setPage(null); }
    notify(`Deleted the folder ${path}.`);
  });

  const undo = () => (lastFocus.current === 'code' && view !== 'design' ? codeUndo() : ctl.undo());
  const redo = () => (lastFocus.current === 'code' && view !== 'design' ? codeRedo() : ctl.redo());

  const jump = (p: Problem) => {
    if (isHtml(p.page) && p.kind !== 'title' && p.kind !== 'stylesheet' && p.kind !== 'script') {
      if (p.page !== page) openPage(p.page);
      if (view === 'code') setView(more ? 'split' : 'design');
      window.setTimeout(() => { if (!ctl.findAndSelect(p.attr, p.value, p.index)) { setActiveCode(p.page); } else setRightTab('style'); }, 200);
    } else {
      if (isHtml(p.page)) { if (p.page !== page) openPage(p.page); } else openFile(p.page);
      setActiveCode(p.page);
      if (view === 'design') setView(more ? 'split' : 'code');
    }
  };

  // ---------- keyboard + leaving ----------
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); if (site.isOpen) save(); }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'p' && site.isOpen) { e.preventDefault(); preview(); }
    };
    const onLeave = (e: BeforeUnloadEvent) => {
      ctl.designToCode();
      void site.flush();
      if (site.mode === 'folder' && site.dirtyCount > 0) { e.preventDefault(); e.returnValue = ''; }
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('beforeunload', onLeave);
    // Grapes canvas lives in an iframe: catch Ctrl+S there too.
    const frameKeys = () => { const w = ctl.editor?.Canvas.getWindow(); w?.addEventListener('keydown', onKey); return w; };
    const w = editorReady ? frameKeys() : null;
    return () => { window.removeEventListener('keydown', onKey); window.removeEventListener('beforeunload', onLeave); w?.removeEventListener('keydown', onKey); };
  });

  // Autosave every 30 s: a copy is always kept in this browser.
  useEffect(() => {
    const t = window.setInterval(() => { if (site.isOpen) { ctl.designToCode(); void site.flush(); } }, 30000);
    return () => window.clearInterval(t);
  }, []);

  // ---------- render ----------
  const dirty = site.dirtyCount;
  const status = !site.isOpen ? '' : site.mode === 'folder'
    ? (dirty ? `Unsaved changes (${dirty})` : 'Saved ✓')
    : (dirty ? 'Saving…' : 'Saved in this browser ✓');
  const codeFiles = [...new Set([page, ctl.cssPath, ...extraFiles].filter((x): x is string => Boolean(x)))];
  const showDesign = view !== 'code';
  const showCode = view !== 'design';
  const device = ctl.device;

  const startDrag = (e: React.PointerEvent) => {
    const box = mainRef.current!.getBoundingClientRect();
    const move = (ev: PointerEvent) => setSplit(Math.min(80, Math.max(20, ((ev.clientX - box.left) / box.width) * 100)));
    const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); document.body.classList.remove('dragging'); };
    document.body.classList.add('dragging');
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    e.preventDefault();
  };

  return (
    <div className={'app' + (more ? ' more-tools' : ' simple')}>
      <header className="topbar">
        <div className="brand" title="WebCraft: visual web page editor">
          <img src="./favicon.svg" alt="" width="30" height="30" /><span>WebCraft</span>
        </div>
        <div className="tb-group">
          <button type="button" className="tb-btn" onClick={() => setWelcome(true)} title="Start a new site, open a folder on your computer, or open a .zip"><Icon name="open" /> Open my site</button>
          <button type="button" className="tb-btn" onClick={newPage} disabled={!site.isOpen} title="Make a new web page for this site"><Icon name="plus" /> New page</button>
          <button type="button" className="tb-btn primary" onClick={save} disabled={!site.isOpen} data-tour="save" title={site.mode === 'folder' ? 'Save your changes into your folder (Ctrl+S)' : 'Save your site in this browser (Ctrl+S)'}><Icon name="save" /> Save</button>
          <button type="button" className="tb-btn" onClick={preview} disabled={!page} title="Open this page in a new tab, working like a real website (Ctrl+P)"><Icon name="preview" /> Preview</button>
          <button type="button" className="tb-btn" onClick={() => { setCheck(!check); setHelp(false); }} disabled={!site.isOpen} aria-pressed={check} title="Find broken links, missing pictures, missing alt text and missing page titles"><Icon name="check" /> Check my site</button>
        </div>
        <div className="tb-group">
          <button type="button" className="tb-icon" onClick={undo} disabled={!site.isOpen} title="Undo (Ctrl+Z)" aria-label="Undo"><Icon name="undo" /><span>Undo</span></button>
          <button type="button" className="tb-icon" onClick={redo} disabled={!site.isOpen} title="Redo (Ctrl+Y)" aria-label="Redo"><Icon name="redo" /><span>Redo</span></button>
        </div>
        <div className="seg views" role="group" aria-label="View" data-tour="views">
          <button type="button" aria-pressed={view === 'design'} onClick={() => { if (view !== 'design') ctl.codeToDesign(); setView('design'); }} title="See and edit your page visually"><Icon name="design" size={18} /> Design</button>
          {more && <button type="button" aria-pressed={view === 'split'} onClick={() => setView('split')} title="Code and Design side by side"><Icon name="split" size={18} /> Split</button>}
          <button type="button" aria-pressed={view === 'code'} onClick={() => { ctl.designToCode(); setView('code'); }} title="See and edit the HTML and CSS code"><Icon name="code" size={18} /> Code</button>
        </div>
        <div className="seg devices" role="group" aria-label="Screen size">
          {([['desktop', 'desktop', 'Computer screen'], ['tablet', 'tablet', 'Tablet screen (768 px wide)'], ['mobile', 'phone', 'Phone screen (375 px wide)']] as [DeviceId, string, string][]).map(([id, icon, title]) => (
            <button key={id} type="button" aria-pressed={device === id} onClick={() => { ctl.setDevice(id); if (view === 'code') setView('design'); }} title={title} aria-label={title}><Icon name={icon} /></button>
          ))}
        </div>
        <span className={'status' + (dirty && site.mode === 'folder' ? ' unsaved' : '')} role="status">{busy ? 'Working…' : status}</span>
        <div className="tb-right">
          <button type="button" className={'mode-switch' + (more ? ' on' : '')} onClick={() => { setMore(!more); if (more && view === 'split') setView('design'); }} title={more ? 'Go back to the simple set of tools' : 'Show extra tools: Split view, every CSS setting, page parts tree and more blocks'} aria-pressed={more}>
            <Icon name="tools" /> {more ? 'More tools: on' : 'Simple'}
          </button>
          <TutorialsMenu />
          <button type="button" className="tb-icon" onClick={() => { setHelp(!help); setCheck(false); }} title="Help and how-tos" aria-label="Help" aria-pressed={help}><Icon name="help" /><span>Help</span></button>
          <div className="menu-wrap">
            <button type="button" className="tb-icon" onClick={() => setMenu(!menu)} aria-expanded={menu} title="More options: download .zip, open a .zip, light/dark, full screen" aria-label="More options"><Icon name="more" /><span>More</span></button>
            {menu && (
              <div className="menu" role="menu" onClick={() => setMenu(false)}>
                <button type="button" role="menuitem" onClick={exportZip} disabled={!site.isOpen}><Icon name="zip" /> Download .zip of my site</button>
                <button type="button" role="menuitem" onClick={openZip}><Icon name="open" /> Open a .zip…</button>
                <button type="button" role="menuitem" onClick={openFolder} disabled={!canUseFolders}><Icon name="folder" /> Open a folder on my computer…</button>
                <button type="button" role="menuitem" onClick={() => setWelcome(true)}><Icon name="plus" /> Start a new site from a template…</button>
                <hr />
                <button type="button" role="menuitem" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}><Icon name={theme === 'dark' ? 'sun' : 'moon'} /> {theme === 'dark' ? 'Light' : 'Dark'} colours</button>
                <button type="button" role="menuitem" onClick={() => setWrap(!wrap)}><Icon name="code" /> Code: {wrap ? 'don\'t wrap' : 'wrap'} long lines</button>
                <button type="button" role="menuitem" onClick={() => { if (document.fullscreenElement) void document.exitFullscreen(); else void document.documentElement.requestFullscreen?.(); }}><Icon name="fullscreen" /> Full screen</button>
                <button type="button" role="menuitem" onClick={() => setTour(0)}><Icon name="help" /> Show the tips again</button>
              </div>
            )}
          </div>
        </div>
      </header>

      <div className="workspace" ref={workspaceRef} style={panels.style}>
        {site.isOpen ? (
          <FileTree currentPage={page} activeFile={view !== 'design' ? activeCode : null} onOpen={openFile} onNewPage={newPage} onNewFolder={newFolder} onAddPicture={addPicture} onDelete={deleteFile} onDropFiles={onDropFiles} onRename={renameItem} onDeleteFolder={deleteFolder} />
        ) : <EmptyLeft onOpen={() => setWelcome(true)} onDropFiles={onDropFiles} />}

        <main className={'center view-' + view} ref={mainRef} style={view === 'split' ? { gridTemplateColumns: `${split}% 8px 1fr` } : undefined}>
          <PanelHandle side="left" workspace={() => workspaceRef.current} onChange={panels.set} />
          <PanelHandle side="right" workspace={() => workspaceRef.current} onChange={panels.set} />
          <div className="code-col" hidden={!showCode}>
            <CodePane files={codeFiles} active={activeCode && codeFiles.includes(activeCode) ? activeCode : page} setActive={setActiveCode}
              onClose={(p) => { setExtraFiles(f => f.filter(x => x !== p)); if (activeCode === p) setActiveCode(page); }}
              version={version} wrap={wrap} onFocus={() => { lastFocus.current = 'code'; }} />
          </div>
          {view === 'split' && <div className="splitter" role="separator" aria-orientation="vertical" aria-label="Drag to resize" title="Drag to resize" onPointerDown={startDrag} />}
          <div className="design-col" hidden={!showDesign} data-tour="canvas" onPointerDownCapture={() => { lastFocus.current = 'design'; }}>
            {page && <div className="design-caption">Editing <strong>{page}</strong>{device !== 'desktop' && <> · {device === 'mobile' ? 'Phone' : 'Tablet'} size</>}{device === 'desktop' && ctl.zoomed && <span title="This page has styles for smaller screens, so Design view shows it at computer width, made smaller to fit."> · Computer size, zoomed out to fit</span>}</div>}
            <div className="canvas-host"><div ref={canvasRef} className="gjs" /></div>
            {!page && site.isOpen && <div className="canvas-empty">Open or make a page to start.</div>}
          </div>
        </main>

        <RightPanel more={more} tab={rightTab} setTab={setRightTab} version={version} onChangePicture={(cmp) => setPicker({ cmp, isNew: false })} onChangeMedia={(cmp) => setMediaPick({ cmp, isNew: false })} mounts={mounts} editorReady={editorReady} />
        {help && <HelpPanel onClose={() => setHelp(false)} onTour={() => { setHelp(false); setTour(0); }} />}
        {check && <CheckPanel onClose={() => setCheck(false)} onJump={jump} version={version} />}
      </div>


      <input ref={zipRef} type="file" accept=".zip,application/zip" hidden onChange={e => { onZipChosen(e.target.files?.[0]); e.target.value = ''; }} />
      <input ref={picRef} type="file" accept="image/*" multiple hidden onChange={async e => {
        if (!e.target.files?.length) return;
        const added = await addPictureFiles(e.target.files);
        notify(added.length ? `Added ${added.join(', ')} to your images folder.` : 'Those files are not pictures.');
        e.target.value = '';
      }} />

      {welcome && <Welcome remembered={remembered} browserSite={site.isOpen ? null : browserSite} onTemplate={startTemplate} onFolder={openFolder} onReconnect={reconnect} onZip={openZip} onContinueBrowser={continueBrowser} onClose={site.isOpen ? () => setWelcome(false) : undefined} onDropFiles={onDropFiles} />}
      {picker && <PictureModal cmp={picker.cmp} isNew={picker.isNew} onDone={(path, alt) => {
        const { cmp, isNew } = picker;
        setPicker(null);
        if (path) ctl.setImage(cmp, path, alt);
        else if (isNew) {
          const ph = site.paths().find(p => /placeholder/i.test(p));
          if (ph) ctl.setImage(cmp, ph, alt || 'Placeholder picture'); else { cmp.remove(); ctl.designToCode(); }
        } else if (alt !== (cmp.getAttributes().alt || '')) { cmp.addAttributes({ alt }); ctl.designToCode(); }
      }} />}
      {mediaPick && <MediaModal kind={(mediaPick.cmp.get('tagName') || '').toLowerCase() === 'audio' ? 'audio' : 'video'} isNew={mediaPick.isNew} initial={ctl.mediaInfo(mediaPick.cmp)} onDone={(o) => {
        const { cmp, isNew } = mediaPick;
        setMediaPick(null);
        if (o && o.path) ctl.setMedia(cmp, o);
        else if (isNew) { cmp.remove(); ctl.designToCode(); }
      }} />}
      {aiPart && <AiCodeModal cmp={aiPart} onClose={(added) => {
        const cmp = aiPart;
        setAiPart(null);
        if (!added && cmp.getClasses().every((c: string) => !/^wc-ai-\d+$/.test(c))) { cmp.remove(); ctl.designToCode(); }
        else if (added) notify('Code added. Click Preview to test it.');
      }} />}
      {tour !== null && <Tour step={tour} setStep={setTour} />}
      {toast && <div className="toast" role="status" onClick={() => setToast(null)}>{toast}</div>}
      <PartMenu />
      <DialogHost />
    </div>
  );
}

function EmptyLeft({ onOpen, onDropFiles }: { onOpen: () => void; onDropFiles: (files: File[]) => void }) {
  const { over, dropProps } = useZipDrop(onDropFiles);
  return (
    <aside className={'left-panel empty-left' + (over ? ' drop-over' : '')} {...dropProps}>
      <DropHint show={over} />
      <p>No site open.</p><button type="button" className="btn-primary" onClick={onOpen}>Open my site</button>
    </aside>
  );
}

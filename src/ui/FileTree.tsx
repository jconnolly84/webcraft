import { useEffect, useRef, useState, type KeyboardEvent, type MouseEvent as RMouseEvent, type ReactElement } from 'react';
import { site } from '../lib/site';
import { isHtml, isCss, isJs, isImage, isAudio, isVideo, basename, dirname } from '../lib/paths';
import { Icon } from './icons';
import { useZipDrop, DropHint } from './zipDrop';

interface Props {
  currentPage: string | null;
  activeFile: string | null;
  onOpen: (path: string) => void;
  onNewPage: () => void;
  onNewFolder: () => void;
  onAddPicture: () => void;
  onDelete: (path: string) => void;
  /** Files dropped on the panel (a .zip opens like "Open a .zip"). */
  onDropFiles?: (files: File[]) => void;
  /** Folders view: rename a file or folder, delete a folder. */
  onRename?: (path: string, isFolder: boolean) => void;
  onDeleteFolder?: (path: string) => void;
}

type TreeView = 'list' | 'folders';
const VIEW_KEY = 'webcraft.siteView';
const CLOSED_KEY = 'webcraft.closedFolders';
const loadView = (): TreeView => { try { return localStorage.getItem(VIEW_KEY) === 'folders' ? 'folders' : 'list'; } catch { return 'list'; } };
const loadClosed = (): Set<string> => { try { return new Set(JSON.parse(localStorage.getItem(CLOSED_KEY) || '[]') as string[]); } catch { return new Set(); } };
const store = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } };

interface MenuState { x: number; y: number; path: string; isFolder: boolean; from: HTMLElement | null }

/** Right-click menu for a row in the Folders view: Open, Rename…, Delete…. */
function TreeMenu({ menu, onClose, onOpen, onRename, onDelete }: { menu: MenuState; onClose: () => void; onOpen: () => void; onRename: () => void; onDelete: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.querySelector('button')?.focus();
    const away = (e: Event) => { if (!ref.current?.contains(e.target as Node)) onClose(); };
    window.addEventListener('pointerdown', away, true);
    window.addEventListener('blur', onClose);
    window.addEventListener('resize', onClose);
    return () => { window.removeEventListener('pointerdown', away, true); window.removeEventListener('blur', onClose); window.removeEventListener('resize', onClose); };
  }, [onClose]);
  const close = () => { onClose(); menu.from?.focus(); };
  const key = (e: KeyboardEvent) => {
    const items = [...(ref.current?.querySelectorAll('button') || [])];
    const i = items.indexOf(document.activeElement as HTMLButtonElement);
    if (e.key === 'Escape' || e.key === 'Tab') { e.preventDefault(); close(); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); items[(i + 1) % items.length]?.focus(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); items[(i - 1 + items.length) % items.length]?.focus(); }
  };
  const run = (fn: () => void) => () => { onClose(); fn(); };
  const left = Math.min(menu.x, window.innerWidth - 200), top = Math.min(menu.y, window.innerHeight - 150);
  return (
    <div ref={ref} className="tree-menu" role="menu" aria-label={menu.path} style={{ left, top }} onKeyDown={key}>
      <div className="tree-menu-head">{basename(menu.path)}</div>
      {!menu.isFolder && <button type="button" role="menuitem" onClick={run(onOpen)}>Open</button>}
      <button type="button" role="menuitem" onClick={run(onRename)}>Rename…</button>
      <button type="button" role="menuitem" className="danger" onClick={run(onDelete)}>Delete…</button>
    </div>
  );
}

function iconFor(path: string) {
  if (isHtml(path)) return 'page';
  if (isCss(path)) return 'style';
  if (isJs(path)) return 'script';
  if (isImage(path)) return 'picture';
  if (isAudio(path)) return 'audio';
  if (isVideo(path)) return 'video';
  return 'file';
}

function kindLabel(path: string) {
  if (isHtml(path)) return 'web page';
  if (isCss(path)) return 'stylesheet';
  if (isJs(path)) return 'script';
  if (isImage(path)) return 'picture';
  if (isAudio(path)) return 'sound';
  if (isVideo(path)) return 'video';
  return 'file';
}

export function FileTree({ currentPage, activeFile, onOpen, onNewPage, onNewFolder, onAddPicture, onDelete, onDropFiles, onRename, onDeleteFolder }: Props) {
  const { over, dropProps } = useZipDrop(onDropFiles);
  const [view, setViewState] = useState<TreeView>(loadView);
  const [closed, setClosed] = useState<Set<string>>(loadClosed);
  const [menu, setMenu] = useState<MenuState | null>(null);
  const setView = (v: TreeView) => { setViewState(v); store(VIEW_KEY, v); };
  const toggle = (dir: string) => { const n = new Set(closed); if (n.has(dir)) n.delete(dir); else n.add(dir); setClosed(n); store(CLOSED_KEY, JSON.stringify([...n])); };
  const paths = site.paths();
  const pages = paths.filter(isHtml);
  const others = paths.filter(p => !isHtml(p));
  const folders = site.allFolders();
  const groups = new Map<string, string[]>();
  for (const f of folders) groups.set(f, []);
  for (const p of others) { const d = dirname(p); if (!groups.has(d)) groups.set(d, []); groups.get(d)!.push(p); }
  const order = [...groups.keys()].sort((a, b) => (a === '' ? -1 : b === '' ? 1 : a.localeCompare(b)));

  const row = (p: string, label = basename(p)) => (
    <li key={p} className={'file-row' + (p === currentPage || p === activeFile ? ' active' : '')}>
      <button type="button" className="file-open" onClick={() => onOpen(p)} onContextMenu={e => openMenu(e, p, false)} onKeyDown={menuKeys(p, false)}
        title={`Open ${p} (${kindLabel(p)}). Right-click to rename or delete.`}>
        <Icon name={iconFor(p)} size={18} /> <span>{label}</span>
      </button>
      {onRename && <button type="button" className="file-del file-ren" onClick={() => onRename(p, false)} title={`Rename ${p} (links to it are updated on every page)`} aria-label={`Rename ${p}`}><Icon name="rename" size={15} /></button>}
      <button type="button" className="file-del" onClick={() => onDelete(p)} title={`Delete ${p}`} aria-label={`Delete ${p}`}><Icon name="trash" size={15} /></button>
    </li>
  );

  // ---------- Folders view: the site's real folders as a tree ----------
  const openMenu = (e: RMouseEvent | KeyboardEvent, path: string, isFolder: boolean) => {
    e.preventDefault();
    const el = e.currentTarget as HTMLElement;
    const r = el.getBoundingClientRect();
    const pt = 'clientX' in e && e.clientX ? { x: e.clientX, y: e.clientY } : { x: r.left + 24, y: r.bottom };
    setMenu({ ...pt, path, isFolder, from: el });
  };
  const menuKeys = (path: string, isFolder: boolean) => (e: KeyboardEvent) => { if (e.key === 'ContextMenu' || (e.key === 'F10' && e.shiftKey)) openMenu(e, path, isFolder); };
  const kids = (dir: string) => {
    const subs = folders.filter(f => dirname(f) === dir);
    const files = paths.filter(p => dirname(p) === dir);
    return { subs, pages: files.filter(isHtml), others: files.filter(p => !isHtml(p)) };
  };
  const fileRow = (p: string) => (
    <li key={p} className={'file-row' + (p === currentPage || p === activeFile ? ' active' : '')}>
      <button type="button" className="file-open" onClick={() => onOpen(p)} onContextMenu={e => openMenu(e, p, false)} onKeyDown={menuKeys(p, false)}
        title={`Open ${p} (${kindLabel(p)}). Right-click to rename or delete.`}>
        <Icon name={iconFor(p)} size={18} /> <span>{basename(p)}</span>
      </button>
      {onRename && <button type="button" className="file-del file-ren" onClick={() => onRename(p, false)} title={`Rename ${p} (links to it are updated on every page)`} aria-label={`Rename ${p}`}><Icon name="rename" size={15} /></button>}
      <button type="button" className="file-del" onClick={() => onDelete(p)} title={`Delete ${p}`} aria-label={`Delete ${p}`}><Icon name="trash" size={15} /></button>
    </li>
  );
  const folderRow = (dir: string): ReactElement => {
    const open = !closed.has(dir);
    const k = kids(dir);
    return (
      <li key={dir} className="folder-item">
        <div className="file-row folder-row">
          <button type="button" className="file-open folder-toggle" aria-expanded={open} onClick={() => toggle(dir)} onContextMenu={e => openMenu(e, dir, true)} onKeyDown={menuKeys(dir, true)}
            title={`${open ? 'Close' : 'Open'} the folder ${dir}. Right-click to rename or delete.`}>
            <span className="twisty" aria-hidden="true">{open ? '▾' : '▸'}</span><Icon name="folder" size={18} /> <span>{basename(dir)}</span>
          </button>
        </div>
        {open && (
          <ul className="sub">
            {k.subs.map(folderRow)}
            {[...k.pages, ...k.others].map(fileRow)}
            {!k.subs.length && !k.pages.length && !k.others.length && <li className="empty">Empty folder</li>}
          </ul>
        )}
      </li>
    );
  };
  const top = kids('');
  const foldersView = (
    <div className="tree folders-view">
      <ul>
        {top.pages.map(fileRow)}
        {top.subs.map(folderRow)}
        {top.others.map(fileRow)}
        {!paths.length && <li className="empty">No files yet. Click “New page”.</li>}
      </ul>
    </div>
  );

  return (
    <aside className={'left-panel' + (over ? ' drop-over' : '')} aria-label="My site" data-tour="files" {...dropProps}>
      <DropHint show={over} />
      <div className="panel-head">
        <div className="panel-title-row">
          <h2 title={site.mode === 'folder' ? 'This site is a folder on your computer' : 'This site is kept in this browser'}>My site</h2>
          <div className="seg tree-switch" role="group" aria-label="Show my files as">
            <button type="button" aria-pressed={view === 'list'} onClick={() => setView('list')} title="Pages first, then files grouped by folder">List</button>
            <button type="button" aria-pressed={view === 'folders'} onClick={() => setView('folders')} title="Your site's folders as a tree you can open and close. Right-click to rename or delete.">Folders</button>
          </div>
        </div>
        <small className="site-name">{site.name}{site.mode === 'browser' ? ' (in this browser)' : ''}</small>
      </div>
      <div className="left-actions">
        <button type="button" onClick={onNewPage} title="Make a new web page for this site"><Icon name="plus" size={16} /> New page</button>
        <button type="button" onClick={onNewFolder} title="Make a new folder inside your site"><Icon name="folder" size={16} /> New folder</button>
        <button type="button" onClick={onAddPicture} title="Copy a picture from your computer into your images folder"><Icon name="picture" size={16} /> Add picture</button>
      </div>
      {view === 'folders' ? foldersView : <div className="tree">
        <h3>Pages</h3>
        <ul>{pages.length ? pages.map(p => row(p, p)) : <li className="empty">No pages yet. Click “New page”.</li>}</ul>
        {order.map(folder => (
          <div key={folder || '(top)'}>
            <h3><Icon name="folder" size={16} /> {folder === '' ? 'Other files' : folder === 'images' ? 'Images folder' : folder === 'audio' ? 'Sounds (audio)' : folder === 'video' ? 'Videos' : folder}</h3>
            <ul>{groups.get(folder)!.length ? groups.get(folder)!.map(p => row(p)) : <li className="empty">Empty folder</li>}</ul>
          </div>
        ))}
      </div>}
      {menu && <TreeMenu menu={menu} onClose={() => setMenu(null)} onOpen={() => onOpen(menu.path)}
        onRename={() => onRename?.(menu.path, menu.isFolder)} onDelete={() => (menu.isFolder ? onDeleteFolder?.(menu.path) : onDelete(menu.path))} />}
    </aside>
  );
}

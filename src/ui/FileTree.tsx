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

export function FileTree({ currentPage, activeFile, onOpen, onNewPage, onNewFolder, onAddPicture, onDelete, onDropFiles }: Props) {
  const { over, dropProps } = useZipDrop(onDropFiles);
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
      <button type="button" className="file-open" onClick={() => onOpen(p)} title={`Open ${p} (${kindLabel(p)})`}>
        <Icon name={iconFor(p)} size={18} /> <span>{label}</span>
      </button>
      <button type="button" className="file-del" onClick={() => onDelete(p)} title={`Delete ${p}`} aria-label={`Delete ${p}`}><Icon name="trash" size={15} /></button>
    </li>
  );

  return (
    <aside className={'left-panel' + (over ? ' drop-over' : '')} aria-label="My site" data-tour="files" {...dropProps}>
      <DropHint show={over} />
      <div className="panel-head">
        <h2 title={site.mode === 'folder' ? 'This site is a folder on your computer' : 'This site is kept in this browser'}>My site</h2>
        <small className="site-name">{site.name}{site.mode === 'browser' ? ' (in this browser)' : ''}</small>
      </div>
      <div className="left-actions">
        <button type="button" onClick={onNewPage} title="Make a new web page for this site"><Icon name="plus" size={16} /> New page</button>
        <button type="button" onClick={onNewFolder} title="Make a new folder inside your site"><Icon name="folder" size={16} /> New folder</button>
        <button type="button" onClick={onAddPicture} title="Copy a picture from your computer into your images folder"><Icon name="picture" size={16} /> Add picture</button>
      </div>
      <div className="tree">
        <h3>Pages</h3>
        <ul>{pages.length ? pages.map(p => row(p, p)) : <li className="empty">No pages yet. Click “New page”.</li>}</ul>
        {order.map(folder => (
          <div key={folder || '(top)'}>
            <h3><Icon name="folder" size={16} /> {folder === '' ? 'Other files' : folder === 'images' ? 'Images folder' : folder === 'audio' ? 'Sounds (audio)' : folder === 'video' ? 'Videos' : folder}</h3>
            <ul>{groups.get(folder)!.length ? groups.get(folder)!.map(p => row(p)) : <li className="empty">Empty folder</li>}</ul>
          </div>
        ))}
      </div>
    </aside>
  );
}

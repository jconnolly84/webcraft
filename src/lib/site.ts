// The open website ("site"): every file held in memory, mirrored into IndexedDB so the
// service worker can serve it under ./site/ (for the Design canvas and Preview), and saved
// either to a real folder (File System Access API, Chromium) or kept in this browser.

import JSZip from 'jszip';
import { filesGetAll, filesReplaceAll, filesPut, filesDelete, metaGet, metaSet, metaDelete, type StoredFile } from './idb';
import { isText, isSkippedDir, isHiddenName, normalize, dirname, isHtml } from './paths';
import { templateFiles } from './templates';

export type SiteMode = 'folder' | 'browser';

interface FileEntry {
  data: string | Blob;
  /** lastModified of the file on disk when we last read or wrote it (folder mode). */
  diskModified?: number;
  /** The file could not be read back after saving, so don't warn about it next time. */
  noCheck?: boolean;
  dirty: boolean;
}

/** Plain-English reason for a browser file error (File System Access API). */
export function fileProblem(e: any): string {
  switch (e?.name) {
    case 'NotReadableError':
    case 'NoModificationAllowedError':
    case 'InvalidStateError':
      return 'the file is busy. Another program may have it open, or OneDrive (or the school network) may be copying it.';
    case 'NotFoundError':
      return 'the file or folder was not there. It may have been moved, renamed or deleted.';
    case 'NotAllowedError':
    case 'SecurityError':
      return 'WebCraft was not allowed to use your folder.';
    case 'QuotaExceededError':
      return 'the drive is full.';
    default:
      return String(e?.message || e || 'unknown problem');
  }
}

const pause = (ms: number) => new Promise(r => setTimeout(r, ms));

/* eslint-disable @typescript-eslint/no-explicit-any */
type DirHandle = any;

export const canUseFolders = typeof (window as any).showDirectoryPicker === 'function';

const MAX_FILES = 3000;
const MAX_FILE_BYTES = 300 * 1024 * 1024; // big videos are allowed; Check my site warns over 50 MB

export type ConfirmFn = (message: string) => Promise<boolean>;

class Site {
  files = new Map<string, FileEntry>();
  folders = new Set<string>();
  mode: SiteMode | null = null;
  name = '';
  handle: DirHandle | null = null;
  version = 0;
  lastSaved: number | null = null;
  confirm: ConfirmFn = async (m) => window.confirm(m);

  private listeners = new Set<() => void>();
  private pending = new Set<string>();
  private pendingDeletes = new Set<string>();
  private flushTimer: number | undefined;

  subscribe(fn: () => void) { this.listeners.add(fn); return () => { this.listeners.delete(fn); }; }
  private emit() { this.version++; this.listeners.forEach(fn => fn()); }

  get isOpen() { return this.mode !== null; }
  get dirtyCount() { let n = 0; this.files.forEach(f => { if (f.dirty) n++; }); return n; }

  paths(): string[] { return [...this.files.keys()].sort(); }
  pages(): string[] { return this.paths().filter(isHtml); }
  has(path: string) { return this.files.has(path); }
  read(path: string): string | Blob | undefined { return this.files.get(path)?.data; }
  readText(path: string): string | undefined { const d = this.read(path); return typeof d === 'string' ? d : undefined; }

  allFolders(): string[] {
    const set = new Set(this.folders);
    for (const p of this.files.keys()) { let d = dirname(p); while (d) { set.add(d); d = dirname(d); } }
    return [...set].sort();
  }

  // ---------- loading ----------

  private async reset(mode: SiteMode, name: string, handle: DirHandle | null, entries: Map<string, FileEntry>) {
    this.files = entries;
    this.folders = new Set();
    this.mode = mode;
    this.name = name;
    this.handle = handle;
    this.lastSaved = null;
    this.pending.clear();
    this.pendingDeletes.clear();
    await filesReplaceAll([...entries].map(([path, e]) => ({ path, data: e.data, modified: Date.now() })));
    await metaSet('mode', mode);
    await metaSet('siteName', name);
    if (handle) await metaSet('folderHandle', handle); else await metaDelete('folderHandle');
    this.emit();
  }

  /** Ask the student to pick a folder (Chromium only). Returns false if they cancelled. */
  async openFolder(): Promise<boolean> {
    let handle: DirHandle;
    try {
      handle = await (window as any).showDirectoryPicker({ id: 'webcraft-site', mode: 'readwrite' });
    } catch (e: any) {
      if (e?.name === 'AbortError') return false;
      throw e;
    }
    await this.loadFromHandle(handle);
    return true;
  }

  /** The folder used last time, if this browser remembers one. */
  async rememberedFolder(): Promise<{ name: string; handle: DirHandle } | null> {
    if (!canUseFolders) return null;
    const handle = await metaGet<DirHandle>('folderHandle');
    return handle ? { name: handle.name, handle } : null;
  }

  /** One-click reconnect to the remembered folder. Needs a click (browser rule). */
  async reconnect(): Promise<{ recovered: string[] }> {
    const remembered = await this.rememberedFolder();
    if (!remembered) throw new Error('No folder remembered');
    const { handle } = remembered;
    let perm = await handle.queryPermission({ mode: 'readwrite' });
    if (perm !== 'granted') perm = await handle.requestPermission({ mode: 'readwrite' });
    if (perm !== 'granted') throw new Error('WebCraft needs permission to open that folder. Click Reconnect again and choose "Allow".');
    // Anything still in the browser copy that differs from the folder = unsaved changes from last time.
    const lastMode = await metaGet<string>('mode');
    const backup = lastMode === 'folder' ? await filesGetAll() : [];
    await this.loadFromHandle(handle);
    const recovered: string[] = [];
    for (const f of backup) {
      if (typeof f.data !== 'string') continue;
      const now = this.files.get(f.path);
      if (!now || (typeof now.data === 'string' && now.data !== f.data)) recovered.push(f.path);
    }
    if (recovered.length) {
      const ok = await this.confirm(`You had unsaved changes in ${recovered.length} file(s) last time (${recovered.slice(0, 5).join(', ')}${recovered.length > 5 ? '…' : ''}).\n\nBring those changes back? (You can still choose not to save them.)`);
      if (ok) {
        for (const f of backup) if (recovered.includes(f.path)) this.write(f.path, f.data as string);
      } else {
        recovered.length = 0;
      }
    }
    return { recovered };
  }

  async forgetFolder() { await metaDelete('folderHandle'); }

  /** Files that could not be read when the folder was last opened. */
  unreadable: string[] = [];

  private async loadFromHandle(handle: DirHandle) {
    this.unreadable = [];
    const entries = new Map<string, FileEntry>();
    const folders: string[] = [];
    let count = 0;
    const walk = async (dir: DirHandle, prefix: string) => {
      for await (const [name, child] of dir.entries()) {
        if (count >= MAX_FILES) return;
        const path = prefix + name;
        if (child.kind === 'directory') {
          if (isSkippedDir(name)) continue;
          folders.push(path);
          await walk(child, path + '/');
        } else {
          if (isHiddenName(name)) continue;
          let file: File;
          try { file = await child.getFile(); } catch { this.unreadable.push(path); continue; }
          if (file.size > MAX_FILE_BYTES) continue;
          const data = isText(path) ? await file.text() : file;
          entries.set(path, { data, diskModified: file.lastModified, dirty: false });
          count++;
        }
      }
    };
    await walk(handle, '');
    await this.reset('folder', handle.name, handle, entries);
    folders.forEach(f => this.folders.add(f));
    this.lastSaved = Date.now();
    this.emit();
  }

  /** Reload the site kept in this browser (IndexedDB), if there is one. */
  async loadBrowser(): Promise<boolean> {
    const mode = await metaGet<string>('mode');
    if (mode !== 'browser') return false;
    const stored = await filesGetAll();
    if (!stored.length) return false;
    const entries = new Map<string, FileEntry>();
    for (const f of stored) entries.set(f.path, { data: f.data, dirty: false });
    this.files = entries;
    this.mode = 'browser';
    this.name = (await metaGet<string>('siteName')) || 'My website';
    this.handle = null;
    this.lastSaved = Date.now();
    this.emit();
    return true;
  }

  async browserSiteName(): Promise<string | null> {
    const mode = await metaGet<string>('mode');
    if (mode !== 'browser') return null;
    const stored = await filesGetAll();
    return stored.length ? ((await metaGet<string>('siteName')) || 'My website') : null;
  }

  async startTemplate(id: string, name = 'My website') {
    const files = templateFiles(id);
    const entries = new Map<string, FileEntry>();
    for (const [p, data] of Object.entries(files)) entries.set(p, { data, dirty: false });
    await this.reset('browser', name, null, entries);
    this.lastSaved = Date.now();
  }

  async importZip(file: Blob, name: string) {
    const zip = await JSZip.loadAsync(file);
    const raw: [string, JSZip.JSZipObject][] = [];
    zip.forEach((p, obj) => { if (!obj.dir) raw.push([p, obj]); });
    const visible = raw.filter(([p]) => !p.split('/').some(seg => isHiddenName(seg)));
    // If everything sits inside one top folder ("mysite/index.html"), drop that folder.
    const tops = new Set(visible.map(([p]) => p.split('/')[0]));
    const strip = tops.size === 1 && visible.every(([p]) => p.includes('/')) ? [...tops][0] + '/' : '';
    const entries = new Map<string, FileEntry>();
    for (const [p, obj] of visible.slice(0, MAX_FILES)) {
      const path = normalize(p.slice(strip.length));
      if (!path) continue;
      const data = isText(path) ? await obj.async('string') : await obj.async('blob');
      entries.set(path, { data, dirty: false });
    }
    if (!entries.size) throw new Error('That .zip file has no website files in it.');
    await this.reset('browser', name.replace(/\.zip$/i, '') || 'My website', null, entries);
    this.lastSaved = Date.now();
  }

  async exportZip(): Promise<Blob> {
    await this.flush();
    const zip = new JSZip();
    // Pictures, sounds and videos are already compressed: store them as they are (much faster).
    for (const [p, e] of this.files) zip.file(p, e.data, isText(p) ? {} : { compression: 'STORE' });
    for (const f of this.folders) if (![...this.files.keys()].some(p => p.startsWith(f + '/'))) zip.folder(f);
    return zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
  }

  // ---------- editing ----------

  write(path: string, data: string | Blob) {
    const old = this.files.get(path);
    if (old && old.data === data) return;
    this.files.set(path, { data, diskModified: old?.diskModified, noCheck: old?.noCheck, dirty: true });
    this.queue(path);
    this.emit();
  }

  createFolder(path: string) {
    const p = normalize(path);
    if (!p) return;
    this.folders.add(p);
    this.emit();
  }

  /** Forget an (empty) folder, or rename it and the folders inside it (files are moved separately). */
  renameFolder(from: string, to: string | null) {
    const f = normalize(from);
    if (!f) return;
    for (const d of [...this.folders]) {
      if (d !== f && !d.startsWith(f + '/')) continue;
      this.folders.delete(d);
      if (to !== null) this.folders.add((normalize(to) || '') + d.slice(f.length));
    }
    this.emit();
  }

  /** Delete a file. In folder mode the file is removed from the real folder straight away. */
  async deleteFile(path: string) {
    if (this.mode === 'folder' && this.handle && this.files.get(path)?.diskModified !== undefined) {
      const parts = path.split('/');
      let dir = this.handle;
      for (const part of parts.slice(0, -1)) dir = await dir.getDirectoryHandle(part);
      await dir.removeEntry(parts[parts.length - 1]);
    }
    this.files.delete(path);
    this.pending.delete(path);
    this.pendingDeletes.add(path);
    this.scheduleFlush();
    this.emit();
  }

  /** Remove a file WebCraft added that has never been saved into the real folder (used by Undo).
   *  Returns false (and keeps the file) if it is already on disk. */
  removeUnsaved(path: string): boolean {
    const e = this.files.get(path);
    if (!e) return true;
    if (this.mode === 'folder' && e.diskModified !== undefined) return false;
    this.files.delete(path);
    this.pending.delete(path);
    this.pendingDeletes.add(path);
    this.scheduleFlush();
    this.emit();
    return true;
  }

  private queue(path: string) {
    this.pending.add(path);
    this.pendingDeletes.delete(path);
    this.scheduleFlush();
  }

  private scheduleFlush() {
    window.clearTimeout(this.flushTimer);
    this.flushTimer = window.setTimeout(() => { void this.flush(); }, 150);
  }

  /** Write queued changes to the browser copy (the service worker serves from it). */
  async flush() {
    window.clearTimeout(this.flushTimer);
    const puts: StoredFile[] = [];
    for (const p of this.pending) { const e = this.files.get(p); if (e) puts.push({ path: p, data: e.data, modified: Date.now() }); }
    const dels = [...this.pendingDeletes];
    this.pending.clear();
    this.pendingDeletes.clear();
    await filesPut(puts);
    await filesDelete(dels);
    // In browser mode the browser copy IS the saved site.
    if (this.mode === 'browser' && (puts.length || dels.length)) {
      this.files.forEach(e => { e.dirty = false; });
      this.lastSaved = Date.now();
      this.emit();
    }
  }

  /** Save: write changed files to the folder (folder mode) or the browser copy (browser mode). */
  async save(): Promise<{ saved: number; skipped: string[]; failed: { path: string; why: string }[] }> {
    if (this.mode === 'browser') {
      const n = this.dirtyCount;
      this.files.forEach((_, p) => this.pending.add(p));
      await this.flush();
      this.files.forEach(e => { e.dirty = false; });
      this.lastSaved = Date.now();
      this.emit();
      return { saved: n, skipped: [], failed: [] };
    }
    if (this.mode !== 'folder' || !this.handle) return { saved: 0, skipped: [], failed: [] };
    const perm = await this.handle.queryPermission({ mode: 'readwrite' });
    if (perm !== 'granted' && (await this.handle.requestPermission({ mode: 'readwrite' })) !== 'granted') {
      throw new Error('WebCraft is not allowed to save into your folder. Click Save again and choose "Allow".');
    }
    const dirty = [...this.files].filter(([, e]) => e.dirty);
    // Never silently overwrite: check whether another program changed the file since we opened it.
    const changedOnDisk: string[] = [];
    // A file we can't read (busy in another program, OneDrive syncing…) can't be checked: just save it.
    for (const [path, e] of dirty) {
      if (e.noCheck) continue;
      try {
        const fh = await this.fileHandle(path, false);
        if (!fh) continue;
        const f: File = await fh.getFile();
        if (e.diskModified === undefined || f.lastModified !== e.diskModified) changedOnDisk.push(path);
      } catch { /* can't check this one */ }
    }
    const skipped: string[] = [];
    if (changedOnDisk.length) {
      const ok = await this.confirm(`These files were changed outside WebCraft since you opened them:\n\n${changedOnDisk.join('\n')}\n\nReplace them with your WebCraft version? (Cancel keeps the other version on disk for those files.)`);
      if (!ok) skipped.push(...changedOnDisk);
    }
    // Each file on its own, so one busy file doesn't stop the rest. A busy file gets a second try.
    let saved = 0;
    const failed: { path: string; why: string }[] = [];
    for (const [path, e] of dirty) {
      if (skipped.includes(path)) continue;
      let err: any = null;
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const fh = await this.fileHandle(path, true);
          if (!fh) throw Object.assign(new Error('folder missing'), { name: 'NotFoundError' });
          const w = await fh.createWritable();
          try { await w.write(e.data); await w.close(); } catch (we) { try { await w.abort(); } catch { /* ignore */ } throw we; }
          try { e.diskModified = (await fh.getFile()).lastModified; e.noCheck = false; } catch { e.diskModified = undefined; e.noCheck = true; }
          err = null;
          break;
        } catch (x) { err = x; if (attempt === 0) await pause(800); }
      }
      if (err) { failed.push({ path, why: fileProblem(err) }); continue; }
      e.dirty = false;
      saved++;
    }
    for (const folder of this.folders) { try { await this.dirHandle(folder, true); } catch { /* ignore */ } }
    if (!failed.length) this.lastSaved = Date.now();
    this.emit();
    return { saved, skipped, failed };
  }

  private async dirHandle(path: string, create: boolean): Promise<DirHandle | null> {
    let dir = this.handle;
    for (const part of path.split('/').filter(Boolean)) {
      try { dir = await dir.getDirectoryHandle(part, { create }); } catch { return null; }
    }
    return dir;
  }

  private async fileHandle(path: string, create: boolean): Promise<DirHandle | null> {
    const dir = await this.dirHandle(dirname(path), create);
    if (!dir) return null;
    try { return await dir.getFileHandle(path.split('/').pop(), { create }); } catch { return null; }
  }
}

export const site = new Site();
if (import.meta.env.DEV) (window as any).wcSite = site;

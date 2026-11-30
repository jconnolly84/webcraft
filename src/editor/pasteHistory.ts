// Undo / Redo for Paste and Duplicate.
//
// A paste changes more than the Design canvas: it can add style rules to the page's stylesheet
// and copy files (pictures, sounds) into the site. Undo must take all of it away together, and
// it must still work after the student has opened another page (WebCraft reloads the canvas for
// each page, which empties GrapesJS's own undo list).
//
//  - While the page stays open, a paste is ONE step in GrapesJS's undo list: the part, its style
//    rules and a "marker" change that WebCraft uses to remove / put back the copied files.
//  - Every paste is also remembered here as before/after text of the files it changed. Once the
//    page has been reloaded, Undo (with nothing left in GrapesJS's list) takes the paste out of
//    those files directly, even if the student is now on a different page; Redo puts it back.

import type { Editor } from 'grapesjs';
import { site } from '../lib/site';
import type { StyleMap } from '../lib/cssPatch';
import { ctl } from './controller';

type Data = string | Blob;
interface FileChange { path: string; before: Data | undefined; after: Data }
interface RuleRec { selector: string; opts: Record<string, string>; before: StyleMap | null; after: StyleMap }

export interface PasteRecord {
  id: number;
  verb: 'Paste' | 'Duplicate';
  label: string;
  page: string;
  load: number;
  changes: FileChange[];
  rules: RuleRec[];
}

let nextId = 1;
/** Pastes that are in place (oldest first). */
const done: PasteRecord[] = [];
/** Pastes taken out by a file-level Undo, ready for Redo (most recent last). */
const redoList: PasteRecord[] = [];
let redoStamp = { load: -1, stack: 0 };
const byId = new Map<number, PasteRecord>();

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let marker: any = null;
let settingMarker = false;

const umStackLength = () => (ctl.editor?.UndoManager.getStack() as unknown[] | undefined)?.length ?? 0;
const say = (m: string) => ctl.onNotice?.(m);

// ---------- text patches that still work after other edits ----------

/** Replace the part of `cur` that changed from `from` to `to` (found by its surrounding text). */
export function patchText(cur: string, from: string, to: string): string | null {
  if (cur === from) return to;
  const max = Math.min(from.length, to.length);
  let p = 0;
  while (p < max && from[p] === to[p]) p++;
  let s = 0;
  while (s < max - p && from[from.length - 1 - s] === to[to.length - 1 - s]) s++;
  const oldMid = from.slice(p, from.length - s);
  const newMid = to.slice(p, to.length - s);
  for (const k of [240, 100, 40]) {
    const a = from.slice(Math.max(0, p - k), p);
    const b = from.slice(from.length - s, from.length - s + k);
    const needle = a + oldMid + b;
    if (needle.trim().length < 12) continue;
    const i = cur.indexOf(needle);
    if (i >= 0 && cur.indexOf(needle, i + 1) < 0) return cur.slice(0, i) + a + newMid + b + cur.slice(i + needle.length);
  }
  return null;
}

// ---------- recording a paste ----------

export interface PasteRecorder { finish(rules: RuleRec[], label: string): void }

/** Call just before a paste changes anything. `extra` = other files the paste may write. */
export function beginPaste(verb: 'Paste' | 'Duplicate', extra: string[]): PasteRecorder | null {
  const page = ctl.pagePath;
  if (!page) return null;
  const watch = [...new Set([page, ctl.cssPath || 'css/style.css', 'css/style.css', ...extra])];
  const before = new Map<string, Data | undefined>(watch.map(p => [p, site.read(p)]));
  const pageBefore = ctl.pageTextNow();
  if (pageBefore !== undefined) before.set(page, pageBefore);
  return {
    finish(rules, label) {
      ctl.designToCode();
      const changes: FileChange[] = [];
      for (const [path, b] of before) {
        const a = site.read(path);
        if (a === undefined || a === b) continue;
        changes.push({ path, before: b, after: a });
      }
      if (!changes.length && !rules.length) return;
      const rec: PasteRecord = { id: nextId++, verb, label, page, load: ctl.loadCount, changes, rules };
      byId.set(rec.id, rec);
      done.push(rec);
      redoList.length = 0;
      // One step in GrapesJS's undo list together with the part and its rules (same call stack).
      if (marker) {
        settingMarker = true;
        try { marker.set('applied', [...(marker.get('applied') as number[]), rec.id]); } finally { settingMarker = false; }
      }
    },
  };
}

// ---------- Undo/Redo while the page is still open (driven by GrapesJS's undo list) ----------

/** Files the paste copied into the site (not the page or a stylesheet, which follow the canvas). */
const copiedFiles = (rec: PasteRecord) => rec.changes.filter(c => c.before === undefined && c.path !== rec.page && !/\.css$/i.test(c.path));

function undoLive(rec: PasteRecord) {
  const editor = ctl.editor!;
  for (const r of [...rec.rules].reverse()) {
    const rule = editor.Css.getRule(r.selector, r.opts);
    if (r.before === null) { if (rule) editor.Css.remove(rule); } else editor.Css.setRule(r.selector, r.before, r.opts);
  }
  const kept: string[] = [];
  for (const c of copiedFiles(rec)) if (site.read(c.path) === c.after && !site.removeUnsaved(c.path)) kept.push(c.path);
  const i = done.indexOf(rec);
  if (i >= 0) done.splice(i, 1);
  say(`Undo: took away the ${rec.verb === 'Paste' ? 'pasted' : 'duplicated'} ${rec.label}${extrasText(rec, kept)}.`);
}

function redoLive(rec: PasteRecord) {
  const editor = ctl.editor!;
  for (const r of rec.rules) if (!editor.Css.getRule(r.selector, r.opts) || r.before !== null) editor.Css.setRule(r.selector, r.after, r.opts);
  for (const c of copiedFiles(rec)) if (!site.has(c.path)) site.write(c.path, c.after);
  void site.flush();
  if (!done.includes(rec)) done.push(rec);
  say(`Redo: put back ${rec.label}.`);
}

function extrasText(rec: PasteRecord, kept: string[]): string {
  const bits: string[] = [];
  if (rec.rules.length) bits.push(`${rec.rules.length} style rule${rec.rules.length === 1 ? '' : 's'}`);
  const files = copiedFiles(rec).map(c => c.path).filter(p => !kept.includes(p));
  if (files.length) bits.push(files.join(', '));
  let t = bits.length ? ` and ${bits.join(' and ')} it added` : '';
  if (kept.length) t += ` (kept ${kept.join(', ')}: already saved in your folder)`;
  return t;
}

// ---------- Undo/Redo after the page was reloaded or switched (file level) ----------

function applyFiles(rec: PasteRecord, dir: 'undo' | 'redo'): { ok: boolean; kept: string[] } {
  ctl.designToCode();
  const writes: [string, Data][] = [];
  const removes: string[] = [];
  for (const c of dir === 'undo' ? [...rec.changes].reverse() : rec.changes) {
    const cur = site.read(c.path);
    const from = dir === 'undo' ? c.after : c.before;
    const to = dir === 'undo' ? c.before : c.after;
    if (to === undefined) { if (cur !== undefined) removes.push(c.path); continue; }
    if (from === undefined) { if (cur === undefined) writes.push([c.path, to]); continue; }
    if (typeof cur === 'string' && typeof from === 'string' && typeof to === 'string') {
      const next = patchText(cur, from, to);
      if (next === null) { if (c.path === rec.page) return { ok: false, kept: [] }; continue; }
      writes.push([c.path, next]);
    } else if (cur === from) writes.push([c.path, to]);
  }
  const kept: string[] = [];
  for (const p of removes) {
    const c = rec.changes.find(x => x.path === p)!;
    // Only take away a copied file nobody has changed since.
    if (site.read(p) !== c.after || !site.removeUnsaved(p)) kept.push(p);
  }
  for (const [p, d] of writes) site.write(p, d);
  void site.flush(); // the canvas reads files through the browser copy
  return { ok: true, kept };
}

function showPage(page: string) {
  if (!site.has(page)) return;
  if (ctl.onOpenPage) ctl.onOpenPage(page); else ctl.loadPage(page);
}

function fileUndo(): boolean {
  const rec = done[done.length - 1];
  if (!rec) return false;
  done.pop();
  const { ok, kept } = applyFiles(rec, 'undo');
  if (!ok) {
    say(`Can't undo the ${rec.verb.toLowerCase()} on ${rec.page}: that page has changed too much since. Delete the part instead (click it, then Delete).`);
    return true;
  }
  showPage(rec.page);
  redoList.push(rec);
  redoStamp = { load: ctl.loadCount, stack: umStackLength() };
  say(`Undo: took away the ${rec.verb === 'Paste' ? 'pasted' : 'duplicated'} ${rec.label} on ${rec.page}${extrasText(rec, kept)}.`);
  return true;
}

function fileRedo(): boolean {
  // Something new was done on this page since the Undo: the old Redo no longer applies.
  if (redoList.length && redoStamp.load === ctl.loadCount && umStackLength() !== redoStamp.stack) redoList.length = 0;
  const rec = redoList.pop();
  if (!rec) return false;
  const { ok } = applyFiles(rec, 'redo');
  if (!ok) { say(`Can't redo the ${rec.verb.toLowerCase()} on ${rec.page}: that page has changed since.`); return true; }
  showPage(rec.page);
  rec.load = ctl.loadCount;
  done.push(rec);
  redoStamp = { load: ctl.loadCount, stack: umStackLength() };
  say(`Redo: put back ${rec.label} on ${rec.page}.`);
  return true;
}

// ---------- set-up ----------

export function installPasteHistory(editor: Editor) {
  ctl.fileUndo = fileUndo;
  ctl.fileRedo = fileRedo;
  // Ctrl+Z / Ctrl+Shift+Z go through WebCraft's Undo/Redo too, so they reach earlier pastes.
  editor.Commands.add('core:undo', { run: () => ctl.undo() });
  editor.Commands.add('core:redo', { run: () => ctl.redo() });
  editor.Keymaps.add('core:redo', '⌘+shift+z, ctrl+shift+z, ctrl+y', 'core:redo', { prevent: true }); // the Redo button says Ctrl+Y
  // A tiny model in GrapesJS's undo list: its "applied" list changes when a paste is undone/redone there.
  // It uses the same Model class as GrapesJS itself (found from the editor's own model).
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let C: any = (editor.getModel() as any).constructor;
    while (Object.getPrototypeOf(C)?.prototype?.set) C = Object.getPrototypeOf(C);
    marker = new C({ _undo: true, applied: [] });
    editor.UndoManager.add(marker);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    marker.on('change:applied', (m: any) => {
      if (settingMarker) return;
      const prev = new Set<number>(m.previous('applied') || []);
      const now = new Set<number>(m.get('applied') || []);
      for (const id of prev) if (!now.has(id)) { const r = byId.get(id); if (r) undoLive(r); }
      for (const id of now) if (!prev.has(id)) { const r = byId.get(id); if (r) redoLive(r); }
    });
  } catch (e) {
    console.warn('Paste undo marker unavailable', e);
    marker = null;
  }
}

// Rename a file or a folder in My site (Folders view) and keep links working: every href/src in
// the pages and every url()/@import in the stylesheets that pointed at the old name is changed.
// Only renames inside the same folder, so links inside the moved files stay right.

import { site } from './site';
import { dirname, basename, isHtml, isCss, relativePath, resolveRef } from './paths';

export function joinPath(dir: string, name: string) { return dir ? `${dir}/${name}` : name; }

/** What a rename would change: old path -> new path for every file. */
export function renameMap(oldPath: string, newPath: string, isFolder: boolean): Map<string, string> {
  const map = new Map<string, string>();
  if (!isFolder) { if (site.has(oldPath)) map.set(oldPath, newPath); return map; }
  for (const p of site.paths()) if (p.startsWith(oldPath + '/')) map.set(p, newPath + p.slice(oldPath.length));
  return map;
}

/** A reference written like the old one (keeps #part / ?query, "/" at the start, %20 style). */
function rewrite(fromNew: string, ref: string, target: string): string {
  const m = /^([^?#]*)([?#].*)?$/.exec(ref)!;
  const tail = m[2] || '';
  const encoded = /%[0-9a-f]{2}/i.test(m[1]);
  let path = m[1].startsWith('/') ? '/' + target : relativePath(fromNew, target);
  if (encoded) path = path.split('/').map(s => (s === '..' || s === '.' ? s : encodeURIComponent(s))).join('/');
  return path + tail;
}

function updateText(fileOld: string, fileNew: string, text: string, map: Map<string, string>): string {
  const fix = (ref: string): string => {
    const r = ref.trim();
    if (!r || r.startsWith('#') || /^(data:|[a-z][a-z0-9+.-]*:|\/\/)/i.test(r)) return ref;
    const target = resolveRef(fileOld, r);
    const moved = target ? map.get(target) : undefined;
    return target && moved ? rewrite(fileNew, r, moved) : ref;
  };
  if (isHtml(fileOld)) {
    return text.replace(/(\s(?:href|src|poster|action|data-src)\s*=\s*)(["'])([^"']*)\2/gi, (all, pre: string, q: string, v: string) => {
      const n = fix(v); return n === v ? all : `${pre}${q}${n}${q}`;
    }).replace(/url\(\s*(["']?)([^"')]+)\1\s*\)/gi, (all, q: string, v: string) => { const n = fix(v); return n === v ? all : `url(${q}${n}${q})`; });
  }
  if (isCss(fileOld)) {
    return text.replace(/url\(\s*(["']?)([^"')]+)\1\s*\)/gi, (all, q: string, v: string) => { const n = fix(v); return n === v ? all : `url(${q}${n}${q})`; })
      .replace(/@import\s+(["'])([^"']+)\1/gi, (all, q: string, v: string) => { const n = fix(v); return n === v ? all : `@import ${q}${n}${q}`; });
  }
  return text;
}

/** Can this name be used? Returns a friendly problem, or '' if it is fine. */
export function nameProblem(name: string): string {
  if (!name.trim()) return 'Type a name.';
  if (/[\\/:*?"<>|]/.test(name)) return 'A name can\'t have any of these: \\ / : * ? " < > |';
  if (name.startsWith('.')) return 'A name can\'t start with a dot.';
  return '';
}

/** Rename a file or folder, updating links everywhere. Returns the files changed besides the renamed ones. */
export async function renamePath(oldPath: string, newPath: string, isFolder: boolean): Promise<{ moved: Map<string, string>; updated: string[] }> {
  const map = renameMap(oldPath, newPath, isFolder);
  const updated: string[] = [];
  // 1. New copies of the renamed files (with their own links fixed) and link fixes everywhere else.
  for (const p of site.paths()) {
    const to = map.get(p) ?? p;
    const data = site.read(p);
    if (data === undefined) continue;
    let next: string | Blob = data;
    if (typeof data === 'string' && (isHtml(p) || isCss(p))) next = updateText(p, to, data, map);
    if (to !== p) site.write(to, next);
    else if (next !== data) { site.write(p, next); updated.push(p); }
  }
  if (isFolder) site.renameFolder(oldPath, newPath);
  // 2. In a real folder, save the new files before the old ones are deleted from the computer.
  if (site.mode === 'folder') await site.save();
  for (const p of map.keys()) await site.deleteFile(p);
  return { moved: map, updated };
}

export { dirname, basename };

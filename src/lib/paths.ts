// Path helpers. Site paths are always relative, use "/" and never start with "/".

const TEXT_EXT = new Set(['html', 'htm', 'css', 'js', 'mjs', 'json', 'txt', 'svg', 'md', 'xml', 'csv', 'webmanifest']);
const IMAGE_EXT = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'avif', 'ico', 'bmp']);
const AUDIO_EXT = new Set(['mp3', 'wav', 'ogg', 'oga', 'm4a', 'aac', 'flac', 'wma', 'aif', 'aiff']);
const VIDEO_EXT = new Set(['mp4', 'webm', 'ogv', 'm4v', 'mov', 'avi', 'wmv', 'mkv', 'flv']);
/** Formats every browser plays (what the Audio / Video blocks accept). */
export const PLAYABLE_AUDIO = ['mp3', 'wav', 'ogg'];
export const PLAYABLE_VIDEO = ['mp4', 'webm'];
const HIDDEN_NAMES = new Set(['.ds_store', 'thumbs.db', 'desktop.ini']);
const SKIP_DIRS = new Set(['node_modules', '.git', '__macosx']);

export function ext(path: string): string {
  const name = path.split('/').pop() || '';
  const i = name.lastIndexOf('.');
  return i > 0 ? name.slice(i + 1).toLowerCase() : '';
}

export function isText(path: string) { return TEXT_EXT.has(ext(path)); }
export function isHtml(path: string) { const e = ext(path); return e === 'html' || e === 'htm'; }
export function isCss(path: string) { return ext(path) === 'css'; }
export function isJs(path: string) { const e = ext(path); return e === 'js' || e === 'mjs'; }
export function isImage(path: string) { return IMAGE_EXT.has(ext(path)); }
export function isAudio(path: string) { return AUDIO_EXT.has(ext(path)); }
export function isVideo(path: string) { return VIDEO_EXT.has(ext(path)); }
export function isMedia(path: string) { return isAudio(path) || isVideo(path); }

/** Files and folders a student does not need to see (system files, hidden files). */
export function isHiddenName(name: string) {
  const n = name.toLowerCase();
  return n.startsWith('.') || HIDDEN_NAMES.has(n) || SKIP_DIRS.has(n);
}
export function isSkippedDir(name: string) { return SKIP_DIRS.has(name.toLowerCase()) || name.startsWith('.'); }

export function dirname(path: string): string {
  const i = path.lastIndexOf('/');
  return i < 0 ? '' : path.slice(0, i);
}

export function basename(path: string): string {
  return path.split('/').pop() || path;
}

export function normalize(path: string): string | null {
  const out: string[] = [];
  for (const part of path.replace(/\\/g, '/').split('/')) {
    if (!part || part === '.') continue;
    if (part === '..') { if (!out.length) return null; out.pop(); continue; }
    out.push(part);
  }
  return out.join('/');
}

/** Resolve a URL written in a file (e.g. "../images/a.png") against that file's path. Returns null for external URLs. */
export function resolveRef(fromFile: string, ref: string): string | null {
  const r = ref.trim();
  if (!r || r.startsWith('#') || /^[a-z][a-z0-9+.-]*:/i.test(r) || r.startsWith('//')) return null;
  const clean = r.split('#')[0].split('?')[0];
  if (!clean) return null;
  let decoded = clean;
  try { decoded = decodeURIComponent(clean); } catch { /* keep as written */ }
  if (decoded.startsWith('/')) return normalize(decoded);
  const base = dirname(fromFile);
  return normalize((base ? base + '/' : '') + decoded);
}

/** Relative URL from one site file to another, e.g. ("about/team.html", "images/a.png") -> "../images/a.png". */
export function relativePath(fromFile: string, toFile: string): string {
  const from = dirname(fromFile).split('/').filter(Boolean);
  const to = toFile.split('/');
  let i = 0;
  while (i < from.length && i < to.length - 1 && from[i] === to[i]) i++;
  const up = from.length - i;
  const parts = [...Array(up).fill('..'), ...to.slice(i)];
  return parts.map(s => (s === '..' ? s : encodeURIComponent(s))).join('/');
}

export const MIME: Record<string, string> = {
  html: 'text/html; charset=utf-8', htm: 'text/html; charset=utf-8', css: 'text/css; charset=utf-8',
  js: 'text/javascript; charset=utf-8', mjs: 'text/javascript; charset=utf-8', json: 'application/json',
  txt: 'text/plain; charset=utf-8', md: 'text/plain; charset=utf-8', xml: 'application/xml', csv: 'text/csv',
  svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif',
  webp: 'image/webp', avif: 'image/avif', ico: 'image/x-icon', bmp: 'image/bmp',
  mp4: 'video/mp4', m4v: 'video/mp4', webm: 'video/webm', ogv: 'video/ogg', mov: 'video/quicktime',
  mp3: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg', oga: 'audio/ogg', m4a: 'audio/mp4', aac: 'audio/aac', flac: 'audio/flac',
  woff: 'font/woff', woff2: 'font/woff2', ttf: 'font/ttf', otf: 'font/otf', pdf: 'application/pdf',
  webmanifest: 'application/manifest+json',
};

export function mimeFor(path: string) { return MIME[ext(path)] || 'application/octet-stream'; }

/** A safe file name from what a student typed: "About Us" -> "about-us". */
export function slug(name: string): string {
  return name.trim().toLowerCase().replace(/\.[a-z0-9]+$/, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'page';
}

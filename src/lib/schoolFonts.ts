// School fonts: the same font library as PhotoCraft and VectorCraft (public/school-fonts/,
// copied by scripts/sync_font_library.py; only fonts whose licence allows web pages).
// Choosing one copies its files and licence into the student's site (fonts/<name>/), adds an
// @font-face rule to the stylesheet once, and returns a font-family value with fallbacks.
// Nothing is loaded from the internet: the files live in the site itself.

import { site } from './site';
import { basename, relativePath, resolveRef } from './paths';

export interface SchoolFace { style: string; weight: number; italic: boolean; variable: boolean; wght: [number, number] | null; file: string; size: number }
export interface SchoolFamily { family: string; category: string; licence: string; licenceFile: string; web: boolean; faces: SchoolFace[] }

const BASE = new URL('./school-fonts/', window.location.href).href;

export const CATEGORY_ORDER = ['Sans Serif', 'Serif', 'Slab Serif', 'Handwritten', 'Script', 'Decorative', 'Blackletter', 'Monospace'];

/** What the browser shows if the font file can't be loaded. */
const FALLBACK: Record<string, string> = {
  'Sans Serif': 'Arial, Helvetica, sans-serif',
  'Serif': 'Georgia, "Times New Roman", serif',
  'Slab Serif': 'Rockwell, Georgia, serif',
  'Monospace': '"Courier New", Courier, monospace',
  'Handwritten': '"Comic Sans MS", cursive',
  'Script': '"Brush Script MT", cursive',
  'Decorative': 'Impact, "Arial Black", sans-serif',
  'Blackletter': '"Old English Text MT", Georgia, serif',
};

const LICENCE_NAME: Record<string, string> = { 'OFL-1.1': 'SIL Open Font License 1.1', 'Apache-2.0': 'Apache License 2.0', 'CC0-1.0': 'CC0 (public domain)' };

let catalog: Promise<SchoolFamily[]> | null = null;

/** The school fonts that may be used on web pages (loaded once). */
export function schoolFonts(): Promise<SchoolFamily[]> {
  catalog ??= fetch(BASE + 'school-fonts.json')
    .then(r => { if (!r.ok) throw new Error('school-fonts.json: HTTP ' + r.status); return r.json(); })
    .then((d: { families: SchoolFamily[] }) => d.families.filter(f => f.web))
    .catch((e) => { catalog = null; throw e; });
  return catalog;
}

const quote = (family: string) => `'${family.replace(/'/g, "\\'")}'`;

/** The value for font-family: the school font first, then fonts every computer has. */
export function fontFamilyValue(f: SchoolFamily): string {
  return `${quote(f.family)}, ${FALLBACK[f.category] || 'sans-serif'}`;
}

/** First family named in a font-family value, without quotes. */
export function firstFamily(value: string): string {
  return (value.split(',')[0] || '').trim().replace(/^['"]|['"]$/g, '');
}

export function folderName(family: string): string {
  return family.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'font';
}

/** The faces a web page needs: regular, bold and italic (not every weight of a big family). */
export function facesToCopy(f: SchoolFamily): SchoolFace[] {
  const covers = (x: SchoolFace, w: number) => (x.wght ? x.wght[0] <= w && w <= x.wght[1] : false);
  const closest = (list: SchoolFace[], w: number) => list.find(x => covers(x, w)) || [...list].sort((a, b) => Math.abs(a.weight - w) - Math.abs(b.weight - w))[0];
  const upright = f.faces.filter(x => !x.italic), italic = f.faces.filter(x => x.italic);
  const out: SchoolFace[] = [];
  const add = (x: SchoolFace | undefined) => { if (x && !out.includes(x)) out.push(x); };
  const regular = closest(upright.length ? upright : f.faces, 400);
  add(regular);
  const bold = closest(upright, 700);
  if (bold && (bold.weight >= 600 || covers(bold, 700))) add(bold);
  add(italic.length ? closest(italic, 400) : undefined);
  return out;
}

// ---------- previews in the font list ----------

const previews = new Map<string, Promise<boolean>>();

/** Load a font's regular face into WebCraft itself so its name can be shown in that font. */
export function previewFont(f: SchoolFamily): Promise<boolean> {
  let p = previews.get(f.family);
  if (!p) {
    const face = facesToCopy(f)[0];
    const ff = new FontFace(`WC Preview ${f.family}`, `url("${BASE}${face.file.split('/').map(encodeURIComponent).join('/')}")`);
    p = ff.load().then(() => { document.fonts.add(ff); return true; }, () => false);
    previews.set(f.family, p);
  }
  return p;
}
export const previewFamily = (f: SchoolFamily) => `'WC Preview ${f.family.replace(/'/g, "\\'")}', sans-serif`;

// ---------- the stylesheet ----------

const FONT_FACE = /@font-face\s*\{[^}]*\}/gi;

/** Font families declared with @font-face in a stylesheet. */
export function declaredFamilies(css: string): Set<string> {
  const out = new Set<string>();
  for (const block of css.match(FONT_FACE) || []) {
    const m = /font-family\s*:\s*(['"]?)([^;'"}]+)\1/i.exec(block);
    if (m) out.add(m[2].trim().toLowerCase());
  }
  return out;
}

/** @font-face rules of a stylesheet with their files as full addresses under `siteBase`
 *  (Design view puts the stylesheet into the page, where relative paths would point elsewhere). */
export function fontFacesFor(cssPath: string, css: string, siteBase: string): string {
  return (css.match(FONT_FACE) || []).map(block => block.replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/g, (all, _q: string, ref: string) => {
    if (/^(data:|[a-z]+:\/\/)/i.test(ref)) return all;
    const p = resolveRef(cssPath, ref);
    return p ? `url("${siteBase}${p.split('/').map(encodeURIComponent).join('/')}")` : all;
  })).join('\n');
}

/** Put the font's files and licence in the site and its @font-face rules at the top of the
 *  stylesheet (once). Returns the font-family value to use and the files added. */
export async function addSchoolFont(f: SchoolFamily, cssPath: string): Promise<{ value: string; added: string[]; rulesAdded: boolean }> {
  const dir = `fonts/${folderName(f.family)}/`;
  const added: string[] = [];
  const faces = facesToCopy(f);
  const fetchFile = async (file: string) => {
    const r = await fetch(BASE + file.split('/').map(encodeURIComponent).join('/'));
    if (!r.ok) throw new Error(`Could not get ${basename(file)} (HTTP ${r.status})`);
    return r;
  };
  for (const face of faces) {
    const to = dir + basename(face.file);
    if (!site.has(to)) { site.write(to, await (await fetchFile(face.file)).blob()); added.push(to); }
  }
  const licenceTo = dir + basename(f.licenceFile);
  if (!site.has(licenceTo)) { site.write(licenceTo, await (await fetchFile(f.licenceFile)).text()); added.push(licenceTo); }

  const css = site.readText(cssPath) || '';
  let rulesAdded = false;
  if (!declaredFamilies(css).has(f.family.toLowerCase())) {
    const rules = faces.map(face => {
      const weight = face.wght ? `${face.wght[0]} ${face.wght[1]}` : String(face.weight);
      return `@font-face {\n  font-family: ${quote(f.family)};\n  src: url("${relativePath(cssPath, dir + basename(face.file))}") format("truetype");\n  font-weight: ${weight};\n  font-style: ${face.italic ? 'italic' : 'normal'};\n  font-display: swap;\n}`;
    }).join('\n');
    const block = `/* School font: ${f.family} (${LICENCE_NAME[f.licence] || f.licence}; licence in ${relativePath(cssPath, licenceTo)}) */\n${rules}\n`;
    // After the stylesheet's opening comment, and after any @charset / @import (they must come first).
    // (Google Fonts addresses contain ";", so an @import is read up to the end of its address.)
    const lead = /^(?:\s*(?:\/\*[\s\S]*?\*\/|@charset[^;]*;|@import\s+(?:url\(\s*(?:"[^"]*"|'[^']*'|[^)]*)\s*\)|"[^"]*"|'[^']*')[^;]*;))*/.exec(css)?.[0] || '';
    const keep = /@(charset|import)/i.test(lead) ? lead : /^\s*\/\*[\s\S]*?\*\//.exec(css)?.[0] || '';
    site.write(cssPath, keep + (keep && !keep.endsWith('\n') ? '\n' : '') + block + '\n' + css.slice(keep.length));
    rulesAdded = true;
  }
  return { value: fontFamilyValue(f), added, rulesAdded };
}

// ---------- Check my site ----------

/** Fonts every computer (or nearly every) has, plus CSS generic names: no file needed. */
export const SYSTEM_FONTS = new Set([
  'serif', 'sans-serif', 'monospace', 'cursive', 'fantasy', 'system-ui', 'ui-serif', 'ui-sans-serif', 'ui-monospace', 'ui-rounded', 'emoji', 'math', 'fangsong', 'inherit', 'initial', 'unset', 'revert', 'revert-layer',
  'arial', 'helvetica', 'helvetica neue', 'verdana', 'geneva', 'tahoma', 'trebuchet ms', 'georgia', 'times new roman', 'times', 'courier new', 'courier',
  'impact', 'charcoal', 'comic sans ms', 'comic sans', 'arial black', 'segoe ui', 'calibri', 'cambria', 'candara', 'consolas', 'lucida console', 'lucida sans unicode',
  'lucida grande', 'palatino linotype', 'palatino', 'book antiqua', 'garamond', 'franklin gothic medium', 'gill sans', 'optima', 'rockwell', 'brush script mt',
  'old english text mt', '-apple-system', 'blinkmacsystemfont', 'menlo', 'monaco', 'sf pro', 'apple color emoji', 'segoe ui emoji',
]);

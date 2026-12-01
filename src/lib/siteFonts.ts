// Fonts a page can use besides the school fonts:
//  - "Use my own font": a .ttf/.otf/.woff/.woff2 the student picks is copied into fonts/<name>/
//    and gets an @font-face rule in the stylesheet (the student must be allowed to use it).
//  - Fonts the site already links from Google Fonts (<link> or @import to fonts.googleapis.com in
//    the page or its CSS). WebCraft never adds such links itself; they need the internet.

import { site } from './site';
import { basename, ext, relativePath, isCss } from './paths';
import { declaredFamilies, folderName } from './schoolFonts';
import { readHead } from './page';

export const OWN_FONT_TYPES = ['ttf', 'otf', 'woff', 'woff2'];
const FORMAT: Record<string, string> = { ttf: 'truetype', otf: 'opentype', woff: 'woff', woff2: 'woff2' };

const quote = (family: string) => `'${family.replace(/'/g, "\\'")}'`;

/** A family name from a font file name, e.g. "OpenSans-BoldItalic.ttf" -> "Open Sans". */
export function familyFromFile(name: string): string {
  let n = name.replace(/\.[^.]+$/, '');
  n = n.replace(/[-_ ]?(Regular|Bold|Italic|BoldItalic|Light|Medium|SemiBold|Black|Thin|ExtraBold|ExtraLight|Variable|VariableFont[\w,]*|Oblique|Book|Roman)+$/i, '');
  n = n.replace(/[-_]+/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2').trim();
  return n || 'My font';
}

/** Weight and style guessed from the file name (one file = one face). */
function faceOf(name: string): { weight: string; italic: boolean } {
  const n = name.toLowerCase();
  const weight = /variable/.test(n) ? '100 900' : /black|heavy/.test(n) ? '900' : /extrabold|ultrabold/.test(n) ? '800' : /semibold|demibold/.test(n) ? '600' : /bold/.test(n) ? '700' : /medium/.test(n) ? '500' : /extralight|ultralight/.test(n) ? '200' : /light/.test(n) ? '300' : /thin|hairline/.test(n) ? '100' : '400';
  return { weight, italic: /italic|oblique/.test(n) };
}

/** Copy the student's font into the site and add its @font-face rule (once). Returns the
 *  font-family value to use. */
export async function addOwnFont(file: File, family: string, cssPath: string): Promise<{ value: string; path: string; ruleAdded: boolean }> {
  const e = ext(file.name);
  if (!OWN_FONT_TYPES.includes(e)) throw new Error(`"${file.name}" is not a font file WebCraft can use. Choose a .ttf, .otf, .woff or .woff2 file.`);
  const path = `fonts/${folderName(family)}/${basename(file.name)}`;
  if (!site.has(path)) site.write(path, file.slice(0, file.size, file.type || 'font/' + e));
  const css = site.readText(cssPath) || '';
  const rel = relativePath(cssPath, path);
  let ruleAdded = false;
  if (!css.includes(`url("${rel}")`)) {
    const f = faceOf(file.name);
    const block = `/* My own font: ${family} (${basename(file.name)}). Only use fonts you're allowed to use. */\n@font-face {\n  font-family: ${quote(family)};\n  src: url("${rel}") format("${FORMAT[e]}");\n  font-weight: ${f.weight};\n  font-style: ${f.italic ? 'italic' : 'normal'};\n  font-display: swap;\n}\n`;
    // After the stylesheet's opening comment and any @charset / @import (they must come first).
    // (Google Fonts addresses contain ";", so an @import is read up to the end of its address.)
    const lead = /^(?:\s*(?:\/\*[\s\S]*?\*\/|@charset[^;]*;|@import\s+(?:url\(\s*(?:"[^"]*"|'[^']*'|[^)]*)\s*\)|"[^"]*"|'[^']*')[^;]*;))*/.exec(css)?.[0] || '';
    const keep = /@(charset|import)/i.test(lead) ? lead : /^\s*\/\*[\s\S]*?\*\//.exec(css)?.[0] || '';
    site.write(cssPath, keep + (keep && !keep.endsWith('\n') ? '\n' : '') + block + '\n' + css.slice(keep.length));
    ruleAdded = true;
  }
  return { value: `${quote(family)}, sans-serif`, path, ruleAdded };
}

/** Font families named in Google Fonts addresses (css and css2 APIs). */
export function googleFamiliesIn(text: string): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(/fonts\.googleapis\.com\/css2?\?([^"')\s>]+)/gi)) {
    const query = m[1].replace(/&amp;/g, '&');
    for (const part of query.split('&')) {
      const [k, v] = part.split('=');
      if (k !== 'family' || !v) continue;
      for (const fam of decodeURIComponent(v.replace(/\+/g, ' ')).split('|')) {
        const name = fam.split(':')[0].trim();
        if (name && !out.some(x => x.toLowerCase() === name.toLowerCase())) out.push(name);
      }
    }
  }
  return out;
}

/** Google Fonts families a page links (in its head, or in its own stylesheets). */
export function linkedGoogleFamilies(page: string | null): string[] {
  if (!page) return [];
  const html = site.readText(page) || '';
  const head = readHead(page, html);
  const texts = [html, ...head.stylesheets.filter(p => isCss(p) && site.has(p)).map(p => site.readText(p) || '')];
  const out: string[] = [];
  for (const t of texts) for (const f of googleFamiliesIn(t)) if (!out.some(x => x.toLowerCase() === f.toLowerCase())) out.push(f);
  return out;
}

/** Families with an @font-face rule in the page's stylesheets (school fonts and own fonts),
 *  with their original spelling. */
export function siteFontFamilies(page: string | null): string[] {
  if (!page) return [];
  const head = readHead(page, site.readText(page) || '');
  const out: string[] = [];
  for (const p of head.stylesheets.filter(x => site.has(x))) {
    const css = site.readText(p) || '';
    for (const block of css.match(/@font-face\s*\{[^}]*\}/gi) || []) {
      const m = /font-family\s*:\s*(['"]?)([^;'"}]+)\1/i.exec(block);
      const name = m?.[2].trim();
      if (name && !out.some(x => x.toLowerCase() === name.toLowerCase())) out.push(name);
    }
  }
  return out;
}

/** Every Google Fonts family linked anywhere in the site (used by Check my site). */
export function allLinkedGoogleFamilies(): Set<string> {
  const out = new Set<string>();
  for (const p of site.paths()) if (/\.(html?|css)$/i.test(p)) for (const f of googleFamiliesIn(site.readText(p) || '')) out.add(f.toLowerCase());
  return out;
}

export { declaredFamilies };

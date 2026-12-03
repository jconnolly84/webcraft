// "Check my site": broken links, missing pictures, missing alt text, missing titles.
// Messages are written for students and say how to fix each problem.

import { site } from './site';
import { isHtml, isCss, resolveRef, basename, ext, isAudio, isVideo, PLAYABLE_AUDIO, PLAYABLE_VIDEO } from './paths';
import { declaredFamilies, firstFamily, SYSTEM_FONTS } from './schoolFonts';
import { allLinkedGoogleFamilies } from './siteFonts';

export interface Problem {
  page: string; // file the problem is in
  kind: 'title' | 'alt' | 'image' | 'link' | 'stylesheet' | 'script' | 'css-url' | 'media' | 'font';
  message: string;
  fix: string;
  /** What to look for to jump to the problem: an attribute name and its value as written. */
  attr?: 'src' | 'href';
  value?: string;
  index?: number; // nth <img>, for alt text
}

function exists(path: string | null): boolean {
  if (path === null) return true; // external, can't check offline
  if (site.has(path)) return true;
  if (!path || path.endsWith('/')) return site.has(path + 'index.html');
  // A link to a folder works if that folder has an index.html.
  return site.has(path + '/index.html');
}

function caseHint(path: string): string {
  const lower = path.toLowerCase();
  const match = site.paths().find(p => p.toLowerCase() === lower);
  return match ? ` There is a file called "${match}": the capital letters must match exactly.` : '';
}

const MB = 1024 * 1024;
export const BIG_MEDIA = 50 * MB;
export const BIG_PICTURE = 1 * MB;

function sizeOf(path: string): number {
  const d = site.read(path);
  return d === undefined ? 0 : typeof d === 'string' ? d.length : d.size;
}

/** Very large files and formats that some browsers can't play. Each file is reported once. */
function mediaChecks(page: string, src: string, path: string, what: string, problems: Problem[], seen: Set<string>) {
  if (seen.has(path)) return;
  seen.add(path);
  const size = sizeOf(path);
  const e = ext(path);
  if (size > BIG_MEDIA) problems.push({ page, kind: 'media', attr: 'src', value: src,
    message: `${path} is very big (${Math.round(size / MB)} MB). Pages with big files load slowly.`,
    fix: what === 'video' ? 'Use a shorter clip, or export it smaller (for example 720p MP4, H.264). Aim for under 50 MB.' : 'Save it as an MP3 instead, or use a shorter clip. Aim for under 50 MB.' });
  if (isVideo(path) && !PLAYABLE_VIDEO.includes(e)) problems.push({ page, kind: 'media', attr: 'src', value: src,
    message: `${path} is a .${e} video, which many browsers can't play.`, fix: 'Convert it to MP4 (H.264): it plays in every browser.' });
  else if (isAudio(path) && !PLAYABLE_AUDIO.includes(e)) problems.push({ page, kind: 'media', attr: 'src', value: src,
    message: `${path} is a .${e} sound file, which some browsers can't play.`, fix: 'Convert it to MP3: it plays in every browser.' });
  else if (e === 'wav' && size > 10 * MB) problems.push({ page, kind: 'media', attr: 'src', value: src,
    message: `${path} is a large WAV file (${Math.round(size / MB)} MB).`, fix: 'Save it as an MP3: it sounds the same and is about ten times smaller.' });
}

/** Addresses starting with "/" (from the top of the web address) only work when the site is at the
 *  very top of its address, and not in Preview. Reported once per address per page. */
function rootTips(page: string, doc: Document, problems: Problem[]) {
  const done = new Set<string>();
  doc.querySelectorAll('[src], [href], [poster]').forEach(el => {
    for (const attr of ['src', 'href', 'poster'] as const) {
      const v = el.getAttribute(attr) || '';
      if (!v.startsWith('/') || v.startsWith('//') || done.has(v) || el.tagName === 'BASE') continue;
      done.add(v);
      const fixed = (page.includes('/') ? '../'.repeat(page.split('/').length - 1) : '') + v.slice(1);
      problems.push({ page, kind: el.tagName === 'A' ? 'link' : el.tagName === 'LINK' ? 'stylesheet' : el.tagName === 'SCRIPT' ? 'script' : 'image', attr: attr === 'href' ? 'href' : 'src', value: v,
        message: `"${v}" on ${page} starts with "/".`,
        fix: `An address starting with "/" only works when your site is at the very top of its web address, and not in Preview. Remove the first "/": write "${fixed}".` });
    }
  });
}

/** JavaScript that ended up as page text (e.g. the <script> line was lost when code was copied).
 *  Returns the start of the code, or '' if none. Text in <pre>, <code> and <textarea> is fine. */
export function jsShownAsText(doc: Document): string {
  const tests = [/\$\{[^}]+\}/, /\bfunction\s+[A-Za-z_$][\w$]*\s*\([^)]*\)\s*\{/, /\bdocument\s*\.\s*(getElementById|querySelector(All)?|createElement|body)\b/,
    /\b(const|let|var)\s+[A-Za-z_$][\w$]*\s*=/, /\)\s*=>\s*\{?/, /\.addEventListener\s*\(/, /\binnerHTML\s*[+]?=/];
  const walker = doc.createTreeWalker(doc.body || doc.documentElement, NodeFilter.SHOW_TEXT);
  let text = '';
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if ((n.parentElement as Element | null)?.closest('script, style, pre, code, textarea, noscript, template')) continue;
    text += ' ' + (n.textContent || '');
  }
  const hits = tests.filter(t => t.test(text)).length;
  if (hits < 2) return '';
  const first = tests.map(t => t.exec(text)?.index ?? -1).filter(i => i >= 0).sort((a, b) => a - b)[0];
  return text.slice(first, first + 40).replace(/\s+/g, ' ').trim() + '…';
}

export function checkSite(): Problem[] {
  const problems: Problem[] = [];
  const seen = new Set<string>();
  for (const page of site.pages()) {
    const html = site.readText(page) || '';
    const doc = new DOMParser().parseFromString(html, 'text/html');
    rootTips(page, doc, problems);
    const title = doc.querySelector('title')?.textContent?.trim();
    if (!title) problems.push({ page, kind: 'title', message: `${page} has no page title.`, fix: 'Add a <title> in the <head> (Code view). It shows on the browser tab and in search results.' });

    doc.querySelectorAll('img').forEach((img, index) => {
      const src = img.getAttribute('src') || '';
      const alt = img.getAttribute('alt');
      if (alt === null || !alt.trim()) {
        if (alt === null || img.getAttribute('role') !== 'presentation') problems.push({ page, kind: 'alt', attr: 'src', value: src, index,
          message: `A picture on ${page} (${basename(src) || 'no file'}) has no alt text.`,
          fix: 'Select the picture, open Style and type a short description in "Alt text", so screen readers can describe it.' });
      }
      if (!src) problems.push({ page, kind: 'image', attr: 'src', value: src, index, message: `A picture on ${page} has no file chosen.`, fix: 'Select it and click "Change picture".' });
      else if (!exists(resolveRef(page, src))) problems.push({ page, kind: 'image', attr: 'src', value: src, index,
        message: `This image can't be found: "${src}" on ${page}.`,
        fix: 'Is it in your images folder? Check the file name and folder.' + caseHint(resolveRef(page, src) || '') });
      else {
        const path = resolveRef(page, src) || '';
        const size = sizeOf(path);
        if (size > BIG_PICTURE && !seen.has(path)) {
          seen.add(path);
          problems.push({ page, kind: 'image', attr: 'src', value: src, index,
            message: `${path} is a very big picture (${(size / MB).toFixed(1)} MB). Big pictures make your page slow to load.`,
            fix: /\.(png|jpe?g|webp)$/i.test(path) ? 'Click the picture, open Style and click “Trim the empty edges and make it smaller”.' : 'Make it smaller in a picture editor (about 1200 pixels across is plenty), then use Change picture.' });
        }
      }
    });

    doc.querySelectorAll('a[href]').forEach((a) => {
      const href = a.getAttribute('href') || '';
      if (href === '#' || href === '') {
        problems.push({ page, kind: 'link', attr: 'href', value: href, message: `The link "${(a.textContent || '').trim() || href}" on ${page} doesn't go anywhere yet.`, fix: 'Select the link and choose a page in "Link goes to".' });
        return;
      }
      const target = resolveRef(page, href);
      if (!exists(target)) problems.push({ page, kind: 'link', attr: 'href', value: href,
        message: `Broken link on ${page}: "${(a.textContent || '').trim() || href}" goes to "${href}", which doesn't exist.`,
        fix: 'Select the link and pick one of your pages in "Link goes to".' + caseHint(target || '') });
      else if (target && href.includes('#') && isHtml(target)) {
        const id = href.split('#')[1];
        const targetDoc = target === page ? doc : new DOMParser().parseFromString(site.readText(target) || '', 'text/html');
        if (id && !targetDoc.getElementById(decodeURIComponent(id))) problems.push({ page, kind: 'link', attr: 'href', value: href,
          message: `The link "${href}" on ${page} jumps to "#${id}", but there is nothing with that id on ${target}.`, fix: 'Give the part you want to jump to that id, or fix the link.' });
      }
    });

    doc.querySelectorAll('link[rel~="stylesheet" i][href]').forEach((l) => {
      const href = l.getAttribute('href') || '';
      if (!exists(resolveRef(page, href))) problems.push({ page, kind: 'stylesheet', attr: 'href', value: href,
        message: `${page} links to a stylesheet that can't be found: "${href}".`, fix: 'Check the <link> in the <head> (Code view) matches your CSS file name and folder.' + caseHint(resolveRef(page, href) || '') });
    });
    doc.querySelectorAll('script[src]').forEach((s) => {
      const src = s.getAttribute('src') || '';
      if (!exists(resolveRef(page, src))) problems.push({ page, kind: 'script', attr: 'src', value: src,
        message: `${page} loads a script that can't be found: "${src}".`, fix: 'Check the file name and folder of your JavaScript file.' + caseHint(resolveRef(page, src) || '') });
    });
    const codeText = jsShownAsText(doc);
    if (codeText) problems.push({ page, kind: 'script',
      message: `Some JavaScript is showing as writing on ${page} (it starts “${codeText}”).`,
      fix: 'JavaScript only runs inside <script> … </script>. Open Code view and check the <script> line at the start of the code is still there, or paste the code again with “Add code (from AI)”.' });
    doc.querySelectorAll('audio, video').forEach((m) => {
      const what = m.tagName === 'AUDIO' ? 'sound' : 'video';
      const own = m.getAttribute('src');
      const sources = [...m.querySelectorAll('source[src]')].map(s => s.getAttribute('src') || '');
      if (!own && !sources.length) problems.push({ page, kind: 'media', message: `A ${what} player on ${page} has no file chosen.`, fix: `Select it and click “Change file or options” in Style to pick a ${what} file.` });
      for (const src of own ? [own] : sources) {
        const path = resolveRef(page, src);
        if (!exists(path)) {
          problems.push({ page, kind: 'media', attr: 'src', value: src,
            message: `This ${what} file can't be found: "${src}" on ${page}.`,
            fix: `Is it in your ${what === 'sound' ? 'audio' : 'video'} folder? Check the file name and folder.` + caseHint(path || '') });
          continue;
        }
        if (path) mediaChecks(page, src, path, what, problems, seen);
      }
      const poster = m.getAttribute('poster');
      if (poster && !exists(resolveRef(page, poster))) problems.push({ page, kind: 'media', attr: 'src', value: own || undefined,
        message: `The cover picture (poster) of a video on ${page} can't be found: "${poster}".`, fix: 'Select the video and choose its cover picture again in “Change file or options”.' });
    });
  }

  for (const css of site.paths().filter(isCss)) {
    const text = site.readText(css) || '';
    const re = /url\(\s*(['"]?)([^'")]+)\1\s*\)/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(text))) {
      const ref = m[2];
      if (ref.startsWith('data:')) continue;
      if (exists(resolveRef(css, ref))) continue;
      if (/\.(ttf|otf|woff2?)$/i.test(ref)) problems.push({ page: css, kind: 'font', value: ref,
        message: `${css} uses a font file that can't be found: "${ref}".`,
        fix: 'Select the text, open Style and choose the font again with "Choose a school font": WebCraft copies it into your fonts folder.' + caseHint(resolveRef(css, ref) || '') });
      else problems.push({ page: css, kind: 'css-url', value: ref,
        message: `${css} uses a file that can't be found: "${ref}".`, fix: 'Paths in a CSS file start from the CSS file\'s own folder, so a picture in images/ is usually "../images/name.png".' + caseHint(resolveRef(css, ref) || '') });
    }
  }

  // Fonts used in CSS that are neither on (nearly) every computer nor in the site (@font-face).
  const sheets = site.paths().filter(isCss);
  const declared = new Set<string>();
  for (const f of [...sheets, ...site.pages()]) declaredFamilies(site.readText(f) || '').forEach(n => declared.add(n));
  // Fonts the site links from Google Fonts work when the visitor is online.
  allLinkedGoogleFamilies().forEach(n => declared.add(n));
  for (const css of sheets) {
    const text = (site.readText(css) || '').replace(/@font-face\s*\{[^}]*\}/gi, '').replace(/\/\*[\s\S]*?\*\//g, '');
    const reported = new Set<string>();
    for (const m of text.matchAll(/font-family\s*:\s*([^;}]+)/gi)) {
      const fam = firstFamily(m[1]);
      const key = fam.toLowerCase();
      if (!fam || fam.includes('(') || SYSTEM_FONTS.has(key) || declared.has(key) || reported.has(key)) continue;
      reported.add(key);
      problems.push({ page: css, kind: 'font', value: fam,
        message: `${css} uses the font "${fam}", but it isn't in your site's fonts folder, so most visitors won't see it.`,
        fix: 'Select the text, open Style and pick it with "Choose a school font": WebCraft copies the font into your site. Or choose a font every computer has, such as Arial or Georgia.' });
    }
  }
  return problems;
}

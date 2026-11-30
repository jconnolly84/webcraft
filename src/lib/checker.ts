// "Check my site": broken links, missing pictures, missing alt text, missing titles.
// Messages are written for students and say how to fix each problem.

import { site } from './site';
import { isHtml, isCss, resolveRef, basename } from './paths';

export interface Problem {
  page: string; // file the problem is in
  kind: 'title' | 'alt' | 'image' | 'link' | 'stylesheet' | 'script' | 'css-url';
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

export function checkSite(): Problem[] {
  const problems: Problem[] = [];
  for (const page of site.pages()) {
    const html = site.readText(page) || '';
    const doc = new DOMParser().parseFromString(html, 'text/html');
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
    doc.querySelectorAll('source[src], video[src], audio[src]').forEach((m) => {
      const src = m.getAttribute('src') || '';
      if (!exists(resolveRef(page, src))) problems.push({ page, kind: 'image', attr: 'src', value: src,
        message: `A video or sound file can't be found: "${src}" on ${page}.`, fix: 'Check the file is in your site folder and the name matches.' + caseHint(resolveRef(page, src) || '') });
    });
  }

  for (const css of site.paths().filter(isCss)) {
    const text = site.readText(css) || '';
    const re = /url\(\s*(['"]?)([^'")]+)\1\s*\)/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(text))) {
      const ref = m[2];
      if (ref.startsWith('data:')) continue;
      if (!exists(resolveRef(css, ref))) problems.push({ page: css, kind: 'css-url', value: ref,
        message: `${css} uses a file that can't be found: "${ref}".`, fix: 'Paths in a CSS file start from the CSS file\'s own folder, so a picture in images/ is usually "../images/name.png".' + caseHint(resolveRef(css, ref) || '') });
    }
  }
  return problems;
}

// Code is the source of truth. A page file is split into:
//   before   – everything up to and including <body ...> (doctype, <head>, body tag) – never touched by Design view
//   body     – the body content that Design view edits (with <script> tags taken out)
//   scripts  – <script> tags found in the body, put back exactly as written at the end of the body
//   after    – </body></html> and anything after it

import { resolveRef, isCss } from './paths';

export interface PageParts {
  before: string;
  body: string;
  scripts: string[];
  after: string;
}

const SCRIPT_RE = /<script\b[\s\S]*?<\/script\s*>/gi;

export function splitPage(html: string): PageParts {
  const open = /<body\b[^>]*>/i.exec(html);
  const closeIdx = html.search(/<\/body\s*>/i);
  let before = '', inner = html, after = '';
  if (open) {
    before = html.slice(0, open.index + open[0].length);
    const end = closeIdx > open.index ? closeIdx : html.length;
    inner = html.slice(open.index + open[0].length, end);
    after = html.slice(end);
  }
  // Parts written after </body> (e.g. a <footer> before </html>) are shown by browsers at the end
  // of the body, so Design view shows (and keeps) them there too.
  const late = /^(<\/body\s*>)([\s\S]*?)(<\/html\s*>[\s\S]*)?$/i.exec(after);
  if (late && /<(?!!--)[a-z]/i.test(late[2].replace(/<!--[\s\S]*?-->/g, '').replace(SCRIPT_RE, ''))) {
    inner = inner.replace(/\s*$/, '\n') + late[2].trim();
    after = late[1] + '\n' + (late[3] || '');
  }
  const scripts: string[] = [];
  const body = inner.replace(SCRIPT_RE, (m) => { scripts.push(m.trim()); return ''; });
  return { before, body, scripts, after };
}

export function joinPage(parts: PageParts, formattedBody: string): string {
  const bits = [formattedBody.replace(/\s+$/, '')];
  if (parts.scripts.length) bits.push(parts.scripts.join('\n'));
  const middle = bits.filter(Boolean).join('\n');
  if (!parts.before) return middle + '\n';
  const after = parts.after.replace(/^\s*/, '');
  return parts.before.replace(/\s*$/, '') + '\n' + middle + '\n' + after;
}

export interface HeadInfo {
  title: string | null;
  /** Local stylesheets linked from the page, as site paths, in order. */
  stylesheets: string[];
  /** External stylesheets (e.g. web fonts), as written. */
  externalStyles: string[];
  /** <style> blocks in the head. */
  inlineStyles: string[];
  /** Every stylesheet in the order the browser applies it (local = site path, external = address, inline = CSS text). */
  order: { kind: 'local' | 'external' | 'inline'; value: string }[];
}

export function readHead(pagePath: string, html: string): HeadInfo {
  const head = splitPage(html).before;
  const doc = new DOMParser().parseFromString(head + '</body></html>', 'text/html');
  const info: HeadInfo = { title: doc.querySelector('title')?.textContent ?? null, stylesheets: [], externalStyles: [], inlineStyles: [], order: [] };
  doc.querySelectorAll('link[rel~="stylesheet" i], style').forEach((l) => {
    if (l.tagName === 'STYLE') { info.inlineStyles.push(l.textContent || ''); info.order.push({ kind: 'inline', value: l.textContent || '' }); return; }
    const href = l.getAttribute('href') || '';
    const p = resolveRef(pagePath, href);
    if (p && isCss(p)) { info.stylesheets.push(p); info.order.push({ kind: 'local', value: p }); }
    else if (!p && /^(https?:)?\/\//i.test(href)) { info.externalStyles.push(href); info.order.push({ kind: 'external', value: href }); }
  });
  return info;
}

/** Add <link rel="stylesheet"> to the head (used when a page has no stylesheet yet). */
export function addStylesheetLink(html: string, href: string): string {
  const tag = `  <link rel="stylesheet" href="${href}">\n`;
  const i = html.search(/<\/head\s*>/i);
  if (i >= 0) return html.slice(0, i) + tag + html.slice(i);
  return tag + html;
}

/** Find the <nav> of a page so a new page can reuse it. */
export function findNav(html: string): string | null {
  const m = /<nav\b[\s\S]*?<\/nav\s*>/i.exec(splitPage(html).body);
  return m ? m[0] : null;
}

// ---------- HTML formatting (Design view output -> readable code) ----------

const BLOCK = new Set(['address', 'article', 'aside', 'blockquote', 'body', 'dd', 'details', 'dialog', 'div', 'dl', 'dt',
  'fieldset', 'figcaption', 'figure', 'footer', 'form', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'header', 'hgroup', 'hr',
  'li', 'main', 'nav', 'ol', 'p', 'pre', 'section', 'table', 'thead', 'tbody', 'tfoot', 'tr', 'td', 'th', 'caption',
  'ul', 'video', 'audio', 'iframe', 'select', 'option', 'textarea', 'label', 'input', 'button', 'picture', 'source',
  'summary', 'canvas', 'map', 'object', 'noscript', 'menu', 'search', 'colgroup', 'col']);
const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr']);
const RAW = new Set(['pre', 'textarea', 'script', 'style']);

function escAttr(v: string) { return v.replace(/&/g, '&amp;').replace(/"/g, '&quot;'); }

function startTag(el: Element) {
  const attrs = [...el.attributes].map(a => (a.value === '' && !/^(alt|value|href|src|content)$/.test(a.name) ? ` ${a.name}` : ` ${a.name}="${escAttr(a.value)}"`)).join('');
  return `<${el.tagName.toLowerCase()}${attrs}>`;
}

function isBlockEl(n: Node) { return n.nodeType === 1 && BLOCK.has((n as Element).tagName.toLowerCase()); }

function hasBlockChild(el: Element) { return [...el.childNodes].some(isBlockEl) || onePerLine(el.childNodes); }

/** Several elements and no loose text (e.g. links in a <nav>): one per line reads best. */
function onePerLine(nodes: NodeListOf<ChildNode> | ChildNode[]) {
  const list = [...nodes];
  return list.filter(n => n.nodeType === 1).length >= 2 && !list.some(n => n.nodeType === 3 && (n.textContent || '').trim());
}

function formatNodes(nodes: NodeListOf<ChildNode> | ChildNode[], depth: number, out: string[]) {
  const pad = '  '.repeat(depth);
  const split = onePerLine(nodes);
  let inline = '';
  const flush = () => { const t = inline.replace(/\s+/g, ' ').trim(); if (t) out.push(pad + t); inline = ''; };
  for (const n of nodes) {
    if (n.nodeType === 3) { inline += (n.textContent || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/ /g, '&nbsp;'); continue; }
    if (n.nodeType === 8) { flush(); out.push(`${pad}<!--${(n as Comment).data}-->`); continue; }
    if (n.nodeType !== 1) continue;
    const el = n as Element;
    const tag = el.tagName.toLowerCase();
    if (!isBlockEl(el)) { inline += el.outerHTML; if (split) flush(); continue; }
    flush();
    if (VOID.has(tag)) { out.push(pad + startTag(el)); continue; }
    if (RAW.has(tag) || !hasBlockChild(el)) {
      const innerHtml = RAW.has(tag) ? el.innerHTML : el.innerHTML.replace(/\s+/g, ' ').trim();
      out.push(`${pad}${startTag(el)}${innerHtml}</${tag}>`);
      continue;
    }
    out.push(pad + startTag(el));
    formatNodes(el.childNodes, depth + 1, out);
    out.push(`${pad}</${tag}>`);
  }
  flush();
}

/** Turn body HTML into tidy, indented code. */
export function formatBodyHtml(html: string): string {
  const doc = new DOMParser().parseFromString(`<!doctype html><html><head></head><body>${html}</body></html>`, 'text/html');
  const out: string[] = [];
  formatNodes(doc.body.childNodes, 0, out);
  return out.join('\n');
}

// "Add code (from AI)": tidies code a student pasted from an AI chat so it works as ONE part
// of their page, without breaking the rest of the site.
//  - removes chat text and ``` fences, the page wrapper (<!DOCTYPE>, <html>, <head>, <body>), <meta>, <title>
//  - moves <style> into the part's own CSS file, with every rule limited to this part
//  - moves <script> into the part's own JS file, run after the page loads and looking only inside this part
//  - removes links to online scripts / styles (the site must work offline), unless the student keeps them
//  - checks the HTML and the JavaScript and reports problems in plain English

export interface AiCleanResult {
  html: string;
  css: string;
  js: string;
  externals: string[];   // online <script src> / <link href> found
  tidied: string[];      // "What I tidied" list
  problems: string[];    // things the student should check
}

const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr']);

/** Pull the code out of an AI answer: the ``` fenced blocks if there are any, else from the first tag to the last. */
export function extractCode(text: string, tidied: string[]): string {
  const fences = [...text.matchAll(/```[\w-]*[ \t]*\r?\n([\s\S]*?)```/g)].map(m => m[1]);
  if (fences.length) {
    const outside = text.replace(/```[\w-]*[ \t]*\r?\n[\s\S]*?```/g, '').trim();
    tidied.push(fences.length > 1 ? `Joined the ${fences.length} code boxes from the AI answer.` : 'Took the code out of the AI\'s code box (```).');
    if (outside) tidied.push('Removed the AI\'s chat text around the code.');
    // Separate CSS / JS boxes (not HTML) become <style> / <script>.
    return fences.map(f => {
      const t = f.trim();
      if (/^</.test(t)) return t;
      if (/^[^{}<]*\{[\s\S]*\}\s*$/.test(t) && !/\b(function|const|let|var|=>)\b/.test(t)) return `<style>\n${t}\n</style>`;
      return `<script>\n${t}\n</script>`;
    }).join('\n');
  }
  const a = text.indexOf('<'), b = text.lastIndexOf('>');
  if (a < 0 || b < a) return text.trim();
  if (text.slice(0, a).trim() || text.slice(b + 1).trim()) tidied.push('Removed the AI\'s chat text around the code.');
  return text.slice(a, b + 1);
}

/** Limit every CSS rule to the part (".wc-ai-3 h2 { … }"); html/body/:root/* become the part itself. */
export function scopeCss(css: string, scope: string, tidied: string[]): string {
  let out = '', i = 0, dropped = 0;
  const src = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const scopeSel = (sel: string) => sel.split(',').map(s => {
    const t = s.trim();
    if (!t) return '';
    if (/^(html|body|:root|\*)$/i.test(t)) return scope;
    const rest = t.replace(/^(html|body|:root)\b\s*/i, '');
    if (rest !== t) return rest ? `${scope} ${rest}` : scope;
    return `${scope} ${t}`;
  }).filter(Boolean).join(', ');
  while (i < src.length) {
    const open = src.indexOf('{', i);
    if (open < 0) break;
    const head = src.slice(i, open).trim();
    // find the matching close brace
    let depth = 1, j = open + 1;
    while (j < src.length && depth) { if (src[j] === '{') depth++; else if (src[j] === '}') depth--; j++; }
    const body = src.slice(open + 1, j - 1);
    if (/^@(media|supports)/i.test(head)) out += `${head} {\n${scopeCss(body, scope, [])}}\n`;
    else if (/^@(-\w+-)?keyframes|^@font-face/i.test(head)) out += `${head} {${body}}\n`;
    else if (/^@/.test(head)) dropped++;
    else if (head) out += `${scopeSel(head)} {${body}}\n`;
    i = j;
  }
  const imports = (src.match(/@import[^;]*;/g) || []).length;
  if (out.trim()) tidied.push('Made the pasted styles apply only inside this part, so they can\'t change the rest of your page.');
  if (dropped + imports) tidied.push(`Removed ${dropped + imports} style instruction${dropped + imports > 1 ? 's' : ''} that would load things from the internet or change the whole page.`);
  return out;
}

/** Names of functions called from onclick="…" style attributes (they must be reachable from the page). */
function handlerNames(html: string): string[] {
  const names = new Set<string>();
  for (const m of html.matchAll(/\s(?:data-wc-)?on\w+\s*=\s*["']\s*([A-Za-z_$][\w$]*)\s*\(/g)) names.add(m[1]);
  return [...names];
}

export function wrapJs(js: string, scope: string, html: string): string {
  // Buttons the script builds later (html += '<button onclick="nextStep(1)">') need their functions too.
  const exportsList = handlerNames(html + ' ' + js).map(n => `  try { window.${n} = ${n}; } catch (e) { /* not defined */ }`).join('\n');
  return `/* Code from AI, added with WebCraft. It runs after the page has loaded, and only looks inside its own part of the page (${scope}). */
(function () {
  function start() {
    var root = document.querySelector('${scope}');
    if (!root) return;
    var page = document;
    var doc = new Proxy(page, { get: function (t, k) {
      if (k === 'getElementById') return function (id) { return root.querySelector('#' + CSS.escape(id)); };
      if (k === 'querySelector') return function (s) { return root.querySelector(s); };
      if (k === 'querySelectorAll') return function (s) { return root.querySelectorAll(s); };
      if (k === 'getElementsByClassName') return function (c) { return root.getElementsByClassName(c); };
      if (k === 'getElementsByTagName') return function (n) { return root.getElementsByTagName(n); };
      if (k === 'body') return root;
      if (k === 'readyState') return 'complete';
      if (k === 'addEventListener') return function (type, fn, o) { if (type === 'DOMContentLoaded') { setTimeout(fn, 0); return; } return page.addEventListener(type, fn, o); };
      var v = t[k]; return typeof v === 'function' ? v.bind(t) : v;
    } });
    (function (document) {
${js.split('\n').map(l => '      ' + l).join('\n')}
${exportsList ? exportsList.split('\n').map(l => '    ' + l).join('\n') : ''}
    })(doc);
    // Button actions (onclick="…") are kept as data-wc-onclick="…"; this turns them back on.
    root.querySelectorAll('*').forEach(function (el) {
      Array.prototype.slice.call(el.attributes).forEach(function (a) {
        if (a.name.indexOf('data-wc-on') !== 0) return;
        var code = a.value, type = a.name.slice(10);
        el.addEventListener(type, function (event) { return new Function('event', code).call(el, event); });
      });
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
`;
}

/** Tags opened but not closed (or closed but not opened), e.g. ["div"]. */
export function unbalancedTags(html: string): string[] {
  const stack: string[] = [], bad = new Set<string>();
  const clean = html.replace(/<!--[\s\S]*?-->/g, '').replace(/<(script|style)\b[\s\S]*?<\/\1\s*>/gi, '');
  for (const m of clean.matchAll(/<\/?([a-zA-Z][\w-]*)\b[^>]*?(\/?)>/g)) {
    const tag = m[1].toLowerCase();
    if (VOID.has(tag) || m[2] === '/') continue;
    if (m[0][1] !== '/') { stack.push(tag); continue; }
    const k = stack.lastIndexOf(tag);
    if (k < 0) { bad.add(tag); continue; }
    stack.splice(k).slice(1).forEach(t => { if (!/^(p|li|td|th|tr|option)$/.test(t)) bad.add(t); });
  }
  stack.forEach(t => { if (!/^(p|li|td|th|tr|option)$/.test(t)) bad.add(t); });
  return [...bad];
}

export function cleanAiCode(text: string, scope: string, keepExternal = false): AiCleanResult {
  const tidied: string[] = [], problems: string[] = [], externals: string[] = [];
  const code = extractCode(text, tidied);
  if (/<!doctype|<html[\s>]|<head[\s>]|<body[\s>]/i.test(code)) tidied.push('Removed the page wrapper (<!DOCTYPE>, <html>, <head>, <body>), because your page already has one.');
  const doc = new DOMParser().parseFromString(code, 'text/html');
  const metas = doc.querySelectorAll('meta, title, base');
  if (metas.length) { tidied.push('Removed the page settings (<meta> and <title>) that belong to your own page.'); metas.forEach(n => n.remove()); }
  let css = '', js = '';
  doc.querySelectorAll('style').forEach(s => { css += s.textContent + '\n'; s.remove(); });
  doc.querySelectorAll('link').forEach(l => {
    const href = l.getAttribute('href') || '';
    if (/stylesheet/i.test(l.getAttribute('rel') || '') && /^(https?:)?\/\//i.test(href)) externals.push(href);
    l.remove();
  });
  doc.querySelectorAll('script').forEach(s => {
    const src = s.getAttribute('src');
    if (src) externals.push(src); else js += (s.textContent || '') + '\n';
    s.remove();
  });
  // The editor removes onclick="…" style attributes, so keep them as data-wc-on… and let the part's script wire them up.
  let handlers = 0;
  doc.body.querySelectorAll('*').forEach(el => {
    for (const a of [...el.attributes]) {
      if (!/^on[a-z]+$/i.test(a.name)) continue;
      el.setAttribute('data-wc-' + a.name.toLowerCase(), a.value); el.removeAttribute(a.name); handlers++;
    }
  });
  if (handlers) tidied.push(`Changed ${handlers} button action${handlers > 1 ? 's' : ''} (onclick and similar) so they still work inside WebCraft.`);
  const html = doc.body.innerHTML.trim();
  if (externals.length) {
    if (keepExternal) problems.push(`Kept ${externals.length} link${externals.length > 1 ? 's' : ''} to code on the internet. Your site won't work properly without the internet.`);
    else tidied.push(`Removed ${externals.length} link${externals.length > 1 ? 's' : ''} to code on the internet (${externals.map(e => e.replace(/^https?:\/\//, '').split('/')[0]).join(', ')}), so your site works offline. If the part stops working, ask the AI for a version "with no external libraries".`);
  }
  const scoped = css.trim() ? scopeCss(css, scope, tidied) : '';
  if (js.trim()) tidied.push('Moved the JavaScript into its own file. It runs after the page loads and only looks inside this part.');
  if (!html) problems.push('There is no HTML to show. Ask the AI for the HTML part as well.');
  const unbalanced = unbalancedTags(code.replace(/<\/?(html|head|body)\b[^>]*>/gi, ''));
  if (unbalanced.length) problems.push(`Some tags were not closed properly (${unbalanced.map(t => `<${t}>`).join(', ')}). WebCraft repaired them; check the part looks right.`);
  if (js.trim()) {
    try { new Function(js); } // eslint-disable-line no-new-func
    catch (e) { problems.push(`The JavaScript has a mistake: ${(e as Error).message}. Ask the AI to fix it, or check you copied all of it.`); }
  }
  if (/\b(fetch|XMLHttpRequest|localStorage)\b/.test(js)) problems.push('The code uses the internet or saved data in the browser. Test it carefully in Preview.');
  return { html, css: scoped, js, externals, tidied, problems };
}

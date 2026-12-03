// Writes Design-view style changes back into the real stylesheet text.
// Only the properties that changed are edited, in place, so the rest of the file
// (comments, order, formatting) stays exactly as the student wrote it.

export type StyleMap = Record<string, string>;

export interface RuleChange {
  selector: string;
  media: string; // '' for no media query, e.g. '(max-width: 768px)'
  before: StyleMap | null; // null = rule is new
  after: StyleMap | null; // null = rule removed
}

interface ParsedRule {
  prelude: string; // selector, or the at-rule text
  start: number; // index of first char of prelude
  open: number; // index of '{'
  close: number; // index of matching '}'
  children?: ParsedRule[]; // for @media
}

/** Parse rules at one nesting level between [from, to). Handles comments and strings. */
function parseRules(css: string, from: number, to: number): ParsedRule[] {
  const rules: ParsedRule[] = [];
  let i = from;
  let preludeStart = -1;
  while (i < to) {
    const c = css[i];
    if (c === '/' && css[i + 1] === '*') { const e = css.indexOf('*/', i + 2); i = e < 0 ? to : e + 2; continue; }
    if (c === '"' || c === "'") { i = skipString(css, i); continue; }
    if (preludeStart < 0 && !/\s/.test(c)) preludeStart = i;
    if (c === ';' && preludeStart >= 0) { preludeStart = -1; i++; continue; } // @import etc.
    if (c === '{') {
      const close = matchBrace(css, i, to);
      const prelude = css.slice(preludeStart < 0 ? i : preludeStart, i).replace(/\/\*[\s\S]*?\*\//g, '').trim();
      const rule: ParsedRule = { prelude, start: preludeStart < 0 ? i : preludeStart, open: i, close };
      if (/^@media\b/i.test(prelude) || /^@supports\b/i.test(prelude)) rule.children = parseRules(css, i + 1, close);
      rules.push(rule);
      i = close + 1;
      preludeStart = -1;
      continue;
    }
    i++;
  }
  return rules;
}

function skipString(css: string, i: number): number {
  const q = css[i];
  i++;
  while (i < css.length && css[i] !== q) { if (css[i] === '\\') i++; i++; }
  return i + 1;
}

function matchBrace(css: string, open: number, to: number): number {
  let depth = 0;
  for (let i = open; i < to; i++) {
    const c = css[i];
    if (c === '/' && css[i + 1] === '*') { const e = css.indexOf('*/', i + 2); i = e < 0 ? to : e + 1; continue; }
    if (c === '"' || c === "'") { i = skipString(css, i) - 1; continue; }
    if (c === '{') depth++;
    else if (c === '}') { depth--; if (depth === 0) return i; }
  }
  return to - 1;
}

export function normSelector(s: string) {
  return s.replace(/\s+/g, ' ').replace(/\s*([,>+~])\s*/g, '$1').trim().toLowerCase();
}
export function normMedia(s: string) {
  return s.replace(/^@media/i, '').replace(/\s+/g, '').toLowerCase();
}

function findRule(css: string, selector: string, media: string): { rule: ParsedRule; mediaRule?: ParsedRule } | null {
  const top = parseRules(css, 0, css.length);
  const sel = normSelector(selector);
  const med = normMedia(media);
  let found: { rule: ParsedRule; mediaRule?: ParsedRule } | null = null;
  for (const r of top) {
    if (!med && !r.children && normSelector(r.prelude) === sel) found = { rule: r };
    if (med && r.children && /^@media/i.test(r.prelude) && normMedia(r.prelude) === med) {
      for (const c of r.children) if (normSelector(c.prelude) === sel) found = { rule: c, mediaRule: r };
    }
  }
  return found;
}

function findMedia(css: string, media: string): ParsedRule | null {
  const med = normMedia(media);
  let found: ParsedRule | null = null;
  for (const r of parseRules(css, 0, css.length)) if (r.children && /^@media/i.test(r.prelude) && normMedia(r.prelude) === med) found = r;
  return found;
}

interface Decl { prop: string; start: number; end: number; valueStart: number; valueEnd: number }

/** Declarations inside a rule body [from, to), with absolute positions. */
function parseDecls(css: string, from: number, to: number): Decl[] {
  const decls: Decl[] = [];
  let i = from;
  let segStart = from;
  let paren = 0;
  const finish = (end: number) => {
    const seg = css.slice(segStart, end);
    const colon = seg.indexOf(':');
    if (colon > 0) {
      const rawProp = seg.slice(0, colon);
      const prop = rawProp.replace(/\/\*[\s\S]*?\*\//g, '').trim().toLowerCase();
      if (prop && /^[-a-z0-9]+$/.test(prop)) {
        const lead = rawProp.length - rawProp.trimStart().length;
        let vs = segStart + colon + 1;
        while (vs < end && /\s/.test(css[vs])) vs++;
        let ve = end;
        while (ve > vs && /\s/.test(css[ve - 1])) ve--;
        decls.push({ prop, start: segStart + lead, end, valueStart: vs, valueEnd: ve });
      }
    }
  };
  while (i < to) {
    const c = css[i];
    if (c === '/' && css[i + 1] === '*') {
      const e = css.indexOf('*/', i + 2);
      const stop = e < 0 ? to : e + 2;
      if (!css.slice(segStart, i).trim()) segStart = stop; // comment before a declaration
      i = stop;
      continue;
    }
    if (c === '"' || c === "'") { i = skipString(css, i); continue; }
    if (c === '(') paren++;
    else if (c === ')') paren--;
    else if (c === ';' && paren <= 0) { finish(i); segStart = i + 1; }
    i++;
  }
  if (css.slice(segStart, to).trim()) finish(to);
  return decls;
}

function indentOf(css: string, pos: number): string {
  const lineStart = css.lastIndexOf('\n', pos - 1) + 1;
  return /^[ \t]*/.exec(css.slice(lineStart))![0];
}

function applyOne(css: string, ch: RuleChange): string {
  const before = ch.before || {};
  const after = ch.after || {};
  const found = findRule(css, ch.selector, ch.media);

  if (!found) {
    if (!ch.after || !Object.keys(after).length) return css;
    const decls = Object.entries(after);
    if (ch.media) {
      const m = findMedia(css, ch.media);
      if (m) {
        const block = `\n  ${ch.selector} {\n${decls.map(([p, v]) => `    ${p}: ${v};`).join('\n')}\n  }\n`;
        const insertAt = m.close;
        const pre = css.slice(0, insertAt).replace(/\s*$/, '');
        return pre + '\n' + block.replace(/^\n/, '') + css.slice(insertAt);
      }
      const block = `@media ${ch.media} {\n  ${ch.selector} {\n${decls.map(([p, v]) => `    ${p}: ${v};`).join('\n')}\n  }\n}\n`;
      return css.replace(/\s*$/, '') + '\n\n' + block;
    }
    const block = `${ch.selector} {\n${decls.map(([p, v]) => `  ${p}: ${v};`).join('\n')}\n}\n`;
    return css.replace(/\s*$/, '') + (css.trim() ? '\n\n' : '') + block;
  }

  const { rule } = found;
  if (ch.after === null || !Object.keys(after).length) {
    // Rule emptied/removed in Design view: remove the whole rule.
    let s = rule.start, e = rule.close + 1;
    while (e < css.length && (css[e] === ' ' || css[e] === '\t')) e++;
    if (css[e] === '\n') e++;
    while (s > 0 && (css[s - 1] === ' ' || css[s - 1] === '\t')) s--;
    return css.slice(0, s) + css.slice(e);
  }

  // Edit the changed declarations in place (work from the end so positions stay valid).
  const decls = parseDecls(css, rule.open + 1, rule.close);
  const byProp = new Map<string, Decl>();
  for (const d of decls) byProp.set(d.prop, d);
  const edits: { start: number; end: number; text: string }[] = [];
  const additions: [string, string][] = [];
  const props = new Set([...Object.keys(before), ...Object.keys(after)]);
  for (const p of props) {
    const b = before[p], a = after[p];
    if (b === a) continue;
    const d = byProp.get(p);
    if (a === undefined || a === '') {
      if (d) {
        let s = d.start, e = d.end;
        if (css[e] === ';') e++;
        while (s > rule.open + 1 && (css[s - 1] === ' ' || css[s - 1] === '\t')) s--;
        if (css[s - 1] === '\n' && css[e] === '\n') e++;
        edits.push({ start: s, end: e, text: '' });
      }
    } else if (d) {
      edits.push({ start: d.valueStart, end: d.valueEnd, text: a });
    } else {
      additions.push([p, a]);
    }
  }
  if (additions.length) {
    const ind = decls.length ? indentOf(css, decls[decls.length - 1].start) : indentOf(css, rule.start) + '  ';
    const lastEnd = decls.length ? decls[decls.length - 1].end : rule.open + 1;
    const needsSemi = decls.length && css[lastEnd] !== ';';
    let at = decls.length ? (css[lastEnd] === ';' ? lastEnd + 1 : lastEnd) : rule.open + 1;
    if (decls.length && !needsSemi) {
      // Keep a trailing comment ("color: red; /* note */") with its own line.
      const nl = css.indexOf('\n', at);
      if (nl > 0 && nl < rule.close && /^\s*\/\*[\s\S]*\*\/\s*$/.test(css.slice(at, nl))) at = nl;
    }
    const text = (needsSemi ? ';' : '') + additions.map(([p, v]) => `\n${ind}${p}: ${v};`).join('') + (decls.length ? '' : '\n' + indentOf(css, rule.start));
    edits.push({ start: at, end: at, text });
  }
  edits.sort((x, y) => y.start - x.start);
  let out = css;
  for (const e of edits) out = out.slice(0, e.start) + e.text + out.slice(e.end);
  return out;
}

export function applyRuleChanges(css: string, changes: RuleChange[]): string {
  let out = css;
  for (const ch of changes) out = applyOne(out, ch);
  return out;
}

/** Selectors (normalised) present in a stylesheet, top level and inside @media. */
export function selectorsIn(css: string): Set<string> {
  const set = new Set<string>();
  const walk = (rules: ParsedRule[], media: string) => {
    for (const r of rules) {
      if (r.children) walk(r.children, normMedia(r.prelude));
      else if (!r.prelude.startsWith('@')) set.add(media + '|' + normSelector(r.prelude));
    }
  };
  walk(parseRules(css, 0, css.length), '');
  return set;
}

/** Parse "sel { a: b; }" text into simple rules (for block CSS). */
export function simpleRules(css: string): { selector: string; style: StyleMap }[] {
  const out: { selector: string; style: StyleMap }[] = [];
  for (const r of parseRules(css, 0, css.length)) {
    if (r.children || r.prelude.startsWith('@')) continue;
    const style: StyleMap = {};
    for (const d of parseDecls(css, r.open + 1, r.close)) style[d.prop] = css.slice(d.valueStart, d.valueEnd);
    out.push({ selector: r.prelude.replace(/\s+/g, ' '), style });
  }
  return out;
}

/** Every plain rule in a stylesheet, top level and inside @media, with its media text ('' for none). */
export function allRules(css: string): { selector: string; media: string; style: StyleMap }[] {
  const out: { selector: string; media: string; style: StyleMap }[] = [];
  const walk = (rules: ParsedRule[], media: string) => {
    for (const r of rules) {
      if (r.children) { if (/^@media\b/i.test(r.prelude)) walk(r.children, r.prelude.replace(/^@media\s*/i, '').trim()); continue; }
      if (r.prelude.startsWith('@')) continue;
      const style: StyleMap = {};
      for (const d of parseDecls(css, r.open + 1, r.close)) style[d.prop] = css.slice(d.valueStart, d.valueEnd);
      out.push({ selector: r.prelude.replace(/\s+/g, ' '), media, style });
    }
  };
  walk(parseRules(css, 0, css.length), '');
  return out;
}

/** Older WebCraft saved picture resizes made in the zoomed-out Computer view inside
 *  "@media (max-width: 1280px)", so the new size was lost on wider screens (and the picture
 *  showed at full size). Move those rules back to normal rules. Returns the css unchanged if there are none. */
export function liftComputerWidthRules(css: string, width: number): string {
  const media = normMedia(`(max-width: ${width}px)`);
  const rules = allRules(css);
  const lifted = rules.filter(r => normMedia(r.media) === media);
  if (!lifted.length) return css;
  const changes: RuleChange[] = [];
  for (const r of lifted) {
    const top = rules.find(t => !t.media && normSelector(t.selector) === normSelector(r.selector));
    changes.push({ selector: r.selector, media: r.media, before: r.style, after: null });
    changes.push({ selector: r.selector, media: '', before: top ? top.style : null, after: { ...(top ? top.style : {}), ...r.style } });
  }
  const out = applyRuleChanges(css, changes);
  // Remove the @media block if it is now empty.
  return out.replace(new RegExp(`\\n*@media\\s*\\(\\s*max-width\\s*:\\s*${width}px\\s*\\)\\s*\\{\\s*\\}[ \\t]*\\n?`, 'gi'), '\n');
}

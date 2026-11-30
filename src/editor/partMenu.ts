// The right-click menu for parts of the page (Design view and the Page parts list).
// This file catches the right-click / Shift+F10 / menu key and says where to open the menu;
// ui/PartMenu.tsx draws it. The browser's own menu is only replaced inside the Design canvas
// and the Page parts list (and not while the student is typing text on the page).

import type { Component, Editor } from 'grapesjs';
import { ctl } from './controller';

export interface MenuRequest { x: number; y: number; from: 'canvas' | 'layers'; returnFocus: () => void }

let request: MenuRequest | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach(fn => fn());

export const partMenu = {
  get request() { return request; },
  subscribe(fn: () => void) { listeners.add(fn); return () => { listeners.delete(fn); }; },
  open(r: MenuRequest) { request = r; emit(); },
  close(refocus = false) {
    if (!request) return;
    const r = request;
    request = null;
    emit();
    if (refocus) r.returnFocus();
  },
};

/** The part a canvas element belongs to (GrapesJS keeps its view on the element). */
function partFromElement(el: Element | null): Component | undefined {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  for (let n: any = el; n; n = n.parentNode) if (n.__gjsv?.model) return n.__gjsv.model as Component;
  return undefined;
}

const isMenuKey = (e: KeyboardEvent) => e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10');

export function installPartMenu(editor: Editor, layersEl: HTMLElement) {
  const frameRect = () => editor.Canvas.getFrameEl()?.getBoundingClientRect() ?? new DOMRect();
  const focusCanvas = () => { editor.Canvas.getFrameEl()?.focus(); editor.Canvas.getWindow()?.focus(); };

  /** Open the menu next to the selected part (keyboard). */
  const openAtSelected = (from: MenuRequest['from'], returnFocus: () => void) => {
    const fr = frameRect();
    const r = ctl.selected?.getEl()?.getBoundingClientRect();
    let x = fr.left + 16, y = fr.top + 16;
    if (from === 'layers') {
      const row = (document.activeElement?.closest('.gjs-layer') || layersEl.querySelector('.gjs-layer.gjs-selected')) as HTMLElement | null;
      const rr = row?.getBoundingClientRect();
      if (rr) { x = rr.left + 24; y = rr.bottom; }
    } else if (r && ctl.selected !== editor.getWrapper()) {
      x = fr.left + Math.min(Math.max(r.left, 0), fr.width - 20) + 8;
      y = fr.top + Math.min(Math.max(r.bottom, 0), fr.height - 20) + 4;
    }
    partMenu.open({ x, y, from, returnFocus });
  };

  // ----- Design canvas (inside the iframe) -----
  const hooked = new WeakSet<Document>();
  const hookFrame = () => {
    const doc = editor.Canvas.getDocument();
    if (!doc || hooked.has(doc)) return;
    hooked.add(doc);
    doc.addEventListener('contextmenu', (e) => {
      if ((editor as unknown as { getEditing: () => unknown }).getEditing()) return; // typing text: keep the browser's menu (spelling etc.)
      e.preventDefault();
      const part = partFromElement(e.target as Element);
      if (part && part !== editor.getWrapper()) editor.select(part);
      const fr = frameRect();
      partMenu.open({ x: fr.left + e.clientX, y: fr.top + e.clientY, from: 'canvas', returnFocus: focusCanvas });
    });
    doc.addEventListener('keydown', (e) => {
      if (!isMenuKey(e) || (editor as unknown as { getEditing: () => unknown }).getEditing()) return;
      e.preventDefault();
      openAtSelected('canvas', focusCanvas);
    });
    doc.addEventListener('pointerdown', () => partMenu.close(), true);
    doc.addEventListener('wheel', () => partMenu.close(), { passive: true });
  };
  editor.on('load canvas:frame:load:body', hookFrame);
  hookFrame();

  // ----- Page parts list (More tools) -----
  layersEl.addEventListener('contextmenu', (e) => {
    const row = (e.target as Element).closest('[data-toggle-select]') as HTMLElement | null;
    if (!row) return;
    e.preventDefault();
    row.click(); // selects that part, the same as a normal click on the row
    const layerRow = row.closest('.gjs-layer') as HTMLElement | null;
    partMenu.open({ x: e.clientX, y: e.clientY, from: 'layers', returnFocus: () => (layerRow?.querySelector('[data-toggle-select]') as HTMLElement | null)?.focus() });
  });
  layersEl.addEventListener('keydown', (e) => {
    const row = (e.target as Element).closest?.('[data-toggle-select]') as HTMLElement | null;
    if ((e.key === 'Enter' || e.key === ' ') && row && e.target === row) { e.preventDefault(); row.click(); return; }
    if (!isMenuKey(e)) return;
    e.preventDefault();
    if (row) row.click();
    const active = document.activeElement as HTMLElement | null;
    openAtSelected('layers', () => active?.focus());
  });
  // Let keyboard users reach each row of the list with Tab.
  const tabbable = () => layersEl.querySelectorAll<HTMLElement>('[data-toggle-select]:not([tabindex])').forEach(r => r.setAttribute('tabindex', '0'));
  new MutationObserver(tabbable).observe(layersEl, { childList: true, subtree: true });
  tabbable();
}

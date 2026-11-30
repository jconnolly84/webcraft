// The right-click menu for a part of the page: Copy, Paste, Duplicate, Delete, Select the part around it.
// Opened by editor/partMenu.ts. Keyboard: arrows move, Enter/Space choose, Esc or Tab close.

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ctl } from '../editor/controller';
import { partMenu } from '../editor/partMenu';
import { clipboard, copySelected, pasteClipboard, duplicateSelected } from '../editor/clipboard';
import { Icon } from './icons';

interface Item { id: string; label: string; icon: string; keys?: string; title: string; disabled: boolean; run: () => void }

export function PartMenu() {
  const [, setTick] = useState(0);
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  useEffect(() => partMenu.subscribe(() => setTick(t => t + 1)), []);
  useEffect(() => clipboard.subscribe(() => setTick(t => t + 1)), []);
  const req = partMenu.request;

  // Keep the menu on screen.
  useLayoutEffect(() => {
    if (!req || !ref.current) { setPos(null); return; }
    const r = ref.current.getBoundingClientRect();
    const left = Math.max(4, Math.min(req.x, window.innerWidth - r.width - 4));
    const top = req.y + r.height > window.innerHeight - 4 ? Math.max(4, req.y - r.height) : req.y;
    setPos({ left, top });
  }, [req]);

  // Focus the first item that can be used.
  useEffect(() => {
    if (!req || !pos) return;
    (ref.current?.querySelector('[role="menuitem"]:not(:disabled)') as HTMLElement | null)?.focus();
  }, [req, pos]);

  // Close on a click anywhere else, or when the window changes size.
  useEffect(() => {
    if (!req) return;
    const away = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) partMenu.close(); };
    const resize = () => partMenu.close();
    document.addEventListener('pointerdown', away, true);
    window.addEventListener('resize', resize);
    window.addEventListener('blur', resize);
    return () => { document.removeEventListener('pointerdown', away, true); window.removeEventListener('resize', resize); window.removeEventListener('blur', resize); };
  }, [req]);

  if (!req) return null;
  const editor = ctl.editor;
  const sel = ctl.selected;
  const wrapper = editor?.getWrapper();
  const hasPart = Boolean(sel && sel !== wrapper);
  const parent = hasPart ? sel!.parent() : undefined;
  const say = (m: string) => ctl.onNotice?.(m);
  const clip = clipboard.clip;

  const items: (Item | 'sep')[] = [
    { id: 'copy', label: 'Copy', icon: 'copy', keys: 'Ctrl+C', title: 'Copy this part with its styles, then paste it on any page', disabled: !hasPart, run: () => say(copySelected()) },
    { id: 'paste', label: hasPart ? 'Paste after this part' : 'Paste', icon: 'paste', keys: 'Ctrl+V', title: clip ? `Paste “${clip.label}” (copied from ${clip.from})` : 'Copy a part first, then you can paste it', disabled: !clip, run: () => say(pasteClipboard()) },
    { id: 'duplicate', label: 'Duplicate', icon: 'duplicate', title: 'Make a copy of this part just after it', disabled: !hasPart, run: () => say(duplicateSelected()) },
    { id: 'delete', label: 'Delete', icon: 'trash', keys: 'Delete', title: 'Delete this part (you can Undo)', disabled: !hasPart || sel!.get('removable') === false, run: () => {
      const name = ctl.friendlyName(sel!);
      editor?.runCommand('core:component-delete');
      ctl.designToCode();
      say(`Deleted: ${name}. Press Undo (Ctrl+Z) to bring it back.`);
    } },
    'sep',
    { id: 'parent', label: 'Select parent (the part around it)', icon: 'parent', title: parent && parent !== wrapper ? `Select ${ctl.friendlyName(parent)}` : 'This part is not inside another part', disabled: !parent || parent === wrapper, run: () => { editor?.select(parent!); parent!.getEl()?.scrollIntoView({ block: 'nearest' }); } },
  ];

  const choose = (it: Item) => {
    if (it.disabled) return;
    partMenu.close(true);
    it.run();
  };

  const onKey = (e: React.KeyboardEvent) => {
    const all = [...(ref.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not(:disabled)') || [])];
    const i = all.indexOf(document.activeElement as HTMLButtonElement);
    if (e.key === 'ArrowDown') { e.preventDefault(); all[(i + 1) % all.length]?.focus(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); all[(i - 1 + all.length) % all.length]?.focus(); }
    else if (e.key === 'Home') { e.preventDefault(); all[0]?.focus(); }
    else if (e.key === 'End') { e.preventDefault(); all[all.length - 1]?.focus(); }
    else if (e.key === 'Escape' || e.key === 'Tab' || e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) { e.preventDefault(); partMenu.close(true); }
  };

  return (
    <div ref={ref} className="part-menu" role="menu" aria-labelledby="part-menu-title" onKeyDown={onKey} onContextMenu={e => e.preventDefault()}
      style={pos ? { left: pos.left, top: pos.top } : { left: req.x, top: req.y, visibility: 'hidden' }}>
      <div id="part-menu-title" className="part-menu-title">{hasPart ? ctl.friendlyName(sel!) : 'The whole page'}</div>
      {items.map((it, n) => it === 'sep' ? <hr key={'sep' + n} /> : (
        <button key={it.id} type="button" role="menuitem" data-item={it.id} disabled={it.disabled} title={it.title} onClick={() => choose(it)}>
          <Icon name={it.icon} size={18} /><span className="pm-label">{it.label}</span>{it.keys && <kbd>{it.keys}</kbd>}
        </button>
      ))}
    </div>
  );
}

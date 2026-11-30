// Friendly in-app dialogs (instead of the browser's plain confirm/prompt boxes).
import { useEffect, useRef, useState, type ReactNode } from 'react';

interface DialogReq {
  title: string;
  message?: ReactNode;
  input?: { label: string; value: string; placeholder?: string };
  ok: string;
  cancel?: string | null;
  danger?: boolean;
  resolve: (v: string | boolean | null) => void;
}

let push: ((d: DialogReq) => void) | null = null;

export function confirmDialog(title: string, message: ReactNode, ok = 'OK', opts: { cancel?: string | null; danger?: boolean } = {}): Promise<boolean> {
  return new Promise(resolve => {
    if (!push) { resolve(window.confirm(title + '\n\n' + (typeof message === 'string' ? message : ''))); return; }
    push({ title, message, ok, cancel: opts.cancel === undefined ? 'Cancel' : opts.cancel, danger: opts.danger, resolve: v => resolve(Boolean(v)) });
  });
}

export function alertDialog(title: string, message: ReactNode): Promise<void> {
  return confirmDialog(title, message, 'OK', { cancel: null }).then(() => undefined);
}

export function promptDialog(title: string, label: string, value = '', message?: ReactNode, ok = 'OK'): Promise<string | null> {
  return new Promise(resolve => {
    if (!push) { resolve(window.prompt(title, value)); return; }
    push({ title, message, input: { label, value }, ok, cancel: 'Cancel', resolve: v => resolve(typeof v === 'string' ? v : null) });
  });
}

export function DialogHost() {
  const [queue, setQueue] = useState<DialogReq[]>([]);
  const [value, setValue] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  const okRef = useRef<HTMLButtonElement>(null);
  useEffect(() => { push = (d) => setQueue(q => [...q, d]); return () => { push = null; }; }, []);
  const cur = queue[0];
  useEffect(() => {
    if (!cur) return;
    setValue(cur.input?.value ?? '');
    window.setTimeout(() => { if (cur.input) { inputRef.current?.focus(); inputRef.current?.select(); } else okRef.current?.focus(); }, 0);
  }, [cur]);
  if (!cur) return null;
  const close = (v: string | boolean | null) => { cur.resolve(v); setQueue(q => q.slice(1)); };
  return (
    <div className="modal-backdrop" role="presentation" onKeyDown={e => { if (e.key === 'Escape' && cur.cancel !== null) close(cur.input ? null : false); }}>
      <form className="modal dialog" role="dialog" aria-modal="true" aria-labelledby="dlg-title"
        onSubmit={e => { e.preventDefault(); close(cur.input ? value : true); }}>
        <h2 id="dlg-title">{cur.title}</h2>
        {cur.message && <div className="dialog-msg">{cur.message}</div>}
        {cur.input && (
          <label className="field">
            <span>{cur.input.label}</span>
            <input ref={inputRef} value={value} onChange={e => setValue(e.target.value)} placeholder={cur.input.placeholder} />
          </label>
        )}
        <div className="dialog-actions">
          {cur.cancel !== null && <button type="button" className="btn-plain" onClick={() => close(cur.input ? null : false)}>{cur.cancel || 'Cancel'}</button>}
          <button ref={okRef} type="submit" className={cur.danger ? 'btn-danger' : 'btn-primary'}>{cur.ok}</button>
        </div>
      </form>
    </div>
  );
}

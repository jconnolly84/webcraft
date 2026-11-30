import { useEffect, useMemo, useRef, useState } from 'react';
import CodeMirror, { type ReactCodeMirrorRef } from '@uiw/react-codemirror';
import { html } from '@codemirror/lang-html';
import { css } from '@codemirror/lang-css';
import { javascript } from '@codemirror/lang-javascript';
import { oneDark } from '@codemirror/theme-one-dark';
import { EditorView, keymap } from '@codemirror/view';
import { undo, redo } from '@codemirror/commands';
import { site } from '../lib/site';
import { isHtml, isCss, isJs, isImage, isText, isAudio, isVideo, basename, relativePath } from '../lib/paths';
import { SITE_BASE } from '../editor/controller';
import { ctl } from '../editor/controller';
import { Icon } from './icons';

/** The CodeMirror view in use, so the top-bar Undo/Redo can reach it. */
export const codeView: { current: EditorView | null } = { current: null };
export function codeUndo() { if (codeView.current) undo(codeView.current); }
export function codeRedo() { if (codeView.current) redo(codeView.current); }

interface Props {
  files: string[];
  active: string | null;
  setActive: (p: string) => void;
  onClose: (p: string) => void;
  version: number;
  wrap: boolean;
  onFocus: () => void;
}

function Preview({ path }: { path: string }) {
  const [url, setUrl] = useState('');
  useEffect(() => {
    const d = site.read(path);
    if (d === undefined) return;
    const blob = typeof d === 'string' ? new Blob([d], { type: 'image/svg+xml' }) : d;
    const u = URL.createObjectURL(blob);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [path]);
  return <div className="image-preview"><img src={url} alt={`Preview of ${path}`} /><p>{path}</p></div>;
}

/** Sound/video files: play them (served by the service worker, so seeking works) and show the HTML to use. */
function MediaPreview({ path }: { path: string }) {
  const src = SITE_BASE + path.split('/').map(encodeURIComponent).join('/');
  const tag = isAudio(path) ? 'audio' : 'video';
  const page = ctl.pagePath;
  const code = `<${tag} controls src="${page ? relativePath(page, path) : path}"></${tag}>`;
  return (
    <div className="image-preview media-preview">
      {tag === 'audio' ? <audio controls src={src} /> : <video controls src={src} style={{ maxWidth: '100%', maxHeight: '60vh' }} />}
      <p>{path}</p>
      <p className="hint">To put it on {page || 'a page'}, use “{tag === 'audio' ? 'Audio' : 'Video file'}” in Add, or this HTML:</p>
      <code>{code}</code>
    </div>
  );
}

export function CodePane({ files, active, setActive, onClose, version, wrap, onFocus }: Props) {
  const ref = useRef<ReactCodeMirrorRef>(null);
  const path = active && site.has(active) ? active : null;
  const value = path ? site.readText(path) ?? '' : '';
  const exts = useMemo(() => {
    const list = [] as ReturnType<typeof html>[];
    if (path && isHtml(path)) list.push(html());
    else if (path && isCss(path)) list.push(css());
    else if (path && isJs(path)) list.push(javascript());
    const more = [keymap.of([{ key: 'Mod-Enter', run: () => { ctl.codeToDesign(); return true; } }])];
    if (wrap) more.push(EditorView.lineWrapping as never);
    return [...list, ...more];
  }, [path, wrap]);

  useEffect(() => { codeView.current = ref.current?.view ?? null; });

  return (
    <section className="code-pane" aria-label="Code" onFocusCapture={onFocus}>
      <div className="code-tabs" role="tablist">
        {files.filter(f => site.has(f)).map(f => (
          <div key={f} className={'code-tab' + (f === path ? ' active' : '')}>
            <button type="button" role="tab" aria-selected={f === path} onClick={() => setActive(f)} title={f}>{basename(f)}</button>
            <button type="button" className="code-tab-close" onClick={() => onClose(f)} aria-label={`Close ${f}`} title="Close this tab"><Icon name="close" size={13} /></button>
          </div>
        ))}
        <span className="spacer" />
        <button type="button" className="btn-small" onClick={() => ctl.codeToDesign()} title="Update Design view with your code now (Ctrl+Enter). It also updates by itself when you stop typing.">
          <Icon name="sync" size={15} /> Sync to Design
        </button>
      </div>
      {!path && <div className="code-empty">Open a file from “My site” to see its code.</div>}
      {path && isImage(path) && !isText(path) && <Preview path={path} />}
      {path && isText(path) && (
        <CodeMirror
          key={path}
          ref={ref}
          value={value}
          height="100%"
          theme={oneDark}
          extensions={exts}
          data-version={version}
          basicSetup={{ foldGutter: true, highlightActiveLine: true }}
          onChange={(v) => { site.write(path, v); ctl.codeEdited(path); }}
          onCreateEditor={(view) => { codeView.current = view; }}
        />
      )}
      {path && (isAudio(path) || isVideo(path)) && <MediaPreview key={path} path={path} />}
      {path && !isText(path) && !isImage(path) && !isAudio(path) && !isVideo(path) && <div className="code-empty">This file can't be shown as code.</div>}
    </section>
  );
}

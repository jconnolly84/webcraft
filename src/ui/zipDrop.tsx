// Drag and drop a .zip onto the welcome card or the My site panel to open it
// (the same as "Open a .zip", including the "Replace the site?" question).
import { useRef, useState, type DragEvent } from 'react';

const hasFiles = (e: DragEvent) => Array.from(e.dataTransfer?.types || []).includes('Files');

/** Props for an element that accepts a dropped .zip, plus whether a file is over it now. */
export function useZipDrop(onFiles: ((files: File[]) => void) | undefined) {
  const [over, setOver] = useState(false);
  const depth = useRef(0);
  if (!onFiles) return { over: false, dropProps: {} };
  const dropProps = {
    'data-zip-drop': '',
    onDragEnter: (e: DragEvent) => { if (!hasFiles(e)) return; e.preventDefault(); depth.current++; setOver(true); },
    onDragOver: (e: DragEvent) => { if (!hasFiles(e)) return; e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; },
    onDragLeave: (e: DragEvent) => { if (!hasFiles(e)) return; depth.current = Math.max(0, depth.current - 1); if (!depth.current) setOver(false); },
    onDrop: (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      depth.current = 0;
      setOver(false);
      const files = Array.from(e.dataTransfer.files || []);
      if (files.length) onFiles(files);
    },
  };
  return { over, dropProps };
}

export function DropHint({ show }: { show: boolean }) {
  return show ? <div className="zip-drop-hint" aria-hidden="true"><span>Drop your .zip here to open it</span></div> : null;
}

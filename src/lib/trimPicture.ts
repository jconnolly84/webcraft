// "Trim the empty edges": pictures made in design apps are often huge, with a wide empty border
// around the logo. Cut the border off (plain colour or see-through) and make the picture a sensible
// size for a web page. The result is saved as a new file next to the original.

import { site } from './site';
import { basename, dirname } from './paths';

/** Longest side of the trimmed picture, in pixels. Big enough for a full-width banner. */
export const MAX_SIDE = 1200;

export interface TrimResult {
  path: string; // the new file ('' when nothing needed doing)
  before: { w: number; h: number; bytes: number };
  after: { w: number; h: number; bytes: number };
}

const TRIMMABLE = /\.(png|jpe?g|webp)$/i;
export const canTrim = (path: string) => TRIMMABLE.test(path);

/** The box around everything that isn't the border colour (or see-through), or null if it is all border. */
function contentBox(img: ImageData): { x: number; y: number; w: number; h: number } | null {
  const { width: w, height: h, data } = img;
  const at = (x: number, y: number) => (y * w + x) * 4;
  const corners = [at(0, 0), at(w - 1, 0), at(0, h - 1), at(w - 1, h - 1)];
  const clear = corners.filter(i => data[i + 3] < 20).length >= 3;
  // The border colour: the colour most of the corners share (JPEG pictures are a little noisy).
  const near = (i: number, j: number) => Math.abs(data[i] - data[j]) + Math.abs(data[i + 1] - data[j + 1]) + Math.abs(data[i + 2] - data[j + 2]) < 60;
  const bg = corners.reduce((best, i) => (corners.filter(j => near(i, j)).length > corners.filter(j => near(best, j)).length ? i : best), corners[0]);
  const [br, bgG, bb] = [data[bg], data[bg + 1], data[bg + 2]];
  const isContent = (i: number) => clear
    ? data[i + 3] >= 20
    : data[i + 3] >= 20 && Math.max(Math.abs(data[i] - br), Math.abs(data[i + 1] - bgG), Math.abs(data[i + 2] - bb)) > 40;
  // A row or column counts once it has a few content pixels, so a stray speck doesn't stop the trim.
  const rowNeed = Math.max(1, Math.floor(w * 0.002)), colNeed = Math.max(1, Math.floor(h * 0.002));
  const rows = new Uint32Array(h), cols = new Uint32Array(w);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (isContent(at(x, y))) { rows[y]++; cols[x]++; }
  let top = 0; while (top < h && rows[top] < rowNeed) top++;
  if (top === h) return null;
  let bottom = h - 1; while (bottom > top && rows[bottom] < rowNeed) bottom--;
  let left = 0; while (left < w && cols[left] < colNeed) left++;
  let right = w - 1; while (right > left && cols[right] < colNeed) right--;
  // Keep a thin margin so the edges of the logo aren't cut too tight.
  const pad = Math.round(Math.max(right - left, bottom - top) * 0.02) + 2;
  left = Math.max(0, left - pad); top = Math.max(0, top - pad);
  right = Math.min(w - 1, right + pad); bottom = Math.min(h - 1, bottom + pad);
  return { x: left, y: top, w: right - left + 1, h: bottom - top + 1 };
}

function freeName(path: string, ext: string): string {
  const dir = dirname(path);
  const stem = basename(path).replace(/\.[^.]+$/, '').replace(/-trimmed(-\d+)?$/, '');
  const at = (n: number) => `${dir ? dir + '/' : ''}${stem}-trimmed${n > 1 ? '-' + n : ''}.${ext}`;
  let n = 1;
  while (site.has(at(n))) n++;
  return at(n);
}

/** Trim the picture at `path` and save the result as a new file. */
export async function trimPicture(path: string): Promise<TrimResult> {
  const data = site.read(path);
  if (!(data instanceof Blob)) throw new Error('WebCraft can only trim PNG, JPG and WebP pictures.');
  const bmp = await createImageBitmap(data);
  const w = bmp.width, h = bmp.height;
  const src = document.createElement('canvas');
  src.width = w; src.height = h;
  const g = src.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(bmp, 0, 0);
  bmp.close();
  const box = contentBox(g.getImageData(0, 0, w, h)) || { x: 0, y: 0, w, h };
  const scale = Math.min(1, MAX_SIDE / Math.max(box.w, box.h));
  const before = { w, h, bytes: data.size };
  const trims = box.w * box.h < w * h * 0.95;
  if (!trims && scale === 1) return { path: '', before, after: before };
  const out = document.createElement('canvas');
  out.width = Math.max(1, Math.round(box.w * scale)); out.height = Math.max(1, Math.round(box.h * scale));
  const o = out.getContext('2d')!;
  o.imageSmoothingQuality = 'high';
  o.drawImage(src, box.x, box.y, box.w, box.h, 0, 0, out.width, out.height);
  const jpeg = /\.jpe?g$/i.test(path);
  const blob = await new Promise<Blob | null>(r => out.toBlob(r, jpeg ? 'image/jpeg' : 'image/png', 0.9));
  if (!blob) throw new Error('The picture could not be saved.');
  const next = freeName(path, jpeg ? 'jpg' : 'png');
  site.write(next, blob);
  return { path: next, before, after: { w: out.width, h: out.height, bytes: blob.size } };
}

export function sizeText(bytes: number): string {
  return bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

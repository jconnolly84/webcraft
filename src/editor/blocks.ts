// The "Add" panel: a short list of chunky, beginner-friendly blocks.
// Each block uses tidy class names; any CSS a block needs is added to the site's
// stylesheet the first time it is dropped (only if that rule is missing).

import type { Editor } from 'grapesjs';
import { BLOCK_CSS } from '../lib/templates';
import { simpleRules } from '../lib/cssPatch';
import { MAP_BLOCK_HTML, MAP_CSS, GALLERY_HTML, GALLERY_CSS } from '../lib/map';

const ic = (body: string) => `<svg viewBox="0 0 48 48" width="40" height="40" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;

function cssFor(...selectors: string[]): string {
  return simpleRules(BLOCK_CSS)
    .filter(r => selectors.some(s => r.selector === s || r.selector.startsWith(s + ' ') || r.selector.startsWith(s + ':') || r.selector.startsWith(s + ',')))
    .map(r => `${r.selector} {${Object.entries(r.style).map(([p, v]) => ` ${p}: ${v};`).join('')} }`)
    .join('\n');
}

export const SIMPLE_BLOCKS = ['wc-heading', 'wc-text', 'wc-image', 'wc-button', 'wc-nav', 'wc-logo-title', 'wc-two', 'wc-three', 'wc-card', 'wc-audio', 'wc-video-file', 'wc-video', 'wc-map', 'wc-gallery', 'wc-form', 'wc-ai', 'wc-divider', 'wc-footer'];

/** "Logo and title": the logo with the site name and a short line next to it, lined up in the middle.
 *  The logo's size is on .site-logo alone, so resizing the logo (or Style > Width) changes it. */
const LOGO_TITLE_HTML = '<div class="logo-title"><img class="site-logo" alt="Logo"><div class="logo-words"><h1>My website</h1><p>A short line about your site</p></div></div>';
const LOGO_TITLE_CSS = `.logo-title { display: flex; flex-wrap: wrap; align-items: center; gap: 20px; padding: 16px; }
.site-logo { width: 100px; height: auto; }
.logo-words h1 { margin: 0; }
.logo-words p { margin: 4px 0 0; }`;

/** CSS added (only if missing) the first time a sound or video player is added. */
const MEDIA_CSS = `audio { display: block; width: 100%; max-width: 480px; }
video { display: block; max-width: 100%; height: auto; }
.media { margin: 16px 0; }
.media figcaption { font-size: 0.9em; color: #555555; margin-top: 6px; }`;

/** <audio> and <video> files (not YouTube) are their own simple parts: the browser's own
 *  player with controls, so they play and seek in Design view too. */
export function registerMediaTypes(editor: Editor) {
  const dc = editor.Components;
  // The space a line break between two tags makes in a browser (see keepSpaces in controller.ts).
  dc.addType('wc-space', {
    extend: 'textnode',
    isComponent: (el: HTMLElement) => (el.tagName === 'WC-SPACE' ? { type: 'wc-space', content: ' ' } : false),
    model: { defaults: { content: ' ', layerable: false, selectable: false, hoverable: false, draggable: false, copyable: false } },
  });
  const media = (type: string, tag: 'audio' | 'video') => dc.addType(type, {
    isComponent: (el: HTMLElement) => (el.tagName === tag.toUpperCase() ? { type } : false),
    model: { defaults: { tagName: tag, droppable: false, attributes: { controls: true }, traits: [] } },
  });
  media('wc-audio', 'audio');
  media('wc-video-file', 'video');
}

export function navBlockHtml(links: { label: string; href: string }[]): string {
  const items = links.length ? links : [{ label: 'Home', href: 'index.html' }];
  return `<nav class="site-nav">${items.map(l => `<a href="${l.href}">${l.label}</a>`).join('')}</nav>`;
}

export function registerBlocks(editor: Editor) {
  const bm = editor.Blocks;
  const cat = 'Add';
  const add = (id: string, label: string, media: string, content: unknown, wcCss = '', extra: Record<string, unknown> = {}) =>
    bm.add(id, { label, media: ic(media), category: cat, content, wcCss, attributes: { title: extra.title as string || `Drag “${label}” onto your page, or click to add it` }, ...extra } as any); // eslint-disable-line @typescript-eslint/no-explicit-any

  add('wc-heading', 'Heading', '<path d="M12 10v28M36 10v28M12 24h24"/>', '<h2>A new heading</h2>');
  add('wc-text', 'Paragraph', '<path d="M8 12h32M8 20h32M8 28h32M8 36h20"/>', '<p>Type your text here. Double-click to edit it.</p>');
  add('wc-image', 'Image', '<rect x="6" y="9" width="36" height="30" rx="3"/><circle cx="17" cy="19" r="4"/><path d="M6 34l11-10 9 8 6-5 10 9"/>', { type: 'image', style: {}, attributes: { alt: '' } });
  add('wc-button', 'Button / link', '<rect x="5" y="15" width="38" height="18" rx="9"/><path d="M17 24h14"/>', '<a class="btn" href="#">Click me</a>', cssFor('.btn'));
  add('wc-nav', 'Navigation bar', '<rect x="5" y="14" width="38" height="20" rx="3"/><path d="M11 24h6M21 24h6M31 24h6"/>', navBlockHtml([]), cssFor('.site-nav'));
  add('wc-logo-title', 'Logo and title', '<circle cx="13" cy="24" r="8"/><path d="M26 19h16M26 28h11"/>', LOGO_TITLE_HTML, LOGO_TITLE_CSS,
    { title: 'Drag “Logo and title” onto your page: your logo with your site name next to it, lined up in the middle' });
  add('wc-two', 'Two columns', '<rect x="5" y="10" width="17" height="28" rx="2"/><rect x="26" y="10" width="17" height="28" rx="2"/>',
    '<div class="row"><div class="col"><p>Left column</p></div><div class="col"><p>Right column</p></div></div>', cssFor('.row', '.col'));
  add('wc-three', 'Three columns', '<rect x="4" y="10" width="11" height="28" rx="2"/><rect x="18.5" y="10" width="11" height="28" rx="2"/><rect x="33" y="10" width="11" height="28" rx="2"/>',
    '<div class="row"><div class="col"><p>Column one</p></div><div class="col"><p>Column two</p></div><div class="col"><p>Column three</p></div></div>', cssFor('.row', '.col'));
  add('wc-card', 'Card', '<rect x="8" y="6" width="32" height="36" rx="4"/><path d="M14 16h20M14 24h20M14 32h12"/>',
    '<div class="card"><h3>Card title</h3><p>Some text about this.</p></div>', cssFor('.card'));
  add('wc-audio', 'Audio', '<path d="M8 19h7l10-8v26l-10-8H8z"/><path d="M32 17a9 9 0 0 1 0 14M37 12a16 16 0 0 1 0 24"/>',
    { type: 'wc-audio' }, MEDIA_CSS, { title: 'Add a sound player (MP3, WAV or OGG). Drag it onto your page or click to add it' });
  add('wc-video-file', 'Video file', '<rect x="5" y="10" width="38" height="28" rx="3"/><path d="M5 17h38M5 31h38M12 10v7M20 10v7M28 10v7M36 10v7M12 31v7M20 31v7M28 31v7M36 31v7"/>',
    { type: 'wc-video-file' }, MEDIA_CSS, { title: 'Add a video player for your own MP4 or WebM video. Drag it onto your page or click to add it' });
  add('wc-video', 'Video (YouTube)', '<rect x="5" y="10" width="38" height="28" rx="6"/><path d="M20 18l10 6-10 6z" fill="currentColor"/>',
    '<div class="video-wrap"><iframe src="https://www.youtube-nocookie.com/embed/VIDEO_ID" title="Video" referrerpolicy="strict-origin-when-cross-origin" allowfullscreen></iframe></div>', cssFor('.video-wrap'),
    { title: 'Drag onto your page, then paste a YouTube link in Style', wcRuntime: true });
  add('wc-map', 'Map', '<path d="M24 42s13-12 13-23a13 13 0 0 0-26 0c0 11 13 23 13 23z"/><circle cx="24" cy="19" r="5"/>',
    MAP_BLOCK_HTML, MAP_CSS, { title: 'Add a map. Then type a postcode in Style to show your place' });
  add('wc-gallery', 'Gallery', '<rect x="5" y="8" width="16" height="14" rx="2"/><rect x="27" y="8" width="16" height="14" rx="2"/><rect x="5" y="27" width="16" height="14" rx="2"/><rect x="27" y="27" width="16" height="14" rx="2"/>',
    GALLERY_HTML, GALLERY_CSS, { title: 'Add a gallery: a grid of pictures that open big when clicked', wcRuntime: true });
  add('wc-ai', 'Add code (from AI)', '<path d="M17 14l-9 10 9 10M31 14l9 10-9 10"/><path d="M26 10l-4 28"/>',
    '<div class="wc-ai"><p>Code from AI goes here.</p></div>', '', { title: 'Paste code an AI made for you (for example a quiz). WebCraft tidies it so it works inside your page' });
  add('wc-form', 'Form', '<rect x="8" y="8" width="32" height="8" rx="2"/><rect x="8" y="20" width="32" height="8" rx="2"/><rect x="8" y="32" width="14" height="8" rx="4"/>',
    '<form class="contact-form"><label for="your-name">Your name</label><input id="your-name" name="name" type="text"><label for="your-email">Your email</label><input id="your-email" name="email" type="email"><label for="your-message">Message</label><textarea id="your-message" name="message" rows="4"></textarea><button class="btn" type="submit">Send</button></form>',
    cssFor('.contact-form', '.btn'));
  add('wc-divider', 'Divider', '<path d="M6 24h36"/>', '<hr class="divider">', cssFor('.divider'));
  add('wc-footer', 'Footer', '<rect x="5" y="28" width="38" height="12" rx="2"/><path d="M5 10h38"/>', '<footer class="site-footer"><p>&copy; 2026 My Website</p></footer>', cssFor('.site-footer'));
}

// A small helper script that WebCraft writes into the student's site (js/webcraft.js) when a
// part needs it. Plain JavaScript, no libraries, works offline and when the site is opened
// straight from a folder (file://).
//  - YouTube: YouTube refuses to play inside a page opened from a folder, so there the video
//    becomes its picture with a play button that opens the video on YouTube in a new tab.
//  - Gallery: click a picture to see it big, with Back / Next, Esc or the cross to close.

export const RUNTIME_PATH = 'js/webcraft.js';
export const RUNTIME_VERSION = 'webcraft-helpers v1';

export const RUNTIME_JS = `/* ${RUNTIME_VERSION}. Made by WebCraft: plays YouTube videos when this site is opened from a folder,
   and shows gallery pictures big when clicked. You can leave this file as it is. */
(function () {
  function ready(fn) { if (document.readyState !== 'loading') fn(); else document.addEventListener('DOMContentLoaded', fn); }
  function css(el, s) { el.setAttribute('style', s); return el; }

  function youtubeLinks() {
    if (location.protocol !== 'file:') return; // online, videos play in the page
    document.querySelectorAll('iframe[src*="youtube"]').forEach(function (f) {
      var m = /embed\\/([\\w-]{11})/.exec(f.getAttribute('src') || '');
      if (!m) return;
      var a = css(document.createElement('a'), 'position:absolute;inset:0;display:block;background:#000;overflow:hidden;color:#fff;text-decoration:none');
      a.href = 'https://www.youtube.com/watch?v=' + m[1]; a.target = '_blank'; a.rel = 'noopener';
      a.setAttribute('aria-label', (f.getAttribute('title') || 'Video') + ' (opens on YouTube)');
      var img = css(document.createElement('img'), 'width:100%;height:100%;object-fit:cover;opacity:.85');
      img.src = 'https://img.youtube.com/vi/' + m[1] + '/hqdefault.jpg'; img.alt = '';
      var play = css(document.createElement('span'), 'position:absolute;left:50%;top:50%;width:76px;height:54px;margin:-27px 0 0 -38px;border-radius:14px;background:#e62117;box-shadow:0 4px 14px rgba(0,0,0,.4)');
      var tri = css(document.createElement('span'), 'position:absolute;left:31px;top:15px;border-style:solid;border-width:12px 0 12px 20px;border-color:transparent transparent transparent #fff');
      play.appendChild(tri);
      var note = css(document.createElement('span'), 'position:absolute;left:0;right:0;bottom:0;padding:8px 12px;background:rgba(0,0,0,.65);font:600 15px/1.3 system-ui,sans-serif');
      note.textContent = 'Watch on YouTube (opens in a new tab)';
      a.appendChild(img); a.appendChild(play); a.appendChild(note);
      var box = f.parentNode;
      if (box && getComputedStyle(box).position === 'static') box.style.position = 'relative';
      if (box && !box.offsetHeight) box.style.aspectRatio = '16 / 9';
      f.replaceWith(a);
    });
  }

  function galleries() {
    var all = document.querySelectorAll('.gallery');
    if (!all.length) return;
    var shade = css(document.createElement('div'), 'position:fixed;inset:0;z-index:9999;display:none;align-items:center;justify-content:center;background:rgba(0,0,0,.88);padding:56px 64px;box-sizing:border-box');
    shade.setAttribute('role', 'dialog'); shade.setAttribute('aria-modal', 'true'); shade.setAttribute('aria-label', 'Picture viewer');
    var fig = css(document.createElement('figure'), 'margin:0;max-width:100%;max-height:100%;display:flex;flex-direction:column;align-items:center');
    var big = css(document.createElement('img'), 'max-width:100%;max-height:calc(100vh - 150px);object-fit:contain;border-radius:6px;background:#111');
    var cap = css(document.createElement('figcaption'), 'color:#fff;font:16px/1.4 system-ui,sans-serif;margin-top:10px;text-align:center');
    fig.appendChild(big); fig.appendChild(cap); shade.appendChild(fig);
    function btn(label, text, s) { var b = css(document.createElement('button'), 'position:absolute;border:0;border-radius:999px;background:rgba(255,255,255,.92);color:#111;font:700 22px/1 system-ui,sans-serif;width:48px;height:48px;cursor:pointer;' + s); b.type = 'button'; b.setAttribute('aria-label', label); b.textContent = text; shade.appendChild(b); return b; }
    var prev = btn('Back', '\\u2039', 'left:10px;top:50%;margin-top:-24px');
    var next = btn('Next', '\\u203A', 'right:10px;top:50%;margin-top:-24px');
    var close = btn('Close', '\\u00D7', 'right:10px;top:10px');
    document.body.appendChild(shade);
    var list = [], at = 0, opener = null;
    function show(i) { at = (i + list.length) % list.length; var im = list[at]; big.src = im.getAttribute('data-full') || (im.closest('a') && im.closest('a').getAttribute('href')) || im.src; big.alt = im.alt || ''; cap.textContent = im.alt || ''; }
    function open(items, i, from) { list = items; opener = from; show(i); shade.style.display = 'flex'; close.focus(); }
    function shut() { shade.style.display = 'none'; if (opener) opener.focus(); }
    prev.onclick = function () { show(at - 1); }; next.onclick = function () { show(at + 1); }; close.onclick = shut;
    shade.addEventListener('click', function (e) { if (e.target === shade) shut(); });
    document.addEventListener('keydown', function (e) {
      if (shade.style.display !== 'flex') return;
      if (e.key === 'Escape') shut(); else if (e.key === 'ArrowLeft') show(at - 1); else if (e.key === 'ArrowRight') show(at + 1);
      else if (e.key === 'Tab') { e.preventDefault(); var f = [prev, next, close], k = f.indexOf(document.activeElement); f[(k + (e.shiftKey ? 2 : 1)) % 3].focus(); }
    });
    all.forEach(function (g) {
      var imgs = Array.prototype.slice.call(g.querySelectorAll('img'));
      imgs.forEach(function (im, i) {
        var a = im.closest('a') || im;
        if (a === im) { im.tabIndex = 0; im.setAttribute('role', 'button'); }
        a.addEventListener('click', function (e) { e.preventDefault(); open(imgs, i, a); });
        a.addEventListener('keydown', function (e) { if (a === im && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); open(imgs, i, a); } });
        if (!im.style.cursor) im.style.cursor = 'zoom-in';
      });
    });
  }

  ready(function () { youtubeLinks(); galleries(); });
})();
`;

/** Add <script src="js/webcraft.js" defer> to a page's <head> if it is missing. */
export function addRuntimeScript(html: string, src: string): string {
  if (/<script[^>]+webcraft\.js/i.test(html)) return html;
  const tag = `  <script src="${src}" defer></script>\n`;
  const i = html.search(/<\/head\s*>/i);
  if (i >= 0) return html.slice(0, i) + tag + html.slice(i);
  return tag + html;
}

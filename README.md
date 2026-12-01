# WebCraft

**WebCraft is a free visual web page editor that runs in your browser.** Build pages by dragging and dropping in Design view, and see (and edit) the real HTML and CSS in Code view. It was made for KS4 students who are building websites for the first time, for example for OCR Creative iMedia R097.

Live: **https://jconnolly84.github.io/webcraft/**

- **Design · Split · Code views.** Changes in Design view are written into your code; changes in your code update Design view.
- **Your code stays yours.** Design view only edits the page's body. The `<head>`, `<script>` tags and your stylesheet's comments and layout are kept as you wrote them. Style changes are written as tidy rules into your real stylesheet (for example `css/style.css`), not as inline styles.
- **Real websites, not just single pages.** Open a folder on your computer (Chrome/Edge), a `.zip`, or start from a template (Blank, 3-page site, Kiosk). Links between pages, linked CSS and JavaScript, CSS backgrounds, fonts and pictures all work in Design view and in Preview.
- **Student-friendly.** Simple mode by default (switch to *More tools* for Split view, every CSS setting, a page parts tree and more blocks), plain-English labels, tooltips on every button, alt text prompts, Undo/Redo, autosave to the browser and a 5-step tip tour. Blocks can be dragged or clicked.
- **Copy and paste between pages.** Select any part (a styled button, a card, a nav bar), press Ctrl+C or *Copy*, open another page and press Ctrl+V or *Paste*. The CSS rules it uses come with it (including `:hover` and `@media` versions); rules the target stylesheet already has are not duplicated, clashing ids are renamed, and links/picture paths are fixed if the page is in another folder. *Duplicate* copies a part on the same page. The clipboard survives switching pages and reloading, and works across sites opened in the same browser (small files it uses are carried along). Undo takes away the pasted part together with the style rules and files the paste added, even after you have opened another page; Redo puts them back.
- **Right-click menu.** Right-click a part in Design view or in *Page parts* for Copy, Paste, Duplicate, Delete and Select parent (choices that can't be used yet are greyed out). Keyboard: Shift+F10 or the menu key, arrow keys, Enter, Esc. The browser's own menu is only replaced inside the Design canvas (and not while you are typing text). The toolbar buttons and Ctrl+C / Ctrl+V still work.
- **Sound and video.** *Audio* and *Video file* blocks add the browser's own player (`<audio controls src="audio/song.mp3">`, `<video controls src="video/clip.mp4">`). Pick a file from the site or add one from the computer (copied into `audio/` or `video/`); options for caption, loop, width, cover picture and start-muted. Players play and seek in Design view and in Preview. The YouTube block is still there.
- **YouTube from a folder.** YouTube won't play inside a page opened straight from a folder (file://), so the site's small helper `js/webcraft.js` (written by WebCraft, no libraries) shows the video's picture with a play button that opens it on YouTube in a new tab. Online and in Preview the video plays in the page.
- **Map.** Type a UK postcode (looked up once via postcodes.io, no key) or a place name (OpenStreetMap Nominatim), pick *How close* and click *Show on the map*: the page gets an OpenStreetMap embed with a marker and a *View a larger map* link.
- **Gallery.** A grid of thumbnails; clicking one opens it big with Back / Next, Esc or × to close (keyboard and alt text supported), from `js/webcraft.js`.
- **Add code (from AI).** Paste an AI's answer; *Tidy and add* removes chat text, code fences, the page wrapper, `<meta>`/`<title>`, links to online scripts (optional to keep), limits the CSS to the part (`css/ai-part-N.css`), moves the script to `js/ai-part-N.js` (runs after load, looks only inside the part; `onclick` kept as `data-wc-onclick`), checks tags and JavaScript, and lists *What I tidied*.
- **School fonts.** *Style > Choose a school font* lists the school font library (the same 148 font families as PhotoCraft and VectorCraft, grouped by kind, each name shown in its own font, loaded only when scrolled into view). Choosing one copies the font file(s) (regular, bold and italic only, unchanged) and its licence into the site's `fonts/<name>/` folder, adds an `@font-face` rule (`font-display: swap`) to the stylesheet once and sets `font-family` with fallbacks. Nothing comes from the internet, so the font works in Design view, Preview, folder saves, the `.zip` and when a page is opened straight from a folder. Only fonts whose licence allows web pages are included (all 148: SIL OFL, Apache 2.0 or CC0). *Check my site* warns about font files that are missing and fonts used in CSS that aren't in the site.
- **Design view looks like the browser.** Pages that use the same `id` more than once keep it (in Design view and in the code), parts written after `</body>` are shown, stylesheets apply in the page's order, rules for `body > …` and flex/grid layouts on `<body>` work, and the small gaps between inline parts (e.g. nav links) are kept. If a page has `@media` rules that would switch to its tablet/phone layout because the canvas is narrower than a computer screen, *Computer* view shows the page 1280 px wide, zoomed out to fit.
- **Picture position.** *Style > Size and spacing > Position: Left / Centre / Right* moves a picture (block + auto margins) without changing the text's line-up; *Text flows around it* (Left/Right) uses `float`.
- **Use my own font.** Under *Choose a school font…*, *Use my own font…* copies a `.ttf`/`.otf`/`.woff`/`.woff2` into `fonts/<name>/` with an `@font-face` rule (with a reminder to only use fonts you're allowed to use). The Font list also shows the fonts in the site and fonts the page already links from Google Fonts (they need the internet; WebCraft never adds such links).
- **Drag and drop a .zip** onto the welcome card or *My site* to open it.
- **Resizable panels.** Drag the edges of the page area to make *My site* or *Add / Style* wider (arrow keys work too); double-click to put them back. Remembered in the browser.
- **My site: List or Folders.** *List* (the default) shows pages first and files grouped by folder. *Folders* shows the site's real folders as a tree you can open and close (remembered), with a right-click menu to open, rename or delete; renaming a file or folder updates the links to it on every page and stylesheet.
- **Check my site** finds broken links, missing pictures, sounds and videos, missing alt text and missing page titles, and warns about very large media files (over 50 MB) and formats some browsers can't play (it suggests MP4 H.264 for video, MP3 for sound), with a numbered list of fixes you can click to jump to.
- **Private.** Nothing is uploaded and there are no analytics. Works offline after the first visit.

## Where your work is saved

| You opened… | Save (Ctrl+S) writes to… |
| --- | --- |
| A folder on your computer (Chrome, Edge) | That folder. WebCraft checks before replacing a file that was changed by another program. Next time, click “Carry on with …” to reconnect. |
| A template or a `.zip` | This browser. Use **⋯ More › Download .zip** to keep a copy or hand it in. |

A backup copy is always kept in the browser, so if the tab closes before you save to a folder, WebCraft offers to bring your changes back when you reconnect.

## How it works

- `src/lib/site.ts` keeps the site's files, saves them to a folder (File System Access API, with the folder handle stored in IndexedDB) or to IndexedDB, and imports/exports `.zip` files (JSZip).
- `public/sw.js` is a service worker “virtual server”: anything under `./site/` is served from the site files in IndexedDB. The Design canvas and Preview both use it, so relative links, stylesheets, scripts, `url()` backgrounds, fonts and images behave like a real website. It sends the right MIME types and answers HTTP Range requests (206 Partial Content), so sound and video players can seek. It also caches WebCraft for offline use.
- `src/editor/controller.ts` connects [GrapesJS](https://grapesjs.com) to the files: Design → Code on every change (formatted HTML, minimal stylesheet edits via `src/lib/cssPatch.ts`), Code → Design 600 ms after you stop typing (or Ctrl+Enter / *Sync to Design*).
- `src/editor/clipboard.ts` is the WebCraft clipboard (copy/paste/duplicate with CSS rules, id renaming and path fixing; stored in IndexedDB).
- `src/editor/pasteHistory.ts` makes Undo/Redo of a paste include its style rules and copied files, and keeps working after the canvas is reloaded for another page.
- `src/editor/partMenu.ts` + `src/ui/PartMenu.tsx` are the right-click menu.
- `src/lib/runtime.ts` (helper script written into sites), `src/lib/map.ts` (Map + Gallery parts), `src/lib/aiClean.ts` (the AI code cleaner).
- `src/lib/checker.ts` is the “Check my site” tester.
- `src/lib/schoolFonts.ts` + `src/ui/FontPicker.tsx` are the school fonts. `public/school-fonts/` is a copy of jconnolly84/vectorcraft's `font-library/` made by `python scripts/sync_font_library.py` (needs `pip install fonttools`); run it again when that library changes. It checks each family's licence file and leaves out fonts that may not be used on web pages.

## Develop

You need Node.js 20 or newer.

```bash
npm install
npm run dev       # http://localhost:5173
npm run build     # production build in dist/
npm run preview   # serve the production build locally
```

Service workers need `localhost` or HTTPS, so test with `npm run dev` or `npm run preview`, not by opening `index.html` as a file.

## Deploy to GitHub Pages

The workflow in `.github/workflows/deploy.yml` builds and deploys on every push to `main`. On a new repository: **Settings › Pages › Build and deployment › Source: GitHub Actions**, then push to `main`. `vite.config.ts` uses `base: './'`, so the build works at any path (for example `/webcraft/`).

## Credits and licence

WebCraft is MIT licensed (see `LICENSE`). It is built with:

- [GrapesJS](https://github.com/GrapesJS/grapesjs), with `grapesjs-blocks-basic` and `grapesjs-preset-webpage` (BSD-3-Clause)
- [CodeMirror](https://codemirror.net) and `@uiw/react-codemirror` (MIT)
- [JSZip](https://stuk.github.io/jszip/) (MIT or GPLv3), [React](https://react.dev) and [Vite](https://vite.dev) (MIT)

The full licence texts are in `public/licences.txt` (in the app: *Help > About WebCraft > Licences*).

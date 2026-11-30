// Starter sites. Every page links css/style.css and has a <title>, and every image has alt text.

export interface TemplateInfo { id: string; name: string; description: string }

export const TEMPLATES: TemplateInfo[] = [
  { id: 'three-page', name: '3-page site', description: 'Home, About and Contact pages, joined by a navigation bar.' },
  { id: 'blank', name: 'Blank site', description: 'One empty page and a stylesheet. Build it your way.' },
  { id: 'kiosk', name: 'Kiosk / single-screen menu', description: 'One full-screen page with big buttons, like an information point or a menu screen.' },
];

export const PLACEHOLDER_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="450" viewBox="0 0 800 450">
  <rect width="800" height="450" fill="#dfe9e3"/>
  <path d="M0 450 260 210 420 340 560 240 800 430V450Z" fill="#9cc4ad"/>
  <circle cx="610" cy="120" r="56" fill="#f2b84b"/>
  <text x="400" y="420" font-family="Arial, sans-serif" font-size="28" text-anchor="middle" fill="#1f4d36">Placeholder picture: swap me for your own</text>
</svg>
`;

/** Stylesheet rules that the "Add" blocks rely on. Added to the site's stylesheet when a block needs one that is missing. */
export const BLOCK_CSS = `
.site-nav {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  padding: 12px 24px;
  background: #1f4d36;
}

.site-nav a {
  color: #ffffff;
  text-decoration: none;
  padding: 8px 14px;
  border-radius: 6px;
}

.site-nav a:hover {
  background: #2f6b4d;
}

.row {
  display: flex;
  flex-wrap: wrap;
  gap: 24px;
  padding: 16px 0;
}

.col {
  flex: 1 1 220px;
  min-height: 60px;
}

.card {
  padding: 20px;
  border-radius: 12px;
  background: #ffffff;
  box-shadow: 0 2px 10px rgba(0, 0, 0, 0.12);
}

.btn {
  display: inline-block;
  padding: 12px 22px;
  border-radius: 8px;
  background: #1f7a4d;
  color: #ffffff;
  text-decoration: none;
  font-weight: bold;
}

.divider {
  border: 0;
  border-top: 2px solid #c9d6ce;
  margin: 24px 0;
}

.video-wrap {
  position: relative;
  aspect-ratio: 16 / 9;
  max-width: 720px;
}

.video-wrap iframe {
  width: 100%;
  height: 100%;
  border: 0;
}

.contact-form {
  display: grid;
  gap: 10px;
  max-width: 480px;
}

.contact-form input,
.contact-form textarea {
  padding: 10px;
  font: inherit;
  border: 1px solid #9aa9a0;
  border-radius: 6px;
}

.site-footer {
  margin-top: 40px;
  padding: 20px 24px;
  background: #1f4d36;
  color: #ffffff;
  text-align: center;
}
`;

const BASE_CSS = `/* Styles for the whole site. WebCraft writes your Design view changes here. */

body {
  margin: 0;
  font-family: Arial, Helvetica, sans-serif;
  line-height: 1.5;
  color: #1d2621;
  background: #f6f4ef;
}

main {
  max-width: 960px;
  margin: 0 auto;
  padding: 24px;
}

h1 {
  color: #1f4d36;
}

img {
  max-width: 100%;
  height: auto;
}
`;

function page(title: string, nav: string, main: string, footer = true): string {
  return `<!doctype html>
<html lang="en-GB">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${title}</title>
  <link rel="stylesheet" href="css/style.css">
</head>
<body>
${nav}<main>
${main}
</main>
${footer ? '<footer class="site-footer">\n  <p>&copy; 2026 My Website</p>\n</footer>\n' : ''}</body>
</html>
`;
}

function nav(active: string) {
  const links = [['index.html', 'Home'], ['about.html', 'About'], ['contact.html', 'Contact']];
  return '<nav class="site-nav">\n' + links.map(([href, label]) =>
    `  <a href="${href}"${href === active ? ' aria-current="page"' : ''}>${label}</a>`).join('\n') + '\n</nav>\n';
}

export function templateFiles(id: string): Record<string, string> {
  if (id === 'blank') {
    return {
      'index.html': page('My website', '', '  <h1>My website</h1>\n  <p>Start adding things from the Add panel.</p>', false),
      'css/style.css': BASE_CSS,
      'images/placeholder.svg': PLACEHOLDER_SVG,
    };
  }
  if (id === 'kiosk') {
    const css = BASE_CSS + `
.kiosk {
  min-height: 100vh;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 24px;
  text-align: center;
  padding: 24px;
  box-sizing: border-box;
}

.kiosk-buttons {
  display: grid;
  grid-template-columns: repeat(2, minmax(200px, 1fr));
  gap: 20px;
}

.kiosk-buttons .btn {
  font-size: 1.5rem;
  padding: 28px;
}
` + BLOCK_CSS;
    return {
      'index.html': `<!doctype html>
<html lang="en-GB">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Welcome</title>
  <link rel="stylesheet" href="css/style.css">
</head>
<body>
<div class="kiosk">
  <img src="images/placeholder.svg" alt="Placeholder picture" width="400">
  <h1>Welcome! Touch a button to start</h1>
  <div class="kiosk-buttons">
    <a class="btn" href="#">Menu</a>
    <a class="btn" href="#">Opening times</a>
    <a class="btn" href="#">Find us</a>
    <a class="btn" href="#">Help</a>
  </div>
</div>
</body>
</html>
`,
      'css/style.css': css,
      'images/placeholder.svg': PLACEHOLDER_SVG,
    };
  }
  return {
    'index.html': page('Home | My Website', nav('index.html'),
      `  <h1>Welcome to my website</h1>
  <p>This is the home page. Change this text to say what your website is about.</p>
  <img src="images/placeholder.svg" alt="Placeholder picture of hills and the sun">
  <div class="row">
    <div class="col card">
      <h2>What we do</h2>
      <p>Tell visitors what they will find here.</p>
    </div>
    <div class="col card">
      <h2>Find out more</h2>
      <p>Read about us, then get in touch.</p>
      <a class="btn" href="about.html">About us</a>
    </div>
  </div>`),
    'about.html': page('About | My Website', nav('about.html'),
      `  <h1>About us</h1>
  <p>Write about yourself, your business or your project here.</p>`),
    'contact.html': page('Contact | My Website', nav('contact.html'),
      `  <h1>Contact us</h1>
  <p>Fill in the form and we will get back to you.</p>
  <form class="contact-form">
    <label for="name">Your name</label>
    <input id="name" name="name" type="text">
    <label for="message">Message</label>
    <textarea id="message" name="message" rows="4"></textarea>
    <button class="btn" type="submit">Send</button>
  </form>`),
    'css/style.css': BASE_CSS + BLOCK_CSS,
    'images/placeholder.svg': PLACEHOLDER_SVG,
  };
}

/** A new page for an existing site, reusing the head and nav of a sibling page where possible. */
export function newPageHtml(title: string, stylesheetHref: string | null, navHtml: string | null): string {
  return `<!doctype html>
<html lang="en-GB">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${title.replace(/</g, '&lt;')}</title>
${stylesheetHref ? `  <link rel="stylesheet" href="${stylesheetHref}">\n` : ''}</head>
<body>
${navHtml ? navHtml + '\n' : ''}<main>
  <h1>${title.replace(/</g, '&lt;')}</h1>
  <p>Add your content here.</p>
</main>
</body>
</html>
`;
}

import { canonicalUrl, INDEXED_PATHS, pageMeta, SITE_URL } from '../app/seo';

/**
 * Turning the built index.html into a page's own HTML at build time (see scripts/prerender.mjs):
 * the page's head from seo.ts, and its content rendered into #root.
 */

/** Where a page's HTML goes in the build. firebase.json's cleanUrls serves `/tutorial` from `tutorial.html`. */
export function fileFor(path: string): string {
  return path === '/' ? 'index.html' : `${path.slice(1)}.html`;
}

/**
 * The page: index.html's head with this page's title, description, canonical link and robots tag,
 * and `body` in #root. #root is marked `data-prerendered` until the app takes over (main.tsx), which
 * holds animations still meanwhile, so they play once, in the app, rather than starting twice.
 */
export function pageHtml(template: string, path: string, body: string): string {
  const meta = pageMeta(path);
  const canonical = canonicalUrl(path);
  const head = [canonical && `<link rel="canonical" href="${escapeHtml(canonical)}" />`, !meta.index && '<meta name="robots" content="noindex" />'].filter(Boolean).join('\n    ');
  let html = template;
  html = replaceOnce(html, /<title>[^<]*<\/title>/, `<title>${escapeHtml(meta.title)}</title>`);
  html = replaceOnce(html, /<meta name="description" content="[^"]*" \/>/, metaTag('name', 'description', meta.description));
  html = replaceOnce(html, /<meta property="og:title" content="[^"]*" \/>/, metaTag('property', 'og:title', meta.title));
  html = replaceOnce(html, /<meta property="og:description" content="[^"]*" \/>/, metaTag('property', 'og:description', meta.description));
  if (head) html = replaceOnce(html, /(\n\s*)<\/head>/, (_, indent: string) => `${indent}  ${head}${indent}</head>`);
  // index.html's own content in #root has no nested div, so the first </div> closes it.
  return replaceOnce(html, /<div id="root">[\s\S]*?<\/div>/, `<div id="root" data-prerendered>${body}</div>`);
}

/** The sitemap: every indexed page. */
export function sitemap(): string {
  const urls = INDEXED_PATHS.map((path) => `  <url>\n    <loc>${escapeHtml(SITE_URL + (path === '/' ? '/' : path))}</loc>\n  </url>`);
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`;
}

function metaTag(attribute: 'name' | 'property', key: string, content: string): string {
  return `<meta ${attribute}="${key}" content="${escapeHtml(content)}" />`;
}

/**
 * Replaces the one match of `pattern`; a template without exactly one fails the build. A string
 * replacement is inserted as it is (no `$` patterns), since it can be anything a page renders.
 */
function replaceOnce(html: string, pattern: RegExp, replacement: string | ((match: string, group: string) => string)): string {
  const matches = html.match(new RegExp(pattern.source, 'g'))?.length ?? 0;
  if (matches !== 1) throw new Error(`index.html should have exactly one match of ${pattern}, has ${matches}`);
  return html.replace(pattern, typeof replacement === 'string' ? () => replacement : replacement);
}

export function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

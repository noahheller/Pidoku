import { describe, expect, it } from 'vitest';
import template from '../../index.html?raw';
import { INDEXED_PATHS, SITE_URL } from '../app/seo';
import { escapeHtml, fileFor, pageHtml, sitemap } from './html';

describe('pageHtml', () => {
  it("puts the page's head and content into index.html", () => {
    const html = pageHtml(template, '/practice/X_WING', '<main>The lesson</main>');
    expect(html).toContain('<title>X-Wing: a Pidoku solving technique</title>');
    expect(html).toContain(`<link rel="canonical" href="${SITE_URL}/practice/X_WING" />`);
    expect(html).toContain('<meta property="og:title" content="X-Wing: a Pidoku solving technique" />');
    expect(html).not.toContain('noindex');
    expect(html).toContain('<div id="root" data-prerendered><main>The lesson</main></div>');
    // The fallback text is replaced, and the description only appears once, rewritten.
    expect(html).not.toContain('<h1>Pidoku</h1>');
    expect(html.match(/name="description"/g)).toHaveLength(1);
    expect(html).toContain('<script type="module" src="/src/main.tsx"></script>');
  });

  it('marks a page that is not indexed noindex, with no canonical link', () => {
    const html = pageHtml(template, '/404', '<main>Not found</main>');
    expect(html).toContain('<title>Page not found · Pidoku</title>');
    expect(html).toContain('<meta name="robots" content="noindex" />');
    expect(html).not.toContain('canonical');
  });

  it("inserts the page's content as it is, $ and all", () => {
    expect(pageHtml(template, '/', "<p>$& $1 $'</p>")).toContain("<p>$& $1 $'</p>");
  });

  it('fails on a template it does not recognize', () => {
    expect(() => pageHtml(template.replace(/<title>/, '<title data-x>'), '/', '')).toThrow(/exactly one match/);
  });
});

describe('fileFor', () => {
  it('names files for cleanUrls', () => {
    expect(fileFor('/')).toBe('index.html');
    expect(fileFor('/practice')).toBe('practice.html');
    expect(fileFor('/practice/X_WING')).toBe('practice/X_WING.html');
  });
});

describe('sitemap', () => {
  it('lists every indexed page', () => {
    const xml = sitemap();
    expect(xml.match(/<loc>/g)).toHaveLength(INDEXED_PATHS.length);
    expect(xml).toContain(`<loc>${SITE_URL}/</loc>`);
    expect(xml).toContain(`<loc>${SITE_URL}/practice/NAKED_SINGLE</loc>`);
  });
});

describe('escapeHtml', () => {
  it('escapes markup and quotes', () => {
    expect(escapeHtml('<a href="x">&</a>')).toBe('&lt;a href=&quot;x&quot;&gt;&amp;&lt;/a&gt;');
  });
});

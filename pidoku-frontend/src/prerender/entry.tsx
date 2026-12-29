import { StrictMode } from 'react';
import { prerender } from 'react-dom/static';
import { StaticRouter } from 'react-router';
import App from '../app/App';
import { loadPractice } from '../app/lazyPages';
import { INDEXED_PATHS } from '../app/seo';
import { fileFor, pageHtml, sitemap } from './html';

/**
 * The build-time render of the public pages, built by `vite build --ssr` and run by
 * scripts/prerender.mjs (`npm run build` does both). The app renders as a first-time visitor sees
 * it: nothing in storage (Node has no localStorage, and the storage helpers treat that as empty),
 * no effects run and nothing is fetched, so anything from the API shows as loading.
 */

/** A path no route matches, rendered as 404.html: Firebase Hosting serves it, with a 404, for any address that isn't a page. */
const NOT_FOUND_PATH = '/404';

async function render(path: string): Promise<string> {
  const { prelude } = await prerender(
    <StrictMode>
      <StaticRouter location={path}>
        <App />
      </StaticRouter>
    </StrictMode>,
  );
  return new Response(prelude).text();
}

/** Every file to write into the build: the indexed pages, 404.html and sitemap.xml. */
export async function prerenderSite(template: string): Promise<{ file: string; content: string }[]> {
  // The other indexed pages come with the app.
  await loadPractice();
  const pages = await Promise.all(INDEXED_PATHS.map(async (path) => ({ file: fileFor(path), content: pageHtml(template, path, await render(path)) })));
  return [...pages, { file: '404.html', content: pageHtml(template, NOT_FOUND_PATH, await render(NOT_FOUND_PATH)) }, { file: 'sitemap.xml', content: sitemap() }];
}

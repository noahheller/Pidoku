// Writes the public pages' own HTML into a client build (see src/prerender/entry.tsx), after
// `vite build` and `vite build --ssr src/prerender/entry.tsx --outDir dist-ssr`.
//
//   node scripts/prerender.mjs [outDir]   (default dist)
//
// The built index.html becomes app.html first, untouched: firebase.json serves it for the app's
// other pages (a share link, the You page), which aren't prerendered. index.html is then the
// prerendered home page.
import { existsSync } from 'node:fs';
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';

const outDir = process.argv[2] ?? 'dist';
const shell = join(outDir, 'app.html');
// Run again on the same build, index.html is already the home page: start from app.html instead.
if (!existsSync(shell)) await copyFile(join(outDir, 'index.html'), shell);
const template = await readFile(shell, 'utf8');

const { prerenderSite } = await import(pathToFileURL(join('dist-ssr', 'entry.js')).href);
const files = await prerenderSite(template);
for (const { file, content } of files) {
  const path = join(outDir, file);
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, content);
}
console.log(`Prerendered ${files.length} files into ${outDir}: ${files.map((f) => f.file).join(', ')}`);

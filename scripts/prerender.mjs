import React from 'react';
import { renderToString } from 'react-dom/server';
import { readFile, writeFile } from 'node:fs/promises';
import { createServer } from 'vite';

const server = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
const escape = value => value.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;');

try {
  const { PublicPage, PUBLIC_META } = await server.ssrLoadModule('/client/src/pages/PublicPages.tsx');
  const { SITE_URL } = await server.ssrLoadModule('/client/src/config/product.ts');
  const template = await readFile('dist/index.html', 'utf8');
  for (const [path, meta] of Object.entries(PUBLIC_META)) {
    const url = SITE_URL + path;
    const title = escape(meta.title);
    const description = escape(meta.description);
    const noIndex = path === '/entrar';
    const tags = [
      `<title>${title}</title>`,
      `<meta name="description" content="${description}">`,
      noIndex ? '<meta name="robots" content="noindex">' : `<link rel="canonical" href="${url}">`,
      '<meta property="og:type" content="website">',
      `<meta property="og:title" content="${title}">`,
      `<meta property="og:description" content="${description}">`,
      `<meta property="og:url" content="${url}">`,
      `<meta property="og:image" content="${SITE_URL}/social.jpg">`,
      '<meta property="og:image:width" content="1200">',
      '<meta property="og:image:height" content="630">',
      '<meta property="og:image:alt" content="NeuroStudy. Do material ao roteiro de estudo.">',
      '<meta name="twitter:card" content="summary_large_image">',
    ].join('\n  ');
    const markup = noIndex ? '' : renderToString(React.createElement(PublicPage, { path }));
    const html = template
      .replace(/<!-- public-meta:start -->.*?<!-- public-meta:end -->/s, () => tags)
      .replace('<div id="root"></div>', () => `<div id="root">${markup}</div>`);
    await writeFile(path === '/' ? 'dist/index.html' : `dist${path}.html`, html);
  }
  const urls = Object.keys(PUBLIC_META).filter(path => path !== '/entrar');
  await writeFile('dist/sitemap.xml', '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' +
    urls.map(path => `<url><loc>${SITE_URL}${path}</loc></url>`).join('') + '</urlset>\n');
  await writeFile('dist/robots.txt', `User-agent: *\nAllow: /\nSitemap: ${SITE_URL}/sitemap.xml\n`);
} finally {
  await server.close();
}

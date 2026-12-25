import type { Endpoint } from 'astro';
import { getCollection } from 'astro:content';
import { SITE } from '../data/site.ts';

type SitemapUrl = {
  loc: string;
  priority: string;
  changefreq: string;
  lastmod?: string;
};

export const GET: Endpoint = async () => {
  const base = SITE.url.endsWith('/') ? SITE.url.slice(0, -1) : SITE.url;

  const staticPages: SitemapUrl[] = [
    { loc: '/', priority: '1.0', changefreq: 'weekly' },
    { loc: '/export/', priority: '0.9', changefreq: 'weekly' },
    { loc: '/blog/', priority: '0.9', changefreq: 'weekly' },
    { loc: '/about/', priority: '0.8', changefreq: 'monthly' },
    { loc: '/certifications/', priority: '0.8', changefreq: 'monthly' },
    { loc: '/shipping-and-logistics/', priority: '0.8', changefreq: 'monthly' },
    { loc: '/request-a-quote/', priority: '0.9', changefreq: 'monthly' },
    { loc: '/faq/', priority: '0.7', changefreq: 'monthly' },
    { loc: '/contact/', priority: '0.8', changefreq: 'monthly' },
    { loc: '/iran-market-entry/', priority: '0.8', changefreq: 'monthly' },
  ];

  const exportPosts = await getCollection('exports');
  const blogPosts = await getCollection('blog');

  const contentPages: SitemapUrl[] = [
    ...exportPosts.map((p) => ({
      loc: '/export/' + p.slug + '/',
      priority: '0.8',
      changefreq: 'monthly',
      // Only publish lastmod when the content has an explicit update date.
      lastmod: p.data.updatedDate?.toISOString(),
    })),
    ...blogPosts.map((p) => ({
      loc: '/blog/' + p.slug + '/',
      priority: '0.7',
      changefreq: 'monthly',
      // A publication date is not necessarily a modification date.
      lastmod: p.data.updatedDate?.toISOString(),
    })),
  ];

  const urls = [...staticPages, ...contentPages];
  const newline = String.fromCharCode(10);

  const urlEntries = urls.map((u) => {
    const lines = [
      '  <url>',
      '    <loc>' + base + u.loc + '</loc>',
    ];
    if (u.lastmod) lines.push('    <lastmod>' + u.lastmod + '</lastmod>');
    lines.push(
      '    <changefreq>' + u.changefreq + '</changefreq>',
      '    <priority>' + u.priority + '</priority>',
      '  </url>',
    );
    return lines.join(newline);
  });

  const xml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...urlEntries,
    '</urlset>',
  ].join(newline);

  return new Response(xml, {
    headers: { 'Content-Type': 'application/xml; charset=utf-8' },
  });
};

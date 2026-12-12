import { useMemo, useState } from 'react';
import ToolLayout, { CopyButton } from './ToolLayout.jsx';

export default function RobotsSitemapGen() {
  const [site, setSite] = useState('https://example.com');
  const [paths, setPaths] = useState('/\n/about\n/shop');
  const [blocked, setBlocked] = useState('/admin\n/api/');

  const out = useMemo(() => {
    const base = site.trim().replace(/\/+$/, '');
    const list = paths.split('\n').map((p) => p.trim()).filter(Boolean);
    const disallow = blocked.split('\n').map((p) => p.trim()).filter(Boolean);
    const robots = [
      'User-agent: *',
      ...(disallow.length ? disallow.map((p) => `Disallow: ${p}`) : ['Allow: /']),
      '',
      `Sitemap: ${base}/sitemap.xml`,
    ].join('\n');
    const today = new Date().toISOString().slice(0, 10);
    const xml = [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
      ...list.map((p) => `  <url>\n    <loc>${base}${p.startsWith('/') ? p : '/' + p}</loc>\n    <lastmod>${today}</lastmod>\n  </url>`),
      '</urlset>',
    ].join('\n');
    return { robots, xml, count: list.length };
  }, [site, paths, blocked]);

  return (
    <ToolLayout title="Robots & Sitemap">
      <input placeholder="https://yoursite.com" value={site} onChange={(e) => setSite(e.target.value)} style={{ marginBottom: 8 }} />
      <div style={{ fontSize: 12, opacity: 0.6, marginBottom: 4 }}>Pages to list (one per line)</div>
      <textarea rows={4} value={paths} onChange={(e) => setPaths(e.target.value)} style={{ width: '100%', fontFamily: 'monospace', fontSize: 12, marginBottom: 8 }} />
      <div style={{ fontSize: 12, opacity: 0.6, marginBottom: 4 }}>Keep out of search (one per line)</div>
      <textarea rows={3} value={blocked} onChange={(e) => setBlocked(e.target.value)} style={{ width: '100%', fontFamily: 'monospace', fontSize: 12, marginBottom: 12 }} />
      <div style={{ fontWeight: 600, marginBottom: 4 }}>robots.txt</div>
      <pre className="card" style={{ overflow: 'auto', fontSize: 12 }}>{out.robots}</pre>
      <CopyButton text={out.robots} />
      <div style={{ fontWeight: 600, margin: '14px 0 4px' }}>sitemap.xml ({out.count} pages)</div>
      <pre className="card" style={{ overflow: 'auto', fontSize: 12, maxHeight: '40vh' }}>{out.xml}</pre>
      <CopyButton text={out.xml} />
      <div style={{ fontSize: 12, opacity: 0.6, marginTop: 8 }}>Put both files at the root of your site, then check them with the Sitemap Checker.</div>
    </ToolLayout>
  );
}

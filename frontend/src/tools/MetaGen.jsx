import { useMemo, useState } from 'react';
import ToolLayout, { CopyButton } from './ToolLayout.jsx';

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export default function MetaGen() {
  const [f, setF] = useState({ title: '', description: '', url: '', image: '', site: '', lang: 'en' });
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  const out = useMemo(() => {
    const lines = [`<html lang="${esc(f.lang || 'en')}">`, '<head>', '  <meta charset="utf-8">', '  <meta name="viewport" content="width=device-width, initial-scale=1">'];
    if (f.title) lines.push(`  <title>${esc(f.title)}</title>`);
    if (f.description) lines.push(`  <meta name="description" content="${esc(f.description)}">`);
    if (f.url) lines.push(`  <link rel="canonical" href="${esc(f.url)}">`);
    if (f.title) lines.push(`  <meta property="og:title" content="${esc(f.title)}">`);
    if (f.description) lines.push(`  <meta property="og:description" content="${esc(f.description)}">`);
    if (f.url) lines.push(`  <meta property="og:url" content="${esc(f.url)}">`);
    if (f.image) lines.push(`  <meta property="og:image" content="${esc(f.image)}">`);
    if (f.site) lines.push(`  <meta property="og:site_name" content="${esc(f.site)}">`);
    lines.push('  <meta property="og:type" content="website">');
    lines.push('  <meta name="twitter:card" content="summary_large_image">');
    lines.push('</head>');
    return lines.join('\n');
  }, [f]);

  const warn = [];
  if (f.title && f.title.length > 60) warn.push(`Title is ${f.title.length} characters; search results cut off after about 60.`);
  if (f.description && f.description.length > 160) warn.push(`Description is ${f.description.length} characters; keep it under 160.`);

  return (
    <ToolLayout title="Meta Tag Generator">
      <input placeholder="Page title" value={f.title} onChange={set('title')} style={{ marginBottom: 8 }} />
      <textarea rows={3} placeholder="Description" value={f.description} onChange={set('description')} style={{ width: '100%', marginBottom: 8 }} />
      <input placeholder="Page URL (https://…)" value={f.url} onChange={set('url')} style={{ marginBottom: 8 }} />
      <input placeholder="Image URL for link previews" value={f.image} onChange={set('image')} style={{ marginBottom: 8 }} />
      <input placeholder="Site name" value={f.site} onChange={set('site')} style={{ marginBottom: 8 }} />
      <input placeholder="Language (en, fr…)" value={f.lang} onChange={set('lang')} style={{ marginBottom: 12 }} />
      {warn.map((w) => <div key={w} style={{ color: '#d29922', fontSize: 13, marginBottom: 6 }}>{w}</div>)}
      <pre className="card" style={{ overflow: 'auto', fontSize: 12, whiteSpace: 'pre-wrap' }}>{out}</pre>
      <CopyButton text={out} />
    </ToolLayout>
  );
}

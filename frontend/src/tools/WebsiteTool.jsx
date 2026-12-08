import { useState } from 'react';
import { api } from '../api/client.js';
import ToolLayout, { CopyButton } from './ToolLayout.jsx';

const titles = {
  'http-status': 'HTTP Status Checker',
  'dns-lookup': 'DNS Lookup',
  'headers-checker': 'HTTP Headers',
  'ssl-info': 'SSL Certificate Info',
  'robots-txt': 'Robots.txt Viewer',
};

const endpoints = {
  'http-status': '/api/weblookup/http-status',
  'headers-checker': '/api/weblookup/headers',
  'robots-txt': '/api/weblookup/robots-txt',
  'dns-lookup': '/api/weblookup/dns',
};

export default function WebsiteTool({ toolId }) {
  const [input, setInput] = useState('');
  const [dnsType, setDnsType] = useState('A');
  const [output, setOutput] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);

  const ep = endpoints[toolId];

  if (!ep) {
    return (
      <ToolLayout title={titles[toolId] || toolId}>
        <div className="card">This lookup tool is coming in a later phase.</div>
      </ToolLayout>
    );
  }

  const run = async () => {
    setError(null);
    setOutput(null);
    setLoading(true);
    try {
      const body = toolId === 'dns-lookup'
        ? { host: input.trim(), type: dnsType }
        : { url: input.trim() };
      const r = await api.post(ep, body);
      setOutput(r.result);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  const resultText = output ? JSON.stringify(output, null, 2) : '';

  return (
    <ToolLayout title={titles[toolId]} error={error} loading={loading}>
      {toolId === 'dns-lookup' && (
        <select value={dnsType} onChange={(e) => setDnsType(e.target.value)} style={{ marginBottom: 12 }}>
          <option>A</option>
          <option>AAAA</option>
          <option>MX</option>
          <option>TXT</option>
          <option>NS</option>
          <option>CNAME</option>
        </select>
      )}
      <input
        placeholder={toolId === 'dns-lookup' ? 'example.com' : 'https://example.com'}
        value={input}
        onChange={(e) => setInput(e.target.value)}
        style={{ marginBottom: 12 }}
      />
      <button className="btn" onClick={run} disabled={!input || loading}>
        Run lookup
      </button>
      {output && (
        <>
          <pre className="card" style={{ marginTop: 12, overflow: 'auto', fontSize: 12 }}>
            {resultText}
          </pre>
          <CopyButton text={resultText} />
        </>
      )}
    </ToolLayout>
  );
}

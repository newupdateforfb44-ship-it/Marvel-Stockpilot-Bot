import { useState } from 'react';
import ToolLayout from './ToolLayout.jsx';

const CODES = [
  [200, 'OK', 'Request worked.'],
  [201, 'Created', 'Something was created. Check the response for its ID.'],
  [204, 'No Content', 'Worked, nothing to return. Normal for deletes.'],
  [301, 'Moved Permanently', 'The URL changed for good. Update links and check the redirect target.'],
  [302, 'Found', 'Temporary redirect. Often a login or a locale redirect.'],
  [304, 'Not Modified', 'Cached copy is still valid. Normal.'],
  [400, 'Bad Request', 'The request body or parameters are wrong. Check field names and JSON syntax.'],
  [401, 'Unauthorized', 'No valid credentials. Check the API key, its header name and the Bearer prefix.'],
  [403, 'Forbidden', 'Credentials are valid but not allowed. Check plan, scopes or IP allow-lists.'],
  [404, 'Not Found', 'Wrong URL, wrong ID, or the resource was deleted. Check the path and any {id} values.'],
  [405, 'Method Not Allowed', 'The endpoint exists but not with this method. Try GET, POST, PUT or DELETE.'],
  [408, 'Request Timeout', 'The server waited too long for your request. Retry, or send less data.'],
  [409, 'Conflict', 'The item already exists or its state changed. Refresh and retry.'],
  [413, 'Payload Too Large', 'The body is too big. Send less data or upload in parts.'],
  [415, 'Unsupported Media Type', 'Wrong Content-Type. For JSON send Content-Type: application/json.'],
  [422, 'Unprocessable Entity', 'The data is well formed but fails validation. The response usually names the field.'],
  [429, 'Too Many Requests', 'Rate limit hit. Wait for the Retry-After header, then slow your calls down.'],
  [500, 'Internal Server Error', 'Bug on the server side. Retry later; if it keeps happening, contact the provider with the time and request ID.'],
  [502, 'Bad Gateway', 'A proxy got a bad answer from the app behind it. Usually temporary.'],
  [503, 'Service Unavailable', 'Down for maintenance or overloaded. Retry with backoff.'],
  [504, 'Gateway Timeout', 'The app behind the proxy took too long. Retry, or check for slow queries.'],
];

export default function StatusCodes() {
  const [q, setQ] = useState('');
  const shown = CODES.filter(([c, name, note]) => !q || String(c).startsWith(q) || name.toLowerCase().includes(q.toLowerCase()) || note.toLowerCase().includes(q.toLowerCase()));
  return (
    <ToolLayout title="HTTP Status Codes">
      <input placeholder="Search a code or word, e.g. 401 or timeout" value={q} onChange={(e) => setQ(e.target.value)} style={{ marginBottom: 12 }} />
      {shown.map(([code, name, note]) => (
        <div key={code} className="card" style={{ marginBottom: 6 }}>
          <div style={{ fontWeight: 600, color: code < 300 ? '#3fb950' : code < 400 ? '#d29922' : '#f85149' }}>{code} {name}</div>
          <div style={{ fontSize: 13, opacity: 0.8, marginTop: 4 }}>{note}</div>
        </div>
      ))}
      {shown.length === 0 && <div style={{ fontSize: 13, opacity: 0.6 }}>No match.</div>}
    </ToolLayout>
  );
}

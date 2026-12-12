import { useMemo, useState } from 'react';
import ToolLayout, { CopyButton } from './ToolLayout.jsx';

const TEMPLATES = {
  node: {
    label: 'Node.js app',
    start: 'node server.js',
    dockerfile: (start) => `FROM node:20-slim
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev
COPY . .
ENV NODE_ENV=production
EXPOSE 3000
CMD ${JSON.stringify(start.split(' '))}
`,
    gitignore: `node_modules/
.env
.env.*
!.env.example
dist/
build/
*.log
.DS_Store
`,
  },
  python: {
    label: 'Python app',
    start: 'python main.py',
    dockerfile: (start) => `FROM python:3.12-slim
WORKDIR /app
COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt
COPY . .
ENV PYTHONUNBUFFERED=1
EXPOSE 3000
CMD ${JSON.stringify(start.split(' '))}
`,
    gitignore: `__pycache__/
*.pyc
.venv/
venv/
.env
.env.*
!.env.example
*.log
.DS_Store
`,
  },
};

export default function DeployFiles() {
  const [kind, setKind] = useState('node');
  const [start, setStart] = useState(TEMPLATES.node.start);
  const t = TEMPLATES[kind];

  const files = useMemo(
    () => ({
      Dockerfile: t.dockerfile(start),
      Procfile: `web: ${start}\n`,
      '.gitignore': t.gitignore,
      '.env.example': 'BOT_TOKEN=\nDATABASE_URL=\n',
    }),
    [kind, start]
  );

  return (
    <ToolLayout title="Deploy Files">
      <div style={{ display: 'flex', gap: 6, marginBottom: 8 }}>
        {Object.entries(TEMPLATES).map(([k, v]) => (
          <button
            key={k}
            className={kind === k ? 'btn' : 'btn btn-ghost'}
            onClick={() => {
              setKind(k);
              setStart(v.start);
            }}
          >
            {v.label}
          </button>
        ))}
      </div>
      <input placeholder="Start command" value={start} onChange={(e) => setStart(e.target.value.replace(/[\r\n]/g, ' '))} style={{ marginBottom: 12, fontFamily: 'monospace' }} />
      {Object.entries(files).map(([name, body]) => (
        <div key={name} className="card" style={{ marginBottom: 10 }}>
          <div style={{ fontWeight: 600, marginBottom: 6 }}>{name}</div>
          <pre style={{ overflow: 'auto', fontSize: 12, margin: 0 }}>{body}</pre>
          <CopyButton text={body} />
        </div>
      ))}
      <div style={{ fontSize: 12, opacity: 0.6 }}>Render's free plan runs Node and Python directly, so you only need the Dockerfile if you use Docker elsewhere.</div>
    </ToolLayout>
  );
}

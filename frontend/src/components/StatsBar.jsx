import { useEffect, useState } from 'react';
import { api } from '../api/client.js';

function fmtUptime(s) {
  if (s == null) return '';
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  return d ? `${d}d ${h}h` : h ? `${h}h ${m}m` : m ? `${m}m` : `${s}s`;
}

function Meter({ label, text, pct }) {
  const p = Math.max(0, Math.min(100, pct || 0));
  return (
    <div style={{ flex: 1, minWidth: 120 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 4 }}>
        <span style={{ opacity: 0.6 }}>{label}</span>
        <span>{text}</span>
      </div>
      <div style={{ height: 6, borderRadius: 3, background: 'rgba(255,255,255,0.1)' }}>
        <div style={{ width: `${p}%`, height: '100%', borderRadius: 3, background: p > 85 ? '#f85149' : p > 60 ? '#d29922' : '#3fb950' }} />
      </div>
    </div>
  );
}

// Polls only while the bot is running
export default function StatsBar({ projectId, running }) {
  const [stats, setStats] = useState(null);

  useEffect(() => {
    if (!running) {
      setStats(null);
      return;
    }
    let alive = true;
    const tick = () =>
      api
        .get(`/api/hosting/projects/${projectId}/stats`)
        .then((d) => alive && setStats(d.stats))
        .catch(() => {});
    tick();
    const t = setInterval(tick, 5000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [projectId, running]);

  if (!running || !stats) return null;
  const mem = stats.memMb;
  return (
    <div className="card" style={{ display: 'flex', gap: 16, flexWrap: 'wrap', marginBottom: 16 }}>
      <Meter
        label="CPU"
        text={stats.cpuPercent == null ? '…' : `${stats.cpuPercent}%`}
        pct={stats.cpuPercent}
      />
      <Meter
        label="RAM"
        text={mem == null ? '…' : `${Math.round(mem)} / ${stats.limitMb} MB`}
        pct={mem != null && stats.limitMb ? (mem / stats.limitMb) * 100 : 0}
      />
      <div style={{ fontSize: 12, alignSelf: 'center', opacity: 0.7 }}>up {fmtUptime(stats.uptimeSec)}</div>
    </div>
  );
}

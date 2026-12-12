import { useMemo, useState } from 'react';
import ToolLayout from './ToolLayout.jsx';

const FIELDS = [
  { name: 'minute', min: 0, max: 59 },
  { name: 'hour', min: 0, max: 23 },
  { name: 'day of month', min: 1, max: 31 },
  { name: 'month', min: 1, max: 12 },
  { name: 'day of week', min: 0, max: 6 },
];
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = ['', 'January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

// Parse one cron field into a Set of allowed values
function parseField(src, { min, max }) {
  const set = new Set();
  for (const part of src.split(',')) {
    const [range, stepStr] = part.split('/');
    const step = stepStr ? Number(stepStr) : 1;
    if (!Number.isInteger(step) || step < 1) throw new Error(`Bad step in "${part}"`);
    let lo;
    let hi;
    if (range === '*') {
      lo = min;
      hi = max;
    } else if (range.includes('-')) {
      [lo, hi] = range.split('-').map(Number);
    } else {
      lo = Number(range);
      hi = stepStr ? max : lo;
    }
    if (![lo, hi].every(Number.isInteger) || lo < min || hi > max || lo > hi) throw new Error(`"${part}" is out of range ${min}-${max}`);
    for (let v = lo; v <= hi; v += step) set.add(v);
  }
  return set;
}

function describe(fields) {
  const [m, h, dom, mon, dow] = fields;
  const parts = [];
  parts.push(m === '*' ? 'every minute' : /^\d+$/.test(m) ? `at minute ${m}` : `at minutes ${m}`);
  if (h !== '*') parts.push(/^\d+$/.test(h) ? `past hour ${h}` : `during hours ${h}`);
  if (dom !== '*') parts.push(`on day ${dom} of the month`);
  if (mon !== '*') parts.push(`in ${/^\d+$/.test(mon) ? MONTHS[Number(mon)] : `months ${mon}`}`);
  if (dow !== '*') parts.push(`on ${/^\d+$/.test(dow) ? DAYS[Number(dow)] : `days ${dow}`}`);
  return parts.join(', ');
}

export default function CronExplainer() {
  const [expr, setExpr] = useState('0 9 * * 1-5');

  const result = useMemo(() => {
    const fields = expr.trim().split(/\s+/);
    if (fields.length !== 5) return { error: 'Use 5 fields: minute hour day-of-month month day-of-week' };
    try {
      const sets = fields.map((f, i) => parseField(f, FIELDS[i]));
      const runs = [];
      const d = new Date();
      d.setSeconds(0, 0);
      d.setMinutes(d.getMinutes() + 1);
      const limit = 366 * 24 * 60; // search up to a year ahead
      for (let i = 0; i < limit && runs.length < 5; i++) {
        const dayOk = sets[2].has(d.getDate());
        const dowOk = sets[4].has(d.getDay());
        // standard cron: if both day fields are restricted, either may match
        const domRestricted = fields[2] !== '*';
        const dowRestricted = fields[4] !== '*';
        const dateOk = domRestricted && dowRestricted ? dayOk || dowOk : dayOk && dowOk;
        if (sets[0].has(d.getMinutes()) && sets[1].has(d.getHours()) && sets[3].has(d.getMonth() + 1) && dateOk) {
          runs.push(new Date(d));
        }
        d.setMinutes(d.getMinutes() + 1);
      }
      return { text: describe(fields), runs };
    } catch (e) {
      return { error: e.message };
    }
  }, [expr]);

  return (
    <ToolLayout title="Cron Explainer" error={result.error}>
      <input value={expr} onChange={(e) => setExpr(e.target.value)} style={{ fontFamily: 'monospace', marginBottom: 12 }} />
      {result.text && (
        <>
          <div className="card" style={{ marginBottom: 12, fontSize: 14 }}>{result.text}</div>
          <div style={{ fontSize: 13, opacity: 0.7, marginBottom: 6 }}>Next runs (your local time)</div>
          {result.runs.map((r, i) => (
            <div key={i} className="card" style={{ marginBottom: 6, fontSize: 13 }}>{r.toLocaleString()}</div>
          ))}
          {result.runs.length === 0 && <div style={{ fontSize: 13 }}>No run found in the next year.</div>}
        </>
      )}
    </ToolLayout>
  );
}

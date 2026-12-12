// worker/tests/worker.test.js — process runner behaviour (no network, no docker)
const os = require('os');
const path = require('path');
const fs = require('fs');
process.env.WORKER_SECRET = 'test-secret';
process.env.STORAGE_ROOT = fs.mkdtempSync(path.join(os.tmpdir(), 'sp-worker-'));
process.env.RUNNER = 'process';

const { test, after } = require('node:test');
const assert = require('node:assert');
const w = require('../worker.js');

const ID = (n) => `aaaaaaaa-aaaa-aaaa-aaaa-${String(n).padStart(12, '0')}`;
// never leave bots running if an assertion fails mid-test
after(async () => {
  for (const id of [...w.procs.keys()]) await w.stop(id);
});

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function makeProject(id, script) {
  const dir = path.join(w.STORAGE_ROOT, 'projects', id);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'app.js'), script);
}

test('parseCpuTime handles linux and mac formats', () => {
  assert.strictEqual(w.parseCpuTime('00:01:05'), 65);
  assert.strictEqual(w.parseCpuTime('1-02:03:04'), 93784);
  assert.strictEqual(w.parseCpuTime('1:05.50'), 65.5);
});

test('tokenize keeps quoted args; disallowed commands are rejected', () => {
  assert.deepStrictEqual(w.tokenize(`node app.js --name "a b"`), ['node', 'app.js', '--name', 'a b']);
  assert.throws(() => w.parseCommand('rm -rf /'));
  assert.throws(() => w.parseCommand('bash -c "id"'));
  assert.deepStrictEqual(w.parseCommand('npm install').cmd, 'npm');
});

test('env is scrubbed: no worker secrets, no PATH/NODE_OPTIONS override', () => {
  const env = w.buildEnv({ A: '1', PATH: '/evil', NODE_OPTIONS: '--require x', WORKER_SECRET: 'x', LD_PRELOAD: 'y' }, '/tmp');
  assert.strictEqual(env.A, '1');
  assert.notStrictEqual(env.PATH, '/evil');
  assert.ok(env.NODE_OPTIONS.includes('max-old-space-size'));
  assert.strictEqual(env.WORKER_SECRET, undefined);
  assert.strictEqual(env.LD_PRELOAD, undefined);
});

test('a bot runs, logs, shows CPU/RAM stats, stops; logs survive exit', async () => {
  const id = ID(1);
  makeProject(id, `console.log('hello from bot'); let x=0; setInterval(()=>{for(let i=0;i<2e6;i++)x+=i},50);`);
  w.spawnProject(id, 'node app.js', {});
  await sleep(600);
  await w.sampleStats();
  await sleep(1200);
  await w.sampleStats();
  const st = w.procs.get(id).stats;
  assert.ok(st && st.memMb > 5, 'memory sampled');
  assert.ok(st.cpuPercent > 0, 'cpu sampled: ' + JSON.stringify(st));
  assert.ok(w.logs.get(id).some((l) => l.line.includes('hello from bot')));
  await w.stop(id);
  assert.strictEqual(w.procs.has(id), false);
  assert.ok(w.logs.get(id).some((l) => l.line.includes('exited')), 'exit logged and kept');
});

test('restart does not let the old exit handler delete the new process', async () => {
  const id = ID(2);
  makeProject(id, `setInterval(()=>{},1000)`);
  w.spawnProject(id, 'node app.js', {});
  await w.stop(id);
  w.spawnProject(id, 'node app.js', {});
  await sleep(300); // old process' exit event has long fired
  assert.ok(w.procs.has(id), 'new process still tracked');
  await w.stop(id);
});

test('a crashing bot is logged and does not take the worker down', async () => {
  const id = ID(3);
  makeProject(id, `throw new Error('boom')`);
  w.spawnProject(id, 'node app.js', {});
  await sleep(700);
  const lines = w.logs.get(id).map((l) => l.line).join('\n');
  assert.ok(lines.includes('boom'));
  assert.ok(lines.includes('exited with code 1'));
  assert.strictEqual(w.procs.has(id), false);
});

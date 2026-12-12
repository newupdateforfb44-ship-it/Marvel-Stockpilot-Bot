import { describe, it, expect } from 'vitest';
import { makeValue, buildEnvOutput, missingRequired, matchHost } from '../lib/deployAdvisor.js';

const HOSTS = [
  { id: 'render', name: 'Render', aliases: ['render', 'onrender'] },
  { id: 'vps', name: 'VPS (Ubuntu server)', aliases: ['vps', 'digitalocean', 'hetzner'] },
  { id: 'cpanel', name: 'cPanel / shared hosting', aliases: ['cpanel', 'namecheap', 'hostinger'] },
  { id: 'github-pages', name: 'GitHub Pages', aliases: ['github pages', 'github'] },
  { id: 'fly', name: 'Fly.io', aliases: ['fly', 'fly.io'] },
];

describe('makeValue', () => {
  it('makes the right shapes', () => {
    expect(makeValue('hex32')).toMatch(/^[0-9a-f]{64}$/);
    expect(atob(makeValue('b64-32')).length).toBe(32);
    expect(makeValue('password')).toMatch(/^[A-Za-z0-9]{24}$/);
    expect(makeValue('uuid')).toMatch(/^[0-9a-f-]{36}$/);
    expect(makeValue('nope')).toBe('');
    expect(makeValue('hex32')).not.toBe(makeValue('hex32'));
  });
});

describe('buildEnvOutput', () => {
  const vars = [{ name: 'A', required: true }, { name: 'B', required: true }, { name: 'C', required: false }];
  it('writes dotenv, quoting only when needed, skipping blanks', () => {
    expect(buildEnvOutput(vars, { A: 'x', B: 'two words', C: '' })).toBe('A=x\nB="two words"');
    expect(buildEnvOutput(vars, { A: 'p#q' })).toBe('A="p#q"');
  });
  it('escapes for shell one-liners', () => {
    expect(buildEnvOutput(vars, { A: "it's" }, 'heroku')).toBe(`heroku config:set A='it'\\''s'`);
    expect(buildEnvOutput(vars, { A: '1', B: '2' }, 'fly')).toBe("fly secrets set A='1' B='2'");
  });
  it('is empty when nothing is filled', () => {
    expect(buildEnvOutput(vars, {})).toBe('');
  });
  it('lists missing required names', () => {
    expect(missingRequired(vars, { A: 'x' })).toEqual(['B']);
  });
});

describe('matchHost', () => {
  it('matches names, aliases and sentences', () => {
    expect(matchHost('render', HOSTS).id).toBe('render');
    expect(matchHost('I want to use Namecheap', HOSTS).id).toBe('cpanel');
    expect(matchHost('DigitalOcean', HOSTS).id).toBe('vps');
    expect(matchHost('fly.io', HOSTS).id).toBe('fly');
    expect(matchHost('github pages', HOSTS).id).toBe('github-pages');
    expect(matchHost('xy', HOSTS)).toBe(null);
    expect(matchHost('', HOSTS)).toBe(null);
    expect(matchHost('somewhere unknown', HOSTS)).toBe(null);
  });
});

import { describe, it, expect } from 'vitest';
import { parseEnv } from '../lib/parseEnv.js';

describe('parseEnv', () => {
  it('parses plain, quoted, export and commented lines', () => {
    const { vars, skipped } = parseEnv(`# comment
BOT_TOKEN=123:abc
export NAME="my bot"   # trailing
SINGLE='a # b'
URL=https://x.com/a?b=c#frag
EMPTY=
bad line
1BAD=x
`);
    const m = Object.fromEntries(vars.map((v) => [v.key, v.value]));
    expect(m.BOT_TOKEN).toBe('123:abc');
    expect(m.NAME).toBe('my bot');
    expect(m.SINGLE).toBe('a # b');
    expect(m.URL).toBe('https://x.com/a?b=c#frag'); // '#' without a space is part of the value
    expect(m.EMPTY).toBe('');
    expect(skipped).toEqual([7, 8]);
  });

  it('later duplicates win and CRLF works', () => {
    const { vars } = parseEnv('A=1\r\nA=2\r\n');
    expect(vars).toEqual([{ key: 'A', value: '2' }]);
  });

  it('handles escapes in double quotes', () => {
    expect(parseEnv('A="x\\ny\\"z"').vars[0].value).toBe('x\ny"z');
  });
});

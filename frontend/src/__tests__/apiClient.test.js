import { describe, it, expect, vi, beforeEach } from 'vitest';

// mock the telegram module so getInitData is controllable
vi.mock('../telegram/telegram.js', () => ({
  getInitData: () => 'mock_init_data',
}));

import { api } from '../api/client.js';

describe('api client', () => {
  beforeEach(() => {
    global.fetch = vi.fn();
  });

  it('attaches Telegram initData header', async () => {
    global.fetch.mockResolvedValue({
      ok: true,
      json: async () => ({ ok: true }),
    });

    await api.get('/api/test');

    const [, opts] = global.fetch.mock.calls[0];
    expect(opts.headers['X-Telegram-Init-Data']).toBe('mock_init_data');
  });

  it('throws on non-ok response', async () => {
    global.fetch.mockResolvedValue({
      ok: false,
      status: 401,
      json: async () => ({ error: 'Bad auth' }),
    });

    await expect(api.get('/api/test')).rejects.toThrow('Bad auth');
  });
});

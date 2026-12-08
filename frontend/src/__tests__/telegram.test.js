import { describe, it, expect, beforeEach } from 'vitest';
import { getInitData, isInTelegram } from '../telegram/telegram.js';

describe('telegram wrapper', () => {
  beforeEach(() => {
    delete window.Telegram;
  });

  it('returns empty initData when not in Telegram', () => {
    expect(getInitData()).toBe('');
    expect(isInTelegram()).toBe(false);
  });

  it('returns initData when Telegram is present', () => {
    window.Telegram = { WebApp: { initData: 'real_data' } };
    expect(getInitData()).toBe('real_data');
    expect(isInTelegram()).toBe(true);
  });
});

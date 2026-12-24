import type { GuestMessageCheck } from '@soirely/api-client';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { KeptAttempt, SettledAttempt } from './unconfirmedSend.ts';
import { BLANK } from './guestMessages.ts';

const stored = vi.hoisted(() => new Map<string, string>());
vi.mock('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: async (key: string) => stored.get(key) ?? null,
    setItem: async (key: string, value: string) => void stored.set(key, value),
    removeItem: async (key: string) => void stored.delete(key),
    getAllKeys: async () => [...stored.keys()],
    multiRemove: async (keys: string[]) => keys.forEach((key) => stored.delete(key)),
  },
}));

const { forgetAttempts, keepAttempt, keptAttempts, settleAttempt, triedAttempt, watchAttempts } =
  await import('./attemptStore.ts');

const attempt = (key: string): KeptAttempt => ({
  request: { of: '{}', key },
  pressedAt: '2026-12-24T09:00:00.000Z',
  written: { ...BLANK, subject: 'Band call', message: 'Come by five.' },
  check: { people: 2 } as GuestMessageCheck,
  channels: ['email', 'sms'],
  tries: 0,
});

const refused = (key: string): SettledAttempt => ({
  by: 'the page it was sent from',
  state: 'refused',
  request: { of: '{}', key },
  notSent: 'Not sent.',
});

beforeEach(() => stored.clear());

describe('sends kept until their outcome is known (sc-203546)', () => {
  it('gives an attempt back whole, to its own account and event only', async () => {
    await keepAttempt('ada', 'wedding', attempt('one'));

    expect(await keptAttempts('ada', 'wedding')).toEqual([attempt('one')]);
    expect(await keptAttempts('ben', 'wedding')).toEqual([]);
    expect(await keptAttempts('ada', 'party')).toEqual([]);
  });

  it('keeps one entry for an attempt pressed twice, newest attempts first', async () => {
    await Promise.all([
      keepAttempt('ada', 'wedding', attempt('one')),
      keepAttempt('ada', 'wedding', attempt('two')),
      keepAttempt('ada', 'wedding', attempt('one')),
    ]);

    const kept = await keptAttempts('ada', 'wedding');
    expect(kept.map((one) => one.request.key)).toEqual(['two', 'one']);
  });

  it('remembers a lookup that could not tell', async () => {
    await keepAttempt('ada', 'wedding', attempt('one'));
    await triedAttempt('ada', 'wedding', 'one', 1);

    expect((await keptAttempts('ada', 'wedding'))[0]?.tries).toBe(1);
  });

  it('lets a known outcome go, and nothing brings it back', async () => {
    await keepAttempt('ada', 'wedding', attempt('one'));
    await settleAttempt('ada', 'wedding', refused('one'));
    await triedAttempt('ada', 'wedding', 'one', 1);

    expect(stored.size).toBe(0);
  });

  it('tells the page open now what became of an attempt sent from one since left', async () => {
    const told = vi.fn(() => expect(stored.size).toBe(0));
    const elsewhere = vi.fn();
    watchAttempts('ada', 'party', elsewhere);
    watchAttempts('ben', 'wedding', elsewhere);
    const leave = watchAttempts('ada', 'wedding', told);

    await keepAttempt('ada', 'wedding', attempt('one'));
    await settleAttempt('ada', 'wedding', refused('one'));
    expect(told).toHaveBeenCalledExactlyOnceWith(refused('one'));

    leave();
    await settleAttempt('ada', 'wedding', refused('two'));
    expect(told).toHaveBeenCalledOnce();
    expect(elsewhere).not.toHaveBeenCalled();
  });

  it('tells a page of an attempt it read before the outcome came', async () => {
    await keepAttempt('ada', 'wedding', attempt('one'));
    const order: string[] = [];
    watchAttempts('ada', 'wedding', () => order.push('told'));
    const read = keptAttempts('ada', 'wedding').then((kept) => {
      expect(kept).toHaveLength(1);
      order.push('read');
    });
    await Promise.all([read, settleAttempt('ada', 'wedding', refused('one'))]);

    expect(order).toEqual(['read', 'told']);
  });

  it('forgets every attempt at sign-out and leaves the rest of the device alone', async () => {
    stored.set('door', 'kept');
    await keepAttempt('ada', 'wedding', attempt('one'));
    await forgetAttempts();
    await triedAttempt('ada', 'wedding', 'one', 1);

    expect([...stored.keys()]).toEqual(['door']);
  });

  it('reads what is damaged as nothing kept', async () => {
    stored.set('sendAttempts.ada.wedding', '{"half');
    expect(await keptAttempts('ada', 'wedding')).toEqual([]);

    stored.set('sendAttempts.ada.wedding', JSON.stringify([null, { request: {} }, attempt('one')]));
    expect(await keptAttempts('ada', 'wedding')).toEqual([attempt('one')]);
  });
});

import { beforeEach, describe, expect, it, vi } from 'vitest';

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

const { forgetPress, forgetPresses, keepPress, keptPress } = await import('./kitchenPress.ts');

describe('a press of Give final numbers… kept on the device (sc-209019)', () => {
  beforeEach(() => stored.clear());

  it('is found by its account and event alone', async () => {
    await keepPress('u1', 'e1', { key: 'k1', after: 'c1' });

    expect(await keptPress('u1', 'e1')).toEqual({ key: 'k1', after: 'c1' });
    expect(await keptPress('u2', 'e1')).toBeNull();
    expect(await keptPress('u1', 'e2')).toBeNull();
  });

  it('goes once settled, but not for an earlier press', async () => {
    await keepPress('u1', 'e1', { key: 'k2', after: null });
    await forgetPress('u1', 'e1', 'k1');
    expect(await keptPress('u1', 'e1')).toEqual({ key: 'k2', after: null });
    await forgetPress('u1', 'e1', 'k2');
    expect(await keptPress('u1', 'e1')).toBeNull();
  });

  it('goes at sign-out, leaving what is not a press', async () => {
    stored.set('other', 'kept');
    await keepPress('u1', 'e1', { key: 'k1', after: null });
    await forgetPresses();

    expect([...stored.keys()]).toEqual(['other']);
  });

  it('reads damaged storage as no press', async () => {
    stored.set('kitchenPress.u1.e1', '{');

    expect(await keptPress('u1', 'e1')).toBeNull();
  });
});

import { createInstance } from 'i18next';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import en from '../i18n/locales/en.json';
import { refusedShown, showRefused } from './doorRefused.ts';
import {
  acknowledgeRefused,
  forgetDoor,
  keepWaiting,
  keptWaiting,
  loadRefused,
  retireDoor,
  sayRefused,
  settleErased,
} from './doorStore.ts';

const kept = vi.hoisted(() => new Map<string, string>());

vi.mock('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: async (key: string) => kept.get(key) ?? null,
    setItem: async (key: string, value: string) => void kept.set(key, value),
    removeItem: async (key: string) => void kept.delete(key),
    getAllKeys: async () => [...kept.keys()],
    multiSet: async (pairs: [string, string][]) =>
      pairs.forEach(([key, value]) => kept.set(key, value)),
    multiRemove: async (keys: string[]) => keys.forEach((key) => kept.delete(key)),
  },
}));

const INES = { guestId: 'ines', at: '2026-12-23T18:31:00+01:00', by: 'Ama' };
const RUI = { ...INES, guestId: 'rui' };
const BO = { ...INES, guestId: 'bo' };

async function refuse(...arrivals: (typeof INES)[]) {
  await keepWaiting('ama', 'party', arrivals);
  for (const one of arrivals) await settleErased('ama', 'party', one);
  await loadRefused('ama', 'party');
}

/** Force-closed and opened again: only what the device kept is left. */
async function reopen(account = 'ama', event = 'party') {
  showRefused(account, event, { count: 0, said: 0 });
  await loadRefused(account, event);

  return refusedShown(account, event);
}

beforeEach(() => {
  kept.clear();
  showRefused('ama', 'party', { count: 0, said: 0 });
});

describe('offline arrivals refused as their guest was erased (sc-213108)', () => {
  it('leaves the waiting ones for good and keeps a count, naming nobody', async () => {
    await keepWaiting('ama', 'party', [INES, RUI]);
    await settleErased('ama', 'party', INES);

    expect(await keptWaiting('ama', 'party')).toEqual([RUI]);
    expect(await reopen()).toEqual({ count: 1, said: 0 });
    expect(kept.get('doorRefused.ama.party')).toBe('{"count":1,"said":0}');
  });

  it('counts an arrival once, and none taken back while it was out', async () => {
    await refuse(INES);
    await settleErased('ama', 'party', INES);
    await settleErased('ama', 'party', RUI);

    expect((await reopen()).count).toBe(1);
  });

  it('adds later refusals to the total until Got it, across restarts', async () => {
    await refuse(INES);
    await reopen();
    await refuse(RUI, BO);

    expect((await reopen()).count).toBe(3);
    await acknowledgeRefused('ama', 'party', 3);
    expect(refusedShown('ama', 'party').count).toBe(0);
    expect((await reopen()).count).toBe(0);
    await refuse(INES);
    expect(await reopen()).toEqual({ count: 1, said: 0 });
  });

  it('keeps one refused while Got it was being pressed', async () => {
    await refuse(INES);
    await keepWaiting('ama', 'party', [RUI]);
    void settleErased('ama', 'party', RUI);
    await acknowledgeRefused('ama', 'party', 1);

    expect(refusedShown('ama', 'party')).toEqual({ count: 1, said: 0 });
  });

  it('remembers the total said, and owes only an increase', async () => {
    await refuse(INES);
    await sayRefused('ama', 'party', 1);

    expect(await reopen()).toEqual({ count: 1, said: 1 });
    await refuse(RUI, BO);
    expect(await reopen()).toEqual({ count: 3, said: 1 });
  });

  it('holds the count to its own account and event, through a sign-out and an ended access', async () => {
    await refuse(INES);
    await retireDoor('ama', 'party');
    await forgetDoor();

    expect((await reopen('ben')).count).toBe(0);
    expect((await reopen('ama', 'congress')).count).toBe(0);
    expect((await reopen()).count).toBe(1);
  });

  it('says one and many in their own words', async () => {
    const i18n = createInstance();
    await i18n.init({ resources: { en: { translation: en } }, lng: 'en' });
    const said = (count: number) =>
      `${i18n.t('checkIn.refused', { count })}. ${i18n.t('checkIn.refusedWhy', { count })}`;

    expect(said(1)).toBe(
      '1 offline arrival was not recorded. The guest’s details were erased before it could sync. Your other arrivals are not affected.',
    );
    expect(said(2)).toBe(
      '2 offline arrivals were not recorded. The guests’ details were erased before they could sync. Your other arrivals are not affected.',
    );
  });
});

import { type CheckIn, type CheckInGuest, asCheckIn } from '@soirely/api-client';
import { doorRows } from '@soirely/domain';
import { createInstance } from 'i18next';
import { beforeAll, describe, expect, it, vi } from 'vitest';

import en from '../i18n/locales/en.json';
import { scanned } from './doorScan.ts';
import { forgetList, keepList, keptList } from './doorStore.ts';
import { peopleOf, saidOf } from './scanPeople.ts';

vi.mock('@react-native-async-storage/async-storage', () => {
  const kept = new Map<string, string>();
  return {
    default: {
      getItem: (key: string) => Promise.resolve(kept.get(key) ?? null),
      setItem: (key: string, value: string) => Promise.resolve(void kept.set(key, value)),
      removeItem: (key: string) => Promise.resolve(void kept.delete(key)),
    },
  };
});

const i18n = createInstance();
beforeAll(() =>
  i18n.init({
    resources: { en: { translation: en } },
    lng: 'en',
    interpolation: { escapeValue: false },
  }),
);

const ADAEZE: CheckInGuest = {
  id: 'adaeze',
  fullName: 'Adaeze Okafor',
  reply: 'coming',
  repliedAt: '2030-11-01T10:00:00+01:00',
  code: 'a'.repeat(64),
  walkIn: false,
  arrival: null,
  seat: { kind: 'table', name: 'Table 4', section: 'Main hall' },
  companions: [{ id: 'obi', fullName: 'Obi', state: 'coming', arrival: null, seat: null }],
};

const SEATED: CheckIn = {
  state: 'open',
  opensAt: '2030-11-14T14:00:00+01:00',
  timeZone: 'Africa/Lagos',
  seated: true,
  count: { attended: 0, expected: 2 },
  guests: [ADAEZE],
};

function said(checkIn: CheckIn): string {
  const read = scanned(checkIn, ADAEZE.code ?? '');
  if (read.kind !== 'guest') throw new Error('the code should find Adaeze');

  return saidOf(peopleOf(i18n.t, read, checkIn, false, 'en'), false, 'Nothing new.');
}

describe("what the door's scan reads out (sc-60684)", () => {
  it("says each person's seat after their name, and No seat yet for a companion without one", () => {
    expect(said(SEATED)).toBe(
      'Adaeze Okafor, Table 4 · Main hall, Coming. Obi, No seat yet, Companion · Coming',
    );
  });

  it('says no seat at all on an event nobody is seated on', () => {
    expect(said({ ...SEATED, seated: false })).toBe(
      'Adaeze Okafor, Coming. Obi, Companion · Coming',
    );
  });
});

function downloaded(seat: number): CheckIn {
  const checkIn = asCheckIn({
    checkIn: { state: SEATED.state, opensAt: SEATED.opensAt, timeZone: SEATED.timeZone },
    seated: true,
    count: SEATED.count,
    guests: [
      {
        ...ADAEZE,
        seat: { ...ADAEZE.seat, seat },
        companions: [
          {
            ...ADAEZE.companions[0],
            seat: { kind: 'table', name: 'Table 4', seat: 8, section: 'Main hall' },
          },
        ],
      },
    ],
  });
  if (checkIn == null) throw new Error('expected the Check-in response to parse');
  return checkIn;
}

describe('seat lines shown in app Check-in and Scan a code', () => {
  it.each([
    ['Main hall', 'Table 4 · Main hall'],
    [null, 'Table 4'],
  ])('uses %s when a table has no chair', (section, expected) => {
    const checkIn = {
      ...SEATED,
      guests: [{ ...ADAEZE, seat: { kind: 'table' as const, name: 'Table 4', section } }],
    };
    const scan = scanned(checkIn, ADAEZE.code ?? '');
    if (scan.kind !== 'guest') throw new Error('expected to find Adaeze');

    expect(doorRows(i18n.t, checkIn, 'adaeze', 'en')[0]?.seat).toBe(expected);
    expect(peopleOf(i18n.t, scan, checkIn, false, 'en')[0]?.seat).toBe(expected);
  });

  it('shows and announces each person’s own chair', () => {
    const checkIn = downloaded(7);
    expect(doorRows(i18n.t, checkIn, '', 'en').map((person) => person.seat)).toEqual([
      'Table 4, seat 7 · Main hall',
      'Table 4, seat 8 · Main hall',
    ]);
    expect(said(checkIn)).toBe(
      'Adaeze Okafor, Table 4, seat 7 · Main hall, Coming. Obi, Table 4, seat 8 · Main hall, Companion · Coming',
    );
  });

  it('restores the downloaded chair to scan offline until the list is replaced', async () => {
    const savedAt = '2030-11-14T18:00:00+01:00';
    await keepList('event', { checkIn: downloaded(3), savedAt });
    const offline = await keptList('event');
    if (offline == null) throw new Error('expected the downloaded list');
    expect(offline.savedAt).toBe(savedAt);
    expect(said(offline.checkIn)).toContain('Table 4, seat 3 · Main hall');
    expect(said(downloaded(7))).toContain('Table 4, seat 7 · Main hall');

    await forgetList('event');
    expect(await keptList('event')).toBeNull();
  });
});

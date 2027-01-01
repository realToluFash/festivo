import { afterEach, describe, expect, it, vi } from 'vitest';

import { EMPTY_DRAFT } from '../addGuest/guestFormRules.ts';
import { NO_VISIT } from '../overviewStages/overviewStagesVisit.ts';
import { restIn, unsureIn, withRest, withUnsure, withoutRests } from './addingGuestsKept.ts';
import {
  type Asked,
  type Unsure,
  type UnsureBatch,
  afterLeaving,
  answeredAs,
  asked,
  keyOf,
  leftAt,
  sentOn,
  turnedBy,
  without,
} from './addingGuestsUnsure.ts';

const AT = '2026-10-24T08:41:00Z';
const ASKED: Asked = {
  sentAt: '2026-10-24T08:32:00Z',
  checkedAt: null,
  stands: 'unsure',
  answers: ['unknown', 'saved'],
};
const batch = (key: string): Unsure => ({
  ...ASKED,
  batch: { key, rows: [] },
  source: 'contacts',
  draft: null,
});
const guest = (key: string): Unsure => ({
  ...ASKED,
  sent: { event: 'wedding', key, draft: EMPTY_DRAFT },
  named: true,
});

describe.each([
  ['people saved together (AG-03)', batch],
  ['one guest (AD-03)', guest],
])('a save nobody confirmed: %s', (_whose, one) => {
  it('is looked up once however often it is asked about', () => {
    const all = asked([one('a'), one('b')], 'b');

    expect(all.map(({ stands }) => stands)).toEqual(['unsure', 'checking']);
    expect(asked(all, 'b')).toBe(all);
  });

  it('says when it was last checked while nothing is known, and can be asked again', () => {
    const [after] = answeredAs(asked([one('a')], 'a'), 'a', 'unknown', AT);

    expect(after).toMatchObject({ stands: 'unsure', checkedAt: AT, answers: ['saved'] });
  });

  it('goes once it is found saved, and only the one asked about', () => {
    const all = asked([one('a'), one('b')], 'a');

    expect(answeredAs(all, 'a', 'saved', AT).map(keyOf)).toEqual(['b']);
    expect(answeredAs(all, 'b', 'saved', AT)).toBe(all);
  });

  it('stays as not saved until it is reviewed again or added by hand', () => {
    const all = answeredAs(asked([one('a')], 'a'), 'a', 'notSaved', AT);

    expect(all[0]?.stands).toBe('notSaved');
    expect(asked(all, 'a')).toBe(all);
    expect(without(all, 'a')).toEqual([]);
  });

  it('outlasts leaving the event, where contacts still to review do not', () => {
    const rest = { people: [], from: 250, added: 249, leftOut: 1 };
    const visit = withUnsure(withRest(NO_VISIT, 'wedding', rest), 'wedding', [one('a')]);
    const after = withoutRests(visit);

    expect([restIn(visit, 'wedding'), restIn(after, 'wedding')]).toEqual([rest, null]);
    expect(unsureIn(after, 'wedding')).toHaveLength(1);
    expect(withoutRests(after)).toBe(after);
  });
});

describe('the day a save can be looked up for (AG-11, AD-07)', () => {
  const LAST_MINUTE = '2026-10-25T08:31:59Z';
  const UP = '2026-10-25T08:32:00Z';
  const PAST = { stands: 'expired', checkedAt: null, answers: [] };
  const held = {} as NonNullable<UnsureBatch['draft']>;
  const rows: Unsure = { ...(batch('rows') as UnsureBatch), draft: held };

  it.each(['unsure', 'checking'] as const)(
    'ends 24 hours after it was sent, while it is %s',
    (stands) => {
      const all = [guest('a'), rows].map((one) => ({ ...one, stands, checkedAt: AT }));

      expect(turnedBy(all, LAST_MINUTE)).toBe(all);
      expect(turnedBy(all, UP)).toEqual([
        { ...guest('a'), ...PAST, named: false },
        { ...rows, ...PAST, draft: null },
      ]);
    },
  );

  it('ends for each at its own time, and the others stand as they were', () => {
    const later = { ...guest('later'), sentAt: '2026-10-24T08:33:00Z' };
    const all = turnedBy([later, rows], UP);

    expect(all.map(({ stands }) => stands)).toEqual(['unsure', 'expired']);
    expect(all[0]).toBe(later);
    expect(turnedBy(all, UP)).toBe(all);
  });

  it('takes no answer that comes after it, and cannot be asked about again', () => {
    const all = turnedBy(asked([guest('a'), rows], 'a'), UP);

    for (const answer of ['unknown', 'saved', 'notSaved'] as const)
      expect(answeredAs(all, 'a', answer, UP)).toBe(all);
    expect(asked(all, 'a')).toBe(all);
  });

  it('leaves a refusal a refusal, with nobody named', () => {
    const refused = [guest('a'), rows].map((one) => ({ ...one, stands: 'notSaved' as const }));

    expect(turnedBy(refused, UP)).toEqual([{ ...refused[0], named: false }, refused[1]]);
  });

  it('is told of on the list it ended on, and on no later one', () => {
    const later = { ...guest('later'), sentAt: '2026-10-24T08:33:00Z' };
    const all = turnedBy([later, rows], UP);

    expect(afterLeaving(all)).toEqual([later]);
    expect(afterLeaving([later])).toHaveLength(1);
  });
});

describe('whose notice is left once one is dismissed', () => {
  const all = [guest('a'), batch('b'), guest('c')];

  it.each([
    ['a', 'b'],
    ['b', 'c'],
    ['c', 'b'],
  ])('is the one that moves up, or the last: %s, then %s', (gone, left) => {
    expect(leftAt(all, gone)).toBe(left);
  });

  it('is nobody’s after the only one', () => {
    expect(leftAt([guest('a')], 'a')).toBeNull();
  });
});

describe('the day a save was sent on, beside the hours it can be checked for (AD-08)', () => {
  afterEach(() => vi.unstubAllEnvs());

  const LONDON = 'Europe/London';
  const LAGOS = 'Africa/Lagos';
  const SAVES = {
    'in Lagos on 24 Oct at 09:25': [LAGOS, '2026-10-24T08:25:00Z'],
    'in London on 28 Mar at 23:30, the clocks forward': [LONDON, '2026-03-28T23:30:00Z'],
    'in London on 25 Oct at 00:15, the clocks back': [LONDON, '2026-10-24T23:15:00Z'],
  } as const;
  const MOMENTS = [
    ['in Lagos on 24 Oct at 09:25', '2026-10-24T22:59:59Z', 'today', 'unsure'],
    ['in Lagos on 24 Oct at 09:25', '2026-10-24T23:00:00Z', 'yesterday', 'unsure'],
    ['in Lagos on 24 Oct at 09:25', '2026-10-25T08:24:59Z', 'yesterday', 'unsure'],
    ['in Lagos on 24 Oct at 09:25', '2026-10-25T08:25:00Z', 'yesterday', 'expired'],
    ['in Lagos on 24 Oct at 09:25', '2026-10-25T23:00:00Z', 'before', 'expired'],
    [
      'in London on 28 Mar at 23:30, the clocks forward',
      '2026-03-29T11:00:00Z',
      'yesterday',
      'unsure',
    ],
    [
      'in London on 28 Mar at 23:30, the clocks forward',
      '2026-03-29T23:00:00Z',
      'before',
      'unsure',
    ],
    [
      'in London on 28 Mar at 23:30, the clocks forward',
      '2026-03-29T23:30:00Z',
      'before',
      'expired',
    ],
    ['in London on 25 Oct at 00:15, the clocks back', '2026-10-25T12:00:00Z', 'today', 'unsure'],
    ['in London on 25 Oct at 00:15, the clocks back', '2026-10-25T23:15:00Z', 'today', 'expired'],
    [
      'in London on 25 Oct at 00:15, the clocks back',
      '2026-10-26T00:00:00Z',
      'yesterday',
      'expired',
    ],
  ] as const;

  it.each(MOMENTS)('sent %s, at %s: %s and %s, wherever the phone is', (save, now, day, stands) => {
    const [timeZone, sentAt] = SAVES[save];
    const one = { ...guest('a'), sentAt };

    for (const phone of [LONDON, LAGOS, 'America/New_York', 'Pacific/Auckland']) {
      vi.stubEnv('TZ', phone);
      expect(sentOn(one, { now, timeZone })).toBe(day);
      expect(turnedBy([one], now)[0]?.stands).toBe(stands);
    }
  });

  it('is the event’s day, not London’s, for the same minute', () => {
    const one = { sentAt: '2026-10-24T08:25:00Z' };
    const now = '2026-10-24T22:59:00Z';
    const at = (timeZone: string) => sentOn(one, { now, timeZone });

    expect(['America/New_York', LONDON, 'Asia/Dubai'].map(at)).toEqual([
      'today',
      'today',
      'yesterday',
    ]);
  });
});

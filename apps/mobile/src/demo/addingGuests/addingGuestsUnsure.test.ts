import { describe, expect, it } from 'vitest';

import { EMPTY_DRAFT } from '../addGuest/guestFormRules.ts';
import { NO_VISIT } from '../overviewStages/overviewStagesVisit.ts';
import { restIn, unsureIn, withRest, withUnsure, withoutRests } from './addingGuestsKept.ts';
import {
  type Asked,
  type Unsure,
  answeredAs,
  asked,
  keyOf,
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

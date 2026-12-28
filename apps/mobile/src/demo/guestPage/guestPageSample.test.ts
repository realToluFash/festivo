import { formatPhone, phoneE164, readable, startTicks } from '@soirely/domain';
import { describe, expect, it } from 'vitest';

import { countsOf, stateOf, totalsOf } from '../guestList/guestListRules.ts';
import { SORTED, named } from '../guestList/guestListSample.ts';
import { menuOf, partyOf, recorded } from './guestPageRules.ts';
import {
  BISI,
  EMEKA,
  FOLASADE,
  INES,
  JAMAL,
  LISTED,
  SOPHIE,
  detailsOf,
  listedAs,
} from './guestPageSample.ts';
import { STARTS, STATE_KEYS, standsOf, stateHref, stateKeyOf } from './guestPageStates.ts';

const guest = (name: string) => {
  const listed = named(name, LISTED);
  if (listed == null) throw new Error(`${name} is not on the list`);

  return listed;
};

describe('the sample', () => {
  it('has only mobile numbers the app’s own check reads', () => {
    const numbers = LISTED.map((one) => detailsOf(one).mobile).filter((mobile) => mobile != null);

    expect(numbers).toHaveLength(6);
    expect(new Set(numbers).size).toBe(6);
    for (const number of numbers) {
      expect(phoneE164(formatPhone(number), 'GB')).toBe(number);
      expect(readable({ number, country: 'GB' }), number).toBe(true);
    }
    expect(readable({ number: '+44 7700 900123', country: 'GB' })).toBe(false);
  });

  it('keeps every count of the guest list with a household on it', () => {
    expect(totalsOf(LISTED)).toEqual(totalsOf(SORTED));
    expect(countsOf(LISTED)).toEqual(countsOf(SORTED));
    expect(partyOf(detailsOf(guest(SOPHIE)))).toBe('household');
  });

  it('says of each guest what their row on the list says', () => {
    for (const one of LISTED) {
      const details = detailsOf(one);

      expect(listedAs(one, details)).toEqual(one);
      expect(details.companions.map((each) => each.id)).toEqual(
        one.companions.map((each) => each.id),
      );
    }
    expect([INES, EMEKA, JAMAL, BISI, FOLASADE].map((name) => stateOf(guest(name)))).toEqual([
      'coming',
      'noReply',
      'coming',
      'notYetInvited',
      'maybe',
    ]);
  });

  it('starts Record a reply with a held companion ticked, as nobody has said they will not come', () => {
    const emeka = detailsOf(guest(EMEKA));

    expect(emeka.companions.map((one) => one.state)).toEqual(['held']);
    expect([...startTicks(emeka)]).toEqual(emeka.companions.map((one) => one.id));
  });

  it('gives a change on the page to the list', () => {
    const told = recorded(
      detailsOf(guest(EMEKA)),
      { answer: 'coming', how: 'phone', companions: new Set(), holder: true },
      'Folake Adeyemi',
      '2026-10-24T09:41:00+01:00',
    );
    const after = LISTED.map((one) => (one.name === EMEKA ? listedAs(one, told) : one));

    expect(countsOf(after).coming).toBe(countsOf(LISTED).coming + 1);
    expect(countsOf(after).noReply).toBe(countsOf(LISTED).noReply - 1);
  });

  it('holds nobody of a household whose guest is not coming (sc-190518)', () => {
    const told = recorded(
      detailsOf(guest(SOPHIE)),
      { answer: 'notComing', how: 'phone', companions: new Set(), holder: true },
      'Folake Adeyemi',
      '2026-10-24T09:41:00+01:00',
    );
    const before = countsOf(LISTED);
    const after = countsOf(LISTED.map((one) => (one.name === SOPHIE ? listedAs(one, told) : one)));

    expect([before.held, after.held]).toEqual([22, 22]);
    expect(after.notComing).toBe(before.notComing + 1);
  });
});

describe('the states', () => {
  it('opens each on a guest of the list, and on Inês Duarte for one it does not know', () => {
    for (const state of STATE_KEYS) {
      const start = STARTS[state];

      expect(named(start.guest, LISTED), state).not.toBeNull();
      expect(named(start.at, LISTED), state).not.toBeNull();
    }
    expect(stateKeyOf('nothing')).toBe('top');
    expect(STARTS.top.guest).toBe(INES);
    expect(stateHref('no-reply')).toBe('/demo/guest-page?state=no-reply');
  });

  it('opens a menu only where the member has one', () => {
    for (const state of STATE_KEYS) {
      const start = STARTS[state];
      const menu = menuOf(
        start.told(detailsOf(guest(start.guest), start.phase === 'draft')),
        standsOf(start),
      );

      if (start.over === 'menu') expect(menu, state).not.toHaveLength(0);
    }
  });
});

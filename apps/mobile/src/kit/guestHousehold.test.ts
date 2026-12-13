import type { Companion, Guest } from '@soirely/api-client';
import { REPLY_KEY } from '@soirely/domain';
import { createInstance } from 'i18next';
import { describe, expect, it } from 'vitest';

import en from '../i18n/locales/en.json';
import {
  answeredAsHousehold,
  comingWithout,
  holderStartsComing,
  householdCount,
  householdRows,
  nobodyTicked,
  removeRefused,
} from './guestHousehold.ts';

const i18n = createInstance();
void i18n.init({
  lng: 'en',
  resources: { en: { translation: en } },
  interpolation: { escapeValue: false },
});
const t = i18n.t.bind(i18n);

const place = (id: string, fullName: string | null, state: Companion['state']): Companion => ({
  id,
  fullName,
  state,
  coming: state !== 'notComing',
  namedByGuest: false,
});

function chief(reply: Guest['reply'], coming: boolean, states: Companion['state'][]): Guest {
  return {
    id: 'g1',
    fullName: 'Chief Okonkwo-Williams',
    greetAs: null,
    group: null,
    email: null,
    mobile: null,
    language: null,
    chosenLanguage: null,
    messageLanguage: null,
    reply,
    repliedAt: reply === 'noReply' ? null : '2026-12-13T10:00:00+01:00',
    invitation: { at: '2026-12-01T10:00:00+01:00', how: 'whatsapp', by: 'Folake Adeyemi' },
    companions: [
      place('c1', 'Ifeoma Okonkwo-Williams', states[0] ?? 'held'),
      place('c2', 'Kamsi Okonkwo-Williams', states[1] ?? 'held'),
      place('c3', null, states[2] ?? 'held'),
    ],
    invitedAsHousehold: true,
    coming,
  };
}

const words = (guest: Guest) => ({
  head: t('guestList.householdComing', {
    count: householdCount(guest).coming,
    people: householdCount(guest).people,
  }),
  rows: householdRows(guest).map((row) =>
    row.holder
      ? t('guestList.invitationHolderLine', { reply: t(REPLY_KEY[row.state]) })
      : row.state === 'held'
        ? t('guestList.heldCompanion')
        : t('guestList.companionLine', { reply: t(REPLY_KEY[row.state]) }),
  ),
});

describe('a household in the guest’s details (sc-164526)', () => {
  it('reads everybody Coming as 4 of 4, the named guest first', () => {
    expect(words(chief('coming', true, ['coming', 'coming', 'coming']))).toEqual({
      head: '4 of 4 coming',
      rows: [
        'Invitation holder · Coming',
        'Companion · Coming',
        'Companion · Coming',
        'Companion · Coming',
      ],
    });
  });

  it('reads the Chief case as 3 of 4, the named guest Not coming', () => {
    expect(words(chief('coming', false, ['coming', 'coming', 'coming']))).toEqual({
      head: '3 of 4 coming',
      rows: [
        'Invitation holder · Not coming',
        'Companion · Coming',
        'Companion · Coming',
        'Companion · Coming',
      ],
    });
  });

  it('reads Not coming as 0 of 4, everybody Not coming', () => {
    expect(words(chief('notComing', true, ['notComing', 'notComing', 'notComing']))).toEqual({
      head: '0 of 4 coming',
      rows: [
        'Invitation holder · Not coming',
        'Companion · Not coming',
        'Companion · Not coming',
        'Companion · Not coming',
      ],
    });
  });

  it('reads Not sure yet with the named guest Not sure yet and the companions Held', () => {
    const shown = words(chief('maybe', true, ['held', 'held', 'held']));

    expect(shown.head).toBe('0 of 4 coming');
    expect(shown.rows[0]).toBe('Invitation holder · Not sure yet');
    expect(shown.rows.slice(1)).toEqual(Array(3).fill(t('guestList.heldCompanion')));
  });

  it('shows no household before a reply, nor on a guest who isn’t one', () => {
    expect(answeredAsHousehold(chief('noReply', true, []))).toBe(false);
    expect(answeredAsHousehold(chief('coming', false, ['coming']))).toBe(true);
    expect(
      answeredAsHousehold({ ...chief('coming', true, ['coming']), invitedAsHousehold: false }),
    ).toBe(false);
    expect(answeredAsHousehold({ ...chief('coming', true, []), companions: [] })).toBe(false);
  });
});

describe('Record a reply on a household (sc-164526)', () => {
  it('starts the named guest as they are: the Chief case opens on Not coming', () => {
    expect(holderStartsComing(chief('coming', false, ['coming', 'coming', 'coming']))).toBe(false);
    expect(holderStartsComing(chief('noReply', true, []))).toBe(true);
    const { coming: _, ...older } = chief('noReply', true, []);

    expect(holderStartsComing(older)).toBe(true);
  });

  it('refuses Coming only with every row unticked', () => {
    expect(nobodyTicked('coming', false, 0)).toBe(true);
    expect(nobodyTicked('coming', true, 0)).toBe(false);
    expect(nobodyTicked('coming', false, 1)).toBe(false);
    expect(nobodyTicked('notComing', false, 0)).toBe(false);
    expect(nobodyTicked('maybe', false, 0)).toBe(false);
    expect(t('guestList.householdTickWho')).toBe('Tick who is coming, or choose Not coming.');
  });

  it('counts the named guest in the line under Who’s coming', () => {
    expect(t('guestList.householdRecordPlaces', { count: 3, people: 4 })).toBe(
      '3 of 4 coming. Untick anyone who isn’t coming.',
    );
  });
});

describe('Edit’s Remove in the Chief case (sc-164526)', () => {
  const guest = chief('coming', false, ['coming', 'notComing', 'notComing']);
  const kept = (...ids: string[]) => ids.map((id) => ({ id }));

  it('is refused on the last companion on Coming', () => {
    expect(comingWithout(guest)).toBe(true);
    expect(removeRefused(guest, kept('c2', 'c3'))).toBe(true);
    expect(t('guestList.householdComingWithout', { name: guest.fullName })).toBe(
      'Chief Okonkwo-Williams’s household is coming without them. Change the reply first.',
    );
  });

  it('works on anybody else, or with a new place added', () => {
    expect(removeRefused(guest, kept('c1', 'c3'))).toBe(false);
    expect(removeRefused(guest, [{ id: 'c2' }, { id: null }])).toBe(false);
  });

  it('works as before on any guest outside the Chief case', () => {
    expect(removeRefused(chief('coming', true, ['coming']), [])).toBe(false);
    expect(removeRefused(chief('maybe', false, ['held']), [])).toBe(false);
    expect(removeRefused({ ...guest, invitedAsHousehold: false }, kept('c2', 'c3'))).toBe(false);
  });
});

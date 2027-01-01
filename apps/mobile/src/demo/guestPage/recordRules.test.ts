import type { GuestDetails } from '@soirely/api-client';
import { describe, expect, it } from 'vitest';

import { named } from '../guestList/guestListSample.ts';
import {
  ABIMBOLA,
  EMEKA,
  FEMI,
  INES,
  LISTED,
  SOPHIE,
  detailsOf,
  withAnotherPlace,
} from './guestPageSample.ts';
import {
  type Form,
  type PlaceAnswer,
  attendanceOf,
  comingIds,
  givenIn,
  neededOf,
  placeIn,
  startAnswers,
} from './recordRules.ts';

const guest = (name: string): GuestDetails => {
  const listed = named(name, LISTED);
  if (listed == null) throw new Error(`${name} is not on the list`);

  return detailsOf(listed);
};
const idsOf = ({ companions }: GuestDetails) => companions.map(({ id }) => id);
const given = (who: GuestDetails, ...companions: PlaceAnswer[]) => givenIn(who, { companions });
const form = (part: Partial<Form> = {}): Form => ({
  answer: 'coming',
  how: 'phone',
  answers: {},
  holder: true,
  ...part,
});

describe('what each place starts from in Record a reply (sc-190519)', () => {
  it('is nothing where the place was only held', () => {
    expect(startAnswers(guest(EMEKA))).toEqual({});
  });

  it('is nothing where nobody has been invited yet', () => {
    const held = guest(EMEKA);
    const notYet = held.companions.map((one) => ({ ...one, state: 'notYetInvited' as const }));

    expect(startAnswers({ ...held, companions: notYet })).toEqual({});
  });

  it.each(['coming', 'notComing'] as const)('is a companion’s earlier answer: %s', (state) => {
    const answered = guest(INES);
    const [rui] = idsOf(answered);
    const companions = answered.companions.map((one) => ({ ...one, state }));

    expect(startAnswers({ ...answered, companions })).toEqual({ [rui ?? '']: state });
  });

  it('is an answer for everybody in a household, whose ticks are as they were', () => {
    const household = guest(SOPHIE);

    expect(Object.keys(startAnswers(household))).toEqual(idsOf(household));
  });
});

describe('what a Save still needs, in the order the form asks it (sc-190519)', () => {
  const emeka = guest(EMEKA);
  const [adanna = ''] = idsOf(emeka);

  it('is the reply and how it came, before Coming asks about anybody else', () => {
    expect(neededOf(emeka, form({ answer: null, how: null }))).toEqual(['reply', 'how']);
  });

  it('is every place without an answer once the guest is coming, before how it came', () => {
    const two = withAnotherPlace(guest(FEMI));
    const [first = '', second = ''] = idsOf(two);

    expect(neededOf(two, form({ how: null }))).toEqual([
      { place: first },
      { place: second },
      'how',
    ]);
    expect(neededOf(two, form({ answers: { [first]: 'notComing' } }))).toEqual([{ place: second }]);
    expect(neededOf(two, form({ answers: { [first]: 'coming', [second]: 'notComing' } }))).toEqual(
      [],
    );
  });

  it.each(['notComing', 'maybe'] as const)('is no place where the guest answers %s', (answer) => {
    expect(neededOf(emeka, form({ answer }))).toEqual([]);
  });

  it('is nothing more for a guest alone', () => {
    expect(neededOf(guest(ABIMBOLA), form())).toEqual([]);
  });

  it('is somebody ticked in a household, and never one of its places', () => {
    const household = guest(SOPHIE);
    const nobody = given(household, 'notComing');

    expect(neededOf(household, form({ answers: nobody, holder: false }))).toEqual(['household']);
    expect(neededOf(household, form({ answers: nobody }))).toEqual([]);
    expect(neededOf(household, form({ answers: {} }))).toEqual([]);
  });

  it('knows a place from any other question', () => {
    expect([placeIn({ place: adanna }), placeIn('how'), placeIn(undefined)]).toEqual([
      adanna,
      null,
      null,
    ]);
  });
});

describe('who the answers say is coming (sc-190519)', () => {
  const two = withAnotherPlace(guest(FEMI));
  const [first = '', second = ''] = idsOf(two);

  it.each([
    [[], { places: 2, coming: 0, pending: 2 }],
    [['coming'], { places: 2, coming: 1, pending: 1 }],
    [['notComing'], { places: 2, coming: 0, pending: 1 }],
    [['coming', 'notComing'], { places: 2, coming: 1, pending: 0 }],
  ] as const)('counts %j', (answers, counts) => {
    expect(attendanceOf(two, given(two, ...answers))).toEqual(counts);
  });

  it('is only those answered Coming', () => {
    expect([...comingIds({ [first]: 'coming', [second]: 'notComing' })]).toEqual([first]);
  });
});

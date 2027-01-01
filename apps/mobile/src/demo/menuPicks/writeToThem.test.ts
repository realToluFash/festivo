import { describe, expect, it } from 'vitest';

import { blankDraft, draftChip, startOf } from '../messages/MessagesModel.ts';
import { reduceReach } from '../messages/Reach.ts';
import { pickedOf } from '../messages/ToSample.ts';
import { chosenOf } from '../messages/ToAudience.ts';
import { choose, guestSends, menuStart, needsHost, whoHasnt } from './menuPicksModel.ts';
import { allAnswered, leadsOwing, writeActions, writeOffered } from './writeToThem.ts';

const worldAt = (state: Parameters<typeof menuStart>[0]) => menuStart(state).world!;
const names = (world: ReturnType<typeof worldAt>) => leadsOwing(world).map((one) => one.replier);
const opened = (world: ReturnType<typeof worldAt>) =>
  writeActions(leadsOwing(world)).reduce(reduceReach, startOf(null, false));

describe('who Write to them chooses (sc-216604)', () => {
  it('is each party’s lead once, leaving out a party missing only a closed course', () => {
    const world = worldAt('writeToThem');

    expect(names(world)).toEqual(['Bisi Adewale', 'Lucía Ortega', 'Kwame Mensah']);
    expect(whoHasnt(world).map((one) => one.party.replier)).toContain('Camille Dubois');
  });

  it('counts a Menu changed pick whose person is under Needs the host too, until they pick again', () => {
    const world = worldAt('writeToThem');
    const picked = choose(world, 'k3', 'kwame-mensah', { kind: 'kitchen' });

    expect(needsHost(world).map((one) => one.person.name)).toEqual(['Kwame Mensah']);
    expect(needsHost(picked)).toEqual([]);
    expect(names(picked)).toEqual(['Bisi Adewale', 'Lucía Ortega']);
  });

  it('is nobody once everyone who could has answered, or every course has closed', () => {
    expect(names(allAnswered(worldAt('writeToThem')))).toEqual([]);
    expect(names(worldAt('allClosed'))).toEqual([]);
    expect(guestSends(worldAt('allClosed'))).toBeNull();
  });
});

describe('when Write to them is there (sc-216604)', () => {
  it.each([
    ['writeToThem', true],
    ['writeLastBefore', true],
    ['writeLastWhile', true],
    ['populated', true],
    ['writeNobody', false],
    ['writeCannot', false],
    ['readOnly', false],
    ['allClosed', false],
  ] as const)('on %s: %s', (state, there) => {
    const start = menuStart(state);

    expect(writeOffered(start, start.world!)).toBe(there);
  });
});

describe('New message from Write to them (sc-216604)', () => {
  it('has the leads chosen, Subject and Message blank', () => {
    const m = opened(worldAt('writeToThem'));
    const draft = m.draft ?? blankDraft();

    expect(m.open).toEqual({ kind: 'draft' });
    expect(draftChip(draft)).toBe('Choose guests · 3');
    expect(draft.subject).toBe('');
    expect(draft.body).toBe('');
  });

  it('chooses leads the sample’s Choose guests did not list before', () => {
    const world = worldAt('populated');
    const draft = opened(world).draft ?? blankDraft();

    expect(
      pickedOf(chosenOf(draft.audience))
        .map((one) => one.name)
        .sort(),
    ).toEqual(names(world).sort());
  });
});

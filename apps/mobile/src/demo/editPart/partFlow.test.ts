import { describe, expect, it } from 'vitest';

import {
  type Answer,
  FRESH,
  type Refusal,
  answered,
  locks,
  mayAnswer,
  read,
  savesOn,
  serverOf,
} from './partFlow.ts';
import { latestOf, refusedNow } from './partLatest.ts';
import { TOLD } from '../overviewStages/overviewStagesSample.ts';

const after = (refusal: Refusal) => answered({ ...FRESH, waits: 'save' }, refusal);

describe('Save after a refusal', () => {
  it.each([
    ['notSaved', true, false],
    ['changed', false, false],
    ['inUse', false, false],
    ['forbidden', false, true],
    ['gone', false, true],
    ['ended', false, true],
  ] as const)('%s: Save %s, locked %s', (refusal, saves, locked) => {
    expect(savesOn(after(refusal), true)).toBe(saves);
    expect(locks(after(refusal))).toBe(locked);
  });

  it('rests until something differs, and while anything is on its way', () => {
    expect(savesOn(FRESH, false)).toBe(false);
    expect(savesOn(FRESH, true)).toBe(true);
    expect(savesOn({ ...FRESH, waits: 'save' }, true)).toBe(false);
    expect(savesOn({ ...FRESH, waits: 'latest' }, true)).toBe(false);
  });
});

describe('the latest version', () => {
  const reading = { ...after('changed'), waits: 'latest' as const };

  it('keeps the refusal where it did not load', () => {
    expect(read(reading, 'notRead')).toEqual({ waits: null, refusal: 'changed', notRead: true });
    expect(savesOn(read(reading, 'notRead'), true)).toBe(false);
  });

  it('starts afresh once it has', () => {
    expect(read(reading, 'moved')).toEqual(FRESH);
  });

  it('is an end an hour later, an event that is over, or one called off before it began', () => {
    const { event, now } = TOLD.planning;

    expect(latestOf('moved')(TOLD.planning).event.endsAt).toBe('2026-11-07T16:00:00.000Z');
    expect(Date.parse(latestOf('over')(TOLD.planning).now)).toBeGreaterThan(
      Date.parse(event.endsAt),
    );
    expect(latestOf('calledOff')(TOLD.planning).event).toMatchObject({
      status: 'ended',
      concludedAt: now,
    });
  });

  it('is not the event’s news where a save was refused for another reason', () => {
    expect(refusedNow('forbidden')(TOLD.planning)).toBe(TOLD.planning);
    expect(refusedNow('ended')(TOLD.planning).event).toBe(TOLD.planning.event);
    expect(refusedNow('ended')(TOLD.planning).now).not.toBe(TOLD.planning.now);
  });
});

it('keeps the end of the event to Dates, and amounts recorded to Currency', () => {
  const ownOf = (answer: Answer) =>
    (['name', 'dates', 'currency', 'replyBy'] as const).filter((part) => mayAnswer(part, answer));

  expect(ownOf('ended')).toEqual(['dates']);
  expect(ownOf('inUse')).toEqual(['currency']);
  expect(ownOf('gone')).toHaveLength(4);
});

it('gives each visit answers of its own', () => {
  const saves = ['notSaved'] as const;
  serverOf(saves).saves.shift();

  expect(serverOf(saves).saves).toEqual(['notSaved']);
});

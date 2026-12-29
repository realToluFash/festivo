import { describe, expect, it } from 'vitest';

import { ALLOWANCE } from './assistantDraft.ts';
import {
  LEFT_REASON,
  RUN_STATE_NAMES,
  acceptAll,
  acceptName,
  acceptOne,
  afterDraft,
  allLeftOut,
  discardLine,
  discardRest,
  discardedWords,
  draftLines,
  everyReason,
  heldTo200,
  itemFor,
  leftOutBy,
  lookedAtRun,
  proposalFor,
  runStart,
  undoLines,
} from './runningOrder.ts';
import { HOME_READER, MOST_ITEMS, atLimit, sampleItems } from './schedule.ts';

const items = sampleItems();
const lineOf = (key: string) => {
  const line = proposalFor('draft', items)?.lines.find((one) => one.key === key);
  if (line == null) throw new Error(key);

  return line;
};

describe('the running-order proposal (sc-3995)', () => {
  it('lists its lines in time order, after midnight last', () => {
    const lines = proposalFor('draft', items)?.lines ?? [];
    expect(lines.map((one) => one.key)).toEqual([
      'signing',
      'photos',
      'cake',
      'speeches',
      'sendoff',
    ]);
  });

  it('names Accept with its line and its start', () => {
    expect(acceptName(lineOf('speeches'), '2026-11-06', HOME_READER)).toBe(
      'Accept Speeches, 19:10',
    );
    expect(acceptName(lineOf('sendoff'), '2026-11-06', HOME_READER)).toBe(
      'Accept Send-off, Sat 00:45',
    );
  });

  it('saves a new item with Fixed time and Show to guests off, no note and no course', () => {
    const made = itemFor(lineOf('cake'), 'x');
    expect(made).toMatchObject({
      fixed: false,
      guests: false,
      note: null,
      course: null,
      place: 'Ballroom',
    });
  });

  it('moves only Starts and Lasts of a change, its note and flags as they were', () => {
    const before = items.find((one) => one.id === 'speeches');
    const after = itemFor(lineOf('speeches'), 'speeches');
    expect(after).toEqual({ ...before, starts: '2026-11-06T19:10', lasts: 40 });
  });

  it('leaves out a line outside the event’s times, one over the limits and a move of a fixed time', () => {
    const proposal = everyReason(items);
    expect(proposal.leftOut.map((one) => one.reason)).toEqual([
      'outside',
      'limits',
      'fixed',
      'incomplete',
      'outOfReach',
    ]);
    expect(leftOutBy(lineOf('cake'))).toBeNull();
  });

  it('keeps the earliest new items at 200 and leaves out the rest', () => {
    const { kept, over } = heldTo200(draftLines(items), MOST_ITEMS - 2);
    expect(kept.filter((one) => one.kind === 'new').map((one) => one.key)).toEqual([
      'signing',
      'cake',
    ]);
    expect(over.map((one) => one.key)).toEqual(['sendoff']);
    expect(
      everyReason(atLimit().slice(0, MOST_ITEMS - 2)).leftOut.map((one) => one.reason),
    ).toContain('over');
  });

  it('shows the time and title of a line the schedule’s rules left out, and nothing of sc-3985’s two', () => {
    const left = everyReason(items).leftOut;
    expect(left.find((one) => one.reason === 'fixed')?.shown?.title).toBe('Ceremony');
    expect(left.find((one) => one.reason === 'outOfReach')?.shown).toBeNull();
    expect(LEFT_REASON.over).toBe('the schedule would pass 200 items');
  });

  it('proposes nothing for a speech before dinner when there is no dinner', () => {
    expect(
      proposalFor(
        'speech',
        items.filter((one) => one.id !== 'dinner'),
      ),
    ).toBeNull();
    expect(proposalFor('speech', items)?.lines.map((one) => one.key)).toEqual(['speech', 'dinner']);
  });

  it('does not charge a draft whose every line was left out', () => {
    expect(afterDraft(ALLOWANCE.included, allLeftOut(items)).included).toBe(12);
    expect(afterDraft(ALLOWANCE.included, proposalFor('draft', items)).included).toBe(11);
  });

  it('reads Looked at as the event’s details and the schedule’s count', () => {
    expect(lookedAtRun(12, 'en-GB')).toEqual(['the event’s details', '12 schedule items']);
    expect(lookedAtRun(1, 'en-GB')[1]).toBe('1 schedule item');
    expect(lookedAtRun(0, 'en-GB')[1]).toBe('no schedule items');
  });
});

describe('accepting (sc-3995)', () => {
  it('refuses a change to an item changed since (412), alone', () => {
    const moved = items.map((one) =>
      one.id === 'photos' ? { ...one, starts: '2026-11-06T15:20' } : one,
    );
    expect(acceptOne(moved, lineOf('photos'), 'x').line.at).toBe('changed');
    expect(acceptOne(moved, lineOf('speeches'), 'x').line.at).toBe('saved');
  });

  it('refuses a change to an item deleted since (404)', () => {
    const gone = items.filter((one) => one.id !== 'speeches');
    expect(acceptOne(gone, lineOf('speeches'), 'x').line.at).toBe('deleted');
  });

  it('refuses a new item once the schedule holds 200 (409)', () => {
    expect(acceptOne(atLimit(), lineOf('cake'), 'x').line.at).toBe('limit');
  });

  it('saves every open line on Accept all and keeps the refused one', () => {
    const moved = items.map((one) =>
      one.id === 'photos' ? { ...one, starts: '2026-11-06T15:20' } : one,
    );
    const lines = proposalFor('draft', items)?.lines ?? [];
    const done = acceptAll(moved, lines, (line) => `n-${line.key}`);
    expect(done.lines.map((one) => one.at)).toEqual([
      'added',
      'changed',
      'added',
      'saved',
      'added',
    ]);
    expect(done.items).toHaveLength(items.length + 3);
  });

  it('undoes what Accept saved, and says which it could not put back', () => {
    const lines = proposalFor('draft', items)?.lines ?? [];
    const done = acceptAll(items, lines, (line) => `n-${line.key}`);
    const touched = done.items.map((one) =>
      one.id === 'speeches' ? { ...one, starts: '2026-11-06T19:20' } : one,
    );
    const back = undoLines(
      touched,
      done.lines,
      done.lines.map((one) => one.key),
    );
    expect(back.notBack).toEqual(['Speeches']);
    expect(back.items.filter((one) => one.id.startsWith('n-'))).toHaveLength(0);
    expect(back.items.find((one) => one.id === 'photos')?.starts).toBe('2026-11-06T15:00');
    const speeches = back.lines.find((one) => one.key === 'speeches');
    expect(speeches).toMatchObject({ at: 'saved', notBack: true });
  });

  it('opens each line it undid again, with no saved item, and accepts a change again', () => {
    const lines = proposalFor('draft', items)?.lines ?? [];
    const done = acceptAll(items, lines, (line) => `n-${line.key}`);
    const back = undoLines(
      done.items,
      done.lines,
      done.lines.map((one) => one.key),
    );
    expect(back.lines.map((one) => one.at)).toEqual(['open', 'open', 'open', 'open', 'open']);
    expect(back.lines.every((one) => one.saved == null && !one.notBack)).toBe(true);
    expect(back.lines.find((one) => one.key === 'cake')?.itemId).toBeNull();
    expect(back.opened).toEqual(['signing', 'photos', 'cake', 'speeches', 'sendoff']);
    expect(back.items).toEqual(items);
    const again = acceptOne(
      back.items,
      back.lines.find((one) => one.key === 'photos') ?? lineOf('photos'),
      'x',
    );
    expect(again.line.at).toBe('saved');
  });

  it('refuses a change accepted again after Undo once someone changes it since (412)', () => {
    const done = acceptOne(items, lineOf('photos'), 'x');
    const back = undoLines(done.items, [done.line], ['photos']);
    const moved = back.items.map((one) =>
      one.id === 'photos' ? { ...one, starts: '2026-11-06T15:20' } : one,
    );
    expect(acceptOne(moved, back.lines[0] ?? lineOf('photos'), 'x').line.at).toBe('changed');
  });
});

describe('the card’s Discard (sc-3995)', () => {
  it('takes every open and refused line off and says nothing changed when nothing was saved', () => {
    const proposal = proposalFor('draft', items);
    if (proposal == null) throw new Error('draft');
    const refused = {
      ...proposal,
      lines: proposal.lines.map((one) =>
        one.key === 'photos' ? { ...one, at: 'changed' as const } : one,
      ),
    };
    const after = discardRest(refused);
    expect(after.lines).toHaveLength(0);
    expect(discardedWords(after)).toBe('Every line was discarded. Nothing changed.');
  });

  it('keeps a line already Added and says the rest was discarded', () => {
    const proposal = proposalFor('draft', items);
    if (proposal == null) throw new Error('draft');
    const done = acceptOne(items, lineOf('cake'), 'x');
    const after = discardRest({
      ...proposal,
      lines: proposal.lines.map((one) => (one.key === 'cake' ? done.line : one)),
    });
    expect(after.lines.map((one) => [one.key, one.at])).toEqual([['cake', 'added']]);
    expect(discardedWords(after)).toBe('The rest of this draft was discarded.');
  });

  it('says every line was discarded, not that nothing was charged, when the last open line beside left-out lines is discarded', () => {
    const proposal = runStart('runLeftOut').proposal;
    if (proposal == null || proposal.leftOut.length === 0) throw new Error('runLeftOut');
    const after = proposal.lines.reduce((now, line) => discardLine(now, line.key), proposal);
    expect(after.lines).toHaveLength(0);
    expect(discardedWords(after)).toBe('Every line was discarded. Nothing changed.');
  });

  it('keeps an Added line when the last open one is discarded', () => {
    const proposal = proposalFor('draft', items);
    if (proposal == null) throw new Error('draft');
    const done = acceptOne(items, lineOf('cake'), 'x');
    const saved = { ...proposal, lines: [done.line] };
    const after = discardLine({ ...saved, lines: [...saved.lines, lineOf('photos')] }, 'photos');
    expect(after.lines.map((one) => one.key)).toEqual(['cake']);
    expect(discardedWords(after)).toBeNull();
  });
});

describe('the demo’s states (sc-3995)', () => {
  it('starts every state', () => {
    RUN_STATE_NAMES.forEach((state) => expect(runStart(state).name.startsWith(state)).toBe(true));
  });

  it('draws Undo with the other four open again and Signing still Added', () => {
    const lines = runStart('runUndo').proposal?.lines ?? [];
    expect(lines.map((one) => [one.key, one.at])).toEqual([
      ['signing', 'added'],
      ['photos', 'open'],
      ['cake', 'open'],
      ['speeches', 'open'],
      ['sendoff', 'open'],
    ]);
  });

  it('draws the undo refused with Speeches Saved and not put back, the rest open', () => {
    const lines = runStart('runUndoRefused').proposal?.lines ?? [];
    expect(lines.find((one) => one.key === 'speeches')).toMatchObject({
      at: 'saved',
      notBack: true,
    });
    expect(lines.filter((one) => one.at === 'open')).toHaveLength(4);
  });

  it('draws the card’s Discard in both forms', () => {
    expect(runStart('runDiscarded').proposal?.discarded).toBe('all');
    const after = runStart('runDiscardedAfterSave').proposal;
    expect(after?.discarded).toBe('rest');
    expect(after?.lines.map((one) => one.key)).toEqual(['cake']);
  });

  it('shows no chips and no card to a reader without manage', () => {
    const start = runStart('runExplainsOnly');
    expect(start.manage).toBe(false);
    expect(start.proposal).toBeNull();
  });
});

import { describe, expect, it } from 'vitest';

import { ALLOWANCE, charged } from '../enquiries/AssistantDraftModel.ts';
import {
  LEFT_FR,
  LEFT_REASON,
  MOST_ITEMS,
  RO,
  RUN_STATE_NAMES,
  acceptAll,
  acceptOne,
  afterDraft,
  allLeftOut,
  atLimit,
  chipAsked,
  discardLine,
  discardRest,
  discardedWords,
  everyReason,
  inTimeOrder,
  isOpen,
  lookedAtRun,
  openCount,
  photosMoved,
  proposalFor,
  runStart,
  runStateOf,
  sampleItems,
  speechesMoved,
  undoLines,
  whenOf,
  whoOf,
} from './runningOrder.ts';

const ids = (line: { key: string }) => `new-${line.key}`;
const draft = () => {
  const items = sampleItems();
  const proposal = proposalFor('draft', items);
  if (proposal == null) throw new Error('no draft');
  return { items, proposal };
};

describe('the draft', () => {
  it('adds and moves in time order, and never touches a Fixed time item', () => {
    const { proposal } = draft();
    const keys = proposal.lines.map((line) => line.key);

    expect(keys).toEqual(['signing', 'photos', 'cake', 'speeches', 'sendoff']);
    expect(proposal.lines.every((line) => line.from?.fixed !== true)).toBe(true);
    expect(inTimeOrder(proposal.lines)).toEqual(proposal.lines);
  });

  it('writes a start after midnight with its weekday, and Main and No owner when there are none', () => {
    const { proposal } = draft();
    const sendoff = proposal.lines.find((line) => line.key === 'sendoff');
    const speech = proposalFor('speech', sampleItems())?.lines.find(
      (line) => line.key === 'speech',
    );

    expect(sendoff && whenOf(sendoff, '2026-11-06', 'en-GB')).toBe('Sat 00:45');
    expect(speech && whoOf(speech)).toBe('Ballroom · No owner');
  });

  it('has nothing to place with no dinner, and is not charged for it', () => {
    const items = sampleItems().filter((one) => one.id !== 'dinner');

    expect(proposalFor('speech', items)).toBeNull();
    expect(afterDraft(ALLOWANCE.included, null)).toEqual(ALLOWANCE.included);
  });

  it('drafts from a typed question only when it asks for one', () => {
    expect(chipAsked('Draft the running order')).toBe('draft');
    expect(chipAsked('Fit a speech in')).toBe('speech');
    expect(chipAsked('When do guests arrive?')).toBeNull();
  });
});

describe('left out', () => {
  it('shows each of the four rules on its line, and sc-3985’s two alone', () => {
    const items = atLimit().slice(0, MOST_ITEMS - 2);
    const proposal = everyReason(items);
    const reasons = proposal.leftOut.map((one) => one.reason);

    expect(new Set(reasons)).toEqual(
      new Set(['outside', 'limits', 'fixed', 'over', 'incomplete', 'outOfReach']),
    );
    expect(proposal.leftOut.filter((one) => one.shown == null).map((one) => one.reason)).toEqual([
      'incomplete',
      'outOfReach',
    ]);
  });

  it('keeps the earliest new items at 200', () => {
    const proposal = everyReason(atLimit().slice(0, MOST_ITEMS - 2));
    const kept = proposal.lines.filter((line) => line.kind === 'new').map((line) => line.key);

    expect(kept).toEqual(['signing', 'cake']);
    expect(proposal.leftOut.find((one) => one.reason === 'over')?.shown?.title).toBe('Send-off');
  });

  it('charges nothing when every line is left out', () => {
    const proposal = allLeftOut(sampleItems());

    expect(proposal.lines).toEqual([]);
    expect(afterDraft(ALLOWANCE.included, proposal)).toEqual(ALLOWANCE.included);
    expect(afterDraft(ALLOWANCE.included, draft().proposal)).toEqual(charged(ALLOWANCE.included));
  });

  it('has the fr placeholder and every English reason', () => {
    expect(LEFT_FR.outOfReach.length).toBe(45);
    expect(LEFT_FR.label).toBe('Hors proposition\u00a0:');
    expect(Object.keys(LEFT_REASON)).toHaveLength(6);
  });
});

describe('accepting', () => {
  it('refuses a line alone: changed since, deleted since, and the limit', () => {
    const { items, proposal } = draft();
    const photos = proposal.lines.find((line) => line.key === 'photos');
    const speeches = proposal.lines.find((line) => line.key === 'speeches');
    const cake = proposal.lines.find((line) => line.key === 'cake');
    if (photos == null || speeches == null || cake == null) throw new Error('lines');

    expect(acceptOne(photosMoved(items), photos, 'x').line.at).toBe('changed');
    expect(
      acceptOne(
        items.filter((one) => one.id !== 'speeches'),
        speeches,
        'x',
      ).line.at,
    ).toBe('deleted');
    expect(acceptOne(atLimit(), cake, 'x').line.at).toBe('limit');
  });

  it('saves a new item with Fixed time and Show to guests off, and a change in Starts and Lasts only', () => {
    const { items, proposal } = draft();
    const done = acceptAll(items, proposal.lines, ids);
    const signing = done.items.find((one) => one.id === 'new-signing');
    const photos = done.items.find((one) => one.id === 'photos');

    expect(signing).toMatchObject({ fixed: false, guests: false, note: null, course: null });
    expect(photos).toMatchObject({ starts: '2026-11-06T15:05', lasts: 55, place: 'Garden' });
    expect(done.lines.every((line) => line.at === 'added' || line.at === 'saved')).toBe(true);
  });

  it('saves the rest when Accept all meets one refused line', () => {
    const { items, proposal } = draft();
    const done = acceptAll(photosMoved(items), proposal.lines, ids);

    expect(done.lines.filter((line) => line.saved != null)).toHaveLength(4);
    expect(done.lines.find((line) => line.key === 'photos')?.at).toBe('changed');
  });
});

describe('undo and discard', () => {
  it('opens each undone line again, and accepting it again saves', () => {
    const { items, proposal } = draft();
    const done = acceptAll(items, proposal.lines, ids);
    const back = undoLines(
      done.items,
      done.lines,
      done.lines.map((line) => line.key),
    );

    expect(back.items).toEqual(items);
    expect(back.lines.every(isOpen)).toBe(true);
    const again = acceptAll(back.items, back.lines, ids);
    expect(again.lines.every((line) => line.saved != null)).toBe(true);
  });

  it('leaves an item changed since the save as it stands, and says so', () => {
    const { items, proposal } = draft();
    const done = acceptAll(items, proposal.lines, ids);
    const back = undoLines(
      speechesMoved(done.items),
      done.lines,
      done.lines.map((line) => line.key),
    );

    expect(back.notBack).toEqual(['Speeches']);
    expect(back.lines.find((line) => line.key === 'speeches')).toMatchObject({
      at: 'saved',
      notBack: true,
    });
  });

  it('has the card’s Discard in its two forms', () => {
    const { items, proposal } = draft();
    const cake = proposal.lines.find((line) => line.key === 'cake');
    if (cake == null) throw new Error('cake');
    const one = acceptOne(items, cake, 'x').line;
    const after = {
      ...proposal,
      lines: proposal.lines.map((line) => (line.key === 'cake' ? one : line)),
    };

    expect(discardedWords(discardRest(proposal))).toBe(RO.allDiscarded);
    expect(discardedWords(discardRest(after))).toBe(RO.restDiscarded);
    expect(discardRest(after).lines.map((line) => line.key)).toEqual(['cake']);
  });

  it('says every line was discarded when the last open line beside left-out lines is discarded', () => {
    const proposal = runStart('runLeftOut').proposal;
    if (proposal == null || proposal.leftOut.length === 0) throw new Error('runLeftOut');
    const after = proposal.lines.reduce((now, line) => discardLine(now, line.key), proposal);
    expect(after.lines).toHaveLength(0);
    expect(discardedWords(after)).toBe(RO.allDiscarded);
  });
});

describe('the words', () => {
  it('counts Looked at as the locale groups numbers', () => {
    expect(lookedAtRun(0, 'en-GB')).toEqual(['the event’s details', 'no schedule items']);
    expect(lookedAtRun(1, 'en-GB')[1]).toBe('1 schedule item');
    expect(lookedAtRun(1200, 'en-GB')[1]).toBe('1,200 schedule items');
  });

  it('counts the bar’s open lines in one line', () => {
    expect(RO.bar(4)).toBe('Assistant has 4 changes for the schedule');
    expect(openCount(draft().proposal)).toBe(5);
    expect(openCount(null)).toBe(0);
  });
});

describe('the states', () => {
  it('builds every state, and an unknown one is the empty panel', () => {
    RUN_STATE_NAMES.forEach((state) => expect(runStart(state).name).not.toBe(''));
    expect(runStateOf('nonsense')).toBe('runEmpty');
  });

  it('shows no chips and no proposal for a reader, and Questions only with drafting off', () => {
    expect(runStart('runExplainsOnly').manage).toBe(false);
    expect(runStart('runQuestionsOnly').draftingOn).toBe(false);
    expect(runStart('runQuestionsOnlyOwner').canBuy).toBe(true);
  });

  it('opens Undo’s lines again and leaves Signing added', () => {
    const lines = runStart('runUndo').proposal?.lines ?? [];

    expect(lines.find((line) => line.key === 'signing')?.at).toBe('added');
    expect(lines.filter(isOpen)).toHaveLength(4);
  });
});

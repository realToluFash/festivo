import { ApiError, type AssistantTools, type ScheduleItem } from '@soirely/api-client';
import type { TFunction } from 'i18next';
import { describe, expect, it } from 'vitest';

import en from '../i18n/locales/en.json';
import {
  type RunCard,
  type RunLine,
  RUN_TOOL,
  acceptName,
  addedDetails,
  cardDay,
  changedDetails,
  costWords,
  dayWords,
  discardLine,
  discardRest,
  discardedWords,
  landedWords,
  leftShownWords,
  nextOpen,
  nothingToAccept,
  offerOf,
  openCount,
  refused,
  refusedAt,
  refusedWords,
  runCardOf,
  savedLine,
  scheduleResources,
  settledOutcome,
  shownLines,
  undoneLine,
  whenWords,
  whoWords,
  withLine,
} from './runningOrderDraft.ts';

const t = ((key: string, values: Record<string, unknown> = {}) => {
  const [space, name] = key.split('.') as [string, string];
  const words = (en as unknown as Record<string, Record<string, string>>)[space] ?? {};
  const count = values.count;
  const found =
    typeof count === 'number' ? words[`${name}_${count === 1 ? 'one' : 'other'}`] : words[name];

  return (found ?? key).replace(/\{\{(\w+)(?:, number)?\}\}/gu, (_, slot: string) =>
    String(values[slot]),
  );
}) as unknown as TFunction;

const LOCALE = 'en-GB';
const EVENT = 'evt-1';

const part = (over: Record<string, unknown>) => ({
  eventId: EVENT,
  itemId: '',
  version: 0,
  startsAt: '2026-11-06T14:45',
  lengthMinutes: 15,
  title: 'Signing the register',
  place: '',
  ownerName: 'Father Okafor',
  ownerRole: 'Officiant',
  wasStartsAt: '',
  wasLengthMinutes: -1,
  ...over,
});

const RESULT = {
  parts: [
    part({}),
    part({
      itemId: 'photos',
      version: 3,
      startsAt: '2026-11-06T15:05',
      lengthMinutes: 55,
      title: 'Photos',
      place: 'Garden',
      ownerName: 'Dayo Bello',
      ownerRole: 'Photographer',
      wasStartsAt: '2026-11-06T15:00',
      wasLengthMinutes: 60,
    }),
    part({
      startsAt: '2026-11-07T00:45',
      title: 'Send-off',
      place: 'Garden',
      ownerName: '',
      ownerRole: '',
    }),
  ],
  leftOut: [
    {
      part: part({ startsAt: '2026-11-05T05:30', title: 'Venue walk-through' }),
      reason: 'it starts outside the event’s times',
    },
    {
      part: { itemId: 'gone', startsAt: '2026-11-06T10:00', lengthMinutes: 5 },
      reason: 'it names something you can’t see here',
    },
    { part: { title: 'Half a line' }, reason: 'it was incomplete' },
  ],
};

const drafted = (): RunCard => runCardOf({ interactionId: 'i-1' }, 'call-1', RESULT);
const lineAt = (card: RunCard, key: string): RunLine =>
  card.lines.find((line) => line.key === key) as RunLine;

const item = (over: Partial<ScheduleItem> = {}): ScheduleItem => ({
  id: 'photos',
  title: 'Photos',
  startsAt: '2026-11-06T15:00:00+01:00',
  startedAt: null,
  endedAt: null,
  skipped: false,
  day: '2026-11-06',
  lengthMinutes: 60,
  place: 'Garden',
  ownerName: 'Dayo Bello',
  ownerRole: 'Photographer',
  note: 'Family first',
  fixedTime: false,
  showToGuests: true,
  course: null,
  courseNotice: false,
  version: 3,
  ...over,
});

const refusal = (status: number, code: string) =>
  new ApiError({ type: `https://soirely.com/errors/${code}`, title: code, status } as never);

describe('where it is offered', () => {
  const tools = (on: boolean, names: string[] = [RUN_TOOL]): AssistantTools => ({
    tools: names,
    drafting: {
      on,
      includedLeft: 12,
      includedTotal: 100,
      creditsPerDraft: 13,
      creditsLeft: 240,
      backOn: on ? null : '2026-12-01',
    },
  });

  it('gives chips to run_of_show.manage, Questions only out of drafts, and Explains only to a reader', () => {
    expect(offerOf({ manage: true, tools: tools(true) })).toBe('chips');
    expect(offerOf({ manage: true, tools: tools(false) })).toBe('questionsOnly');
    expect(offerOf({ manage: false, tools: tools(true) })).toBe('explainsOnly');
    expect(offerOf({ manage: true, tools: tools(true, []) })).toBe('explainsOnly');
    expect(offerOf({ manage: true, tools: null })).toBe('loading');
  });

  it('reads the event and its schedule, and nothing else', () => {
    expect(scheduleResources(EVENT, true)).toEqual([
      'soirely://events/evt-1',
      'soirely://events/evt-1/schedule',
    ]);
  });

  it('words the cost line in sc-3989’s numbers, and none without a cap', () => {
    const meter = tools(true).drafting;
    expect(costWords(t, meter)).toBe('12 of 100 included drafts left this month');
    expect(costWords(t, { ...meter, includedLeft: 0 })).toBe(
      'A draft costs 13 credits · 240 credits left',
    );
    expect(costWords(t, { ...meter, includedTotal: 'unlimited' })).toBeNull();
  });
});

describe('the card from the propose result', () => {
  it('lists new items and changes in time order, each open', () => {
    const card = drafted();

    expect(card.lines.map((line) => [line.title, line.kind, line.at])).toEqual([
      ['Signing the register', 'new', 'open'],
      ['Photos', 'change', 'open'],
      ['Send-off', 'new', 'open'],
    ]);
    expect(card.callId).toBe('call-1');
    expect(landedWords(t, card)).toBe('3 changes for the schedule');
  });

  it('writes a start after midnight with its weekday, and Main and No owner when there are none', () => {
    const card = drafted();
    const day = cardDay(card);

    expect(day).toBe('2026-11-06');
    expect(dayWords(day, LOCALE)).toBe('Fri 6 Nov');
    expect(whenWords(t, lineAt(card, '2').startsAt, day, LOCALE)).toBe('Sat 00:45');
    expect(whoWords(t, lineAt(card, '0'))).toBe('Main · Officiant · Father Okafor');
    expect(whoWords(t, lineAt(card, '2'))).toBe('Garden · No owner');
  });

  it('names each Accept with its line and the start it proposes', () => {
    const card = drafted();

    expect(acceptName(t, lineAt(card, '1'), cardDay(card), LOCALE)).toBe('Accept Photos, 15:05');
  });

  it('shows the day, time and title for the schedule’s reasons, and the reason alone for sc-3985’s two', () => {
    const card = drafted();

    expect(card.leftOut.map((one) => leftShownWords(t, one, LOCALE))).toEqual([
      'Thu 5 Nov, 05:30 · Venue walk-through',
      null,
      null,
    ]);
    expect(card.leftOut.map((one) => one.reason)).toContain('it was incomplete');
  });

  it('has nothing to accept when every line was left out', () => {
    const card = runCardOf({ interactionId: 'i' }, 'c', { parts: [], leftOut: RESULT.leftOut });

    expect(nothingToAccept(card)).toBe(true);
    expect(landedWords(t, card)).toBe('Nothing to accept');
    expect(settledOutcome(card)).toBeNull();
  });
});

describe('what Accept sends', () => {
  it('adds a new item with Fixed time and Show to guests off, no note and no course', () => {
    expect(addedDetails(lineAt(drafted(), '0'))).toEqual({
      title: 'Signing the register',
      startsAt: '2026-11-06T14:45',
      lengthMinutes: 15,
      place: null,
      ownerName: 'Father Okafor',
      ownerRole: 'Officiant',
      note: null,
      fixedTime: false,
      showToGuests: false,
    });
  });

  it('moves only Starts and Lasts, and sends every other field as the item has it, its course left alone', () => {
    const details = changedDetails(lineAt(drafted(), '1'), item());

    expect(details).toEqual({
      title: 'Photos',
      startsAt: '2026-11-06T15:05',
      lengthMinutes: 55,
      place: 'Garden',
      ownerName: 'Dayo Bello',
      ownerRole: 'Photographer',
      note: 'Family first',
      fixedTime: false,
      showToGuests: true,
    });
    expect(details).not.toHaveProperty('courseId');
  });
});

describe('a line refused alone', () => {
  it('reads 412 as Changed since, 404 as Deleted since and 409 at the limit as the limit notice', () => {
    expect(refusedAt(refusal(412, 'precondition_failed'))).toBe('changed');
    expect(refusedAt(refusal(404, 'not_found'))).toBe('deleted');
    expect(refusedAt(refusal(409, 'schedule_item_limit'))).toBe('limit');
    expect(refusedAt(refusal(422, 'validation_failed'))).toBeNull();
    expect(refusedAt(new Error('offline'))).toBeNull();
  });

  it('keeps its words and Discard, and leaves the others open', () => {
    const card = withLine(drafted(), '1', (line) => refused(line, 'changed'));

    expect(refusedWords(t, lineAt(card, '1'))).toBe('Changed since this was proposed');
    expect(refusedWords(t, refused(lineAt(card, '0'), 'limit'))).toBe(
      'This schedule has 200 items, the most an event can hold. Delete one to add another. Nothing was saved.',
    );
    expect(openCount(card)).toBe(2);
  });
});

describe('focus after Accept or Discard', () => {
  it('goes to the next open line, wrapping to the first, or to the input when none is left', () => {
    const card = drafted();

    expect(nextOpen(card.lines, '0')).toBe('1');
    expect(nextOpen(card.lines, '2')).toBe('0');
    const last = card.lines.map((line) =>
      line.key === '2' ? line : { ...line, at: 'added' as const },
    );
    expect(nextOpen(last, '2')).toBeNull();
  });
});

describe('Discard', () => {
  it('takes the line off the card and changes nothing', () => {
    const card = discardLine(drafted(), '1');

    expect(shownLines(card).map((line) => line.key)).toEqual(['0', '2']);
    expect(discardedWords(t, card)).toBeNull();
  });

  it('the card’s Discard says every line was discarded while nothing was saved', () => {
    const card = discardRest(drafted());

    expect(shownLines(card)).toEqual([]);
    expect(discardedWords(t, card)).toBe('Every line was discarded. Nothing changed.');
    expect(settledOutcome(card)).toBe('discarded');
  });

  it('the card’s Discard keeps a saved line and says the rest was discarded', () => {
    const saved = withLine(drafted(), '0', (line) =>
      savedLine(line, { itemId: 'new-1', version: 1 }, null),
    );
    const card = discardRest(withLine(saved, '1', (line) => refused(line, 'deleted')));

    expect(shownLines(card).map((line) => [line.key, line.at])).toEqual([['0', 'added']]);
    expect(discardedWords(t, card)).toBe('The rest of this draft was discarded.');
    expect(settledOutcome(card)).toBe('partly_accepted');
  });
});

describe('the outcome', () => {
  const save = (card: RunCard, key: string) =>
    withLine(card, key, (line) =>
      savedLine(line, { itemId: line.itemId || `new-${key}`, version: 4 }, null),
    );

  it('waits while any line is open', () => {
    expect(settledOutcome(save(drafted(), '0'))).toBeNull();
  });

  it('is accepted when every line was saved, partly accepted with one discarded or refused', () => {
    const all = ['0', '1', '2'].reduce(save, drafted());
    expect(settledOutcome(all)).toBe('accepted');
    expect(settledOutcome(discardLine(save(save(drafted(), '0'), '1'), '2'))).toBe(
      'partly_accepted',
    );
    const stale = withLine(save(save(drafted(), '0'), '2'), '1', (line) =>
      refused(line, 'changed'),
    );
    expect(settledOutcome(stale)).toBe('partly_accepted');
  });

  it('is stale-refused when only refusals settled it', () => {
    const card = ['0', '1', '2'].reduce(
      (now, key) => withLine(now, key, (line) => refused(line, 'changed')),
      drafted(),
    );

    expect(settledOutcome(card)).toBe('stale_refused');
  });
});

describe('Undo', () => {
  it('opens an added line again with no item, to be added again', () => {
    const added = savedLine(lineAt(drafted(), '0'), { itemId: 'new-1', version: 1 }, null);
    const back = undoneLine(added, null);

    expect([back.at, back.itemId, back.version, back.savedVersion]).toEqual(['open', '', 0, null]);
  });

  it('opens a changed line again with the version Undo left the item at', () => {
    const before = changedDetails(lineAt(drafted(), '1'), item());
    const saved = savedLine(lineAt(drafted(), '1'), { itemId: 'photos', version: 4 }, before);
    const back = undoneLine(saved, 5);

    expect([back.at, back.itemId, back.version]).toEqual(['open', 'photos', 5]);
    expect(saved.before).toBe(before);
  });

  it('says an undo it could not make, and leaves the line Saved', () => {
    const saved = savedLine(lineAt(drafted(), '1'), { itemId: 'photos', version: 4 }, null);
    const kept = { ...saved, notBack: true };

    expect(kept.at).toBe('saved');
    expect(t('runningOrder.notBack', { title: kept.title })).toBe('Photos was not put back.');
  });
});

describe('a failed save', () => {
  it('is cleared once the line saves or is refused', () => {
    const failed = { ...lineAt(drafted(), '1'), notSaved: true };

    expect(lineAt(drafted(), '1').notSaved).toBe(false);
    expect(savedLine(failed, { itemId: 'photos', version: 4 }, null).notSaved).toBe(false);
    expect(refused(failed, 'changed').notSaved).toBe(false);
    expect(t('runningOrder.notSaved')).toBe('Not saved. Nothing was changed. Try again.');
  });
});

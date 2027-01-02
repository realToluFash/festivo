import { describe, expect, it } from 'vitest';

import { recorded } from '../guestPage/guestPageRules.ts';
import { HOST } from '../guestPage/guestPageSample.ts';
import { changedIn } from '../guestPage/guestsKept.ts';
import { areaHref } from '../overviewStages/overviewStagesLinks.ts';
import type { StageState } from '../overviewStages/overviewStagesRules.ts';
import {
  type Visit,
  begun,
  eventOf,
  guestsIn,
  keepLetters,
  keepVisit,
  opened,
  visitNow,
} from '../overviewStages/overviewStagesVisit.ts';
import { type Written, reduce, shut } from './writeFlow.ts';
import { NOT_REPLIED, factsOf, flowIn, messagesWay, writeHref } from './writeForEvent.ts';
import { noticeWords } from './writeLines.ts';
import { type To, audienceOf, presetCounts } from './writeRules.ts';
import { EVENT } from './writeSample.ts';
import { speechIn } from './writeWords.ts';

const WEDDING = eventOf('planning');
const OWN: readonly StageState[] = ['planning', 'planningUnsent', 'day', 'dayLarge', 'small'];

const listOf = (visit: Visit, id: string) => {
  const guests = guestsIn(visit, id);
  if (guests == null) throw new Error(`${id} has no list`);

  return guests;
};
const toldOf = (visit: Visit, id: string) => {
  const seen = visit.events[id];
  if (seen == null) throw new Error(`${id} is not open`);

  return seen.told;
};

describe('a reminder, in the event’s own message box (sc-190522)', () => {
  it.each(OWN)('asks everybody on the list who has not replied, and nobody else: %s', (state) => {
    const visit = begun(state);
    const id = eventOf(state);
    const flow = flowIn(visit, id, NOT_REPLIED);
    const owed = listOf(visit, id).filter((guest) => guest.reply === 'noReply' && guest.invited);

    expect(flow.page).toEqual({ kind: 'compose', asked: true });
    expect([flow.written.title, flow.written.wire]).toEqual(['', '']);
    expect(
      audienceOf(flow.people, flow.written.to, flow.saved)
        .map(({ id: one }) => one)
        .sort(),
    ).toEqual(owed.map((guest) => guest.id).sort());
  });

  it('is to the one guest whose page it was sent from', () => {
    const visit = begun('planning');
    const guest = listOf(visit, WEDDING).find((one) => one.reply === 'noReply');
    if (guest == null) throw new Error('everybody has replied');
    const { people, written, saved } = flowIn(visit, WEDDING, guest.id);

    expect(audienceOf(people, written.to, saved).map((person) => person.name)).toEqual([
      guest.name,
    ]);
  });

  it('leaves out a guest whose reply was recorded since', () => {
    const visit = begun('planning');
    const guest = listOf(visit, WEDDING).find((one) => one.reply === 'noReply');
    if (guest == null) throw new Error('everybody has replied');
    const next = changedIn(visit, WEDDING, guest.id, (details) =>
      recorded(
        details,
        { answer: 'coming', holder: true, companions: new Set(), how: 'inPerson' },
        HOST,
        toldOf(visit, WEDDING).now,
      ),
    );
    const ids = ({ people, written, saved }: ReturnType<typeof flowIn>) =>
      audienceOf(people, written.to, saved).map((person) => person.id);

    expect(ids(flowIn(visit, WEDDING, NOT_REPLIED))).toContain(guest.id);
    expect(ids(flowIn(next, WEDDING, NOT_REPLIED))).not.toContain(guest.id);
  });

  it('keeps what was written as a draft of that event alone, and opens the next one blank', () => {
    keepVisit(opened(begun('day'), eventOf('dayLarge')));
    const [first, second] = Object.keys(visitNow().events);
    if (first == null || second == null) throw new Error('the day has two events');
    const written = reduce(flowIn(visitNow(), first, NOT_REPLIED), {
      do: 'write',
      part: { title: 'Please reply' },
    });
    keepLetters(first, shut(written));

    expect(flowIn(visitNow(), first, null).drafts.map((one) => one.written.title)).toEqual([
      'Please reply',
    ]);
    const again = flowIn(visitNow(), first, NOT_REPLIED);
    expect([again.written.title, again.drafts.length]).toEqual(['', 1]);
    expect(flowIn(visitNow(), second, null).drafts).toEqual([]);
  });

  it('opens each kept message as it was left, in its own event (boards 71 to 75)', () => {
    keepVisit(opened(begun('day'), eventOf('dayLarge')));
    const [first, second] = Object.keys(visitNow().events);
    if (first == null || second == null) throw new Error('the day has two events');
    const coming: To = { kind: 'preset', preset: 'coming' };
    const keep = (id: string, part: Partial<Written>) =>
      keepLetters(
        id,
        shut(reduce(reduce(flowIn(visitNow(), id, null), { do: 'new' }), { do: 'write', part })),
      );
    keep(first, { title: 'Shuttle times', wire: 'From the car park', to: coming });
    keep(first, { wire: 'Please reply', to: { kind: 'preset', preset: 'noReply' } });
    keep(second, { title: 'Shuttle times', wire: 'From the house', to: coming });
    const left = (id: string) => {
      const box = flowIn(visitNow(), id, null);

      return box.drafts
        .map((one) => reduce(box, { do: 'openDraft', id: one.id }).written)
        .map(({ title, wire, to }) => [title, wire, to.kind === 'preset' ? to.preset : null]);
    };

    expect(left(first)).toEqual([
      ['', 'Please reply', 'noReply'],
      ['Shuttle times', 'From the car park', 'coming'],
    ]);
    expect(left(second)).toEqual([['Shuttle times', 'From the house', 'coming']]);
  });

  it('can be found again from Messages, which has the event’s conversations until something is written', () => {
    const visit = begun('planning');
    const told = toldOf(visit, WEDDING);
    const written = reduce(flowIn(visit, WEDDING, NOT_REPLIED), {
      do: 'write',
      part: { title: 'Please reply' },
    });
    const left = (flow: typeof written) => ({ ...visit, letters: { [WEDDING]: shut(flow) } });

    expect(messagesWay(visit, told, 'en')).toBe(areaHref(WEDDING, 'messages'));
    expect(messagesWay(left(flowIn(visit, WEDDING, NOT_REPLIED)), told, 'en')).toBe(
      areaHref(WEDDING, 'messages'),
    );
    expect(messagesWay(left(written), told, 'es')).toBe(writeHref(WEDDING, null, 'es'));
  });

  it('keeps nothing of a box that was opened and left blank', () => {
    expect(shut(flowIn(begun('planning'), WEDDING, NOT_REPLIED)).drafts).toEqual([]);
  });

  it('refuses to send offline, and keeps what was written', () => {
    const visit = begun('planning');
    const seen = visit.events[WEDDING];
    if (seen == null) throw new Error('the wedding is not open');
    const offline: Visit = {
      ...visit,
      events: {
        [WEDDING]: { ...seen, told: { ...seen.told, offlineAsOf: '2026-10-24T08:30:00Z' } },
      },
    };
    const flow = reduce(flowIn(offline, WEDDING, NOT_REPLIED), {
      do: 'confirm',
      at: '2026-10-24T08:41:00Z',
      without: null,
    });

    expect([flow.refused, flow.messages, flow.page.kind]).toEqual([true, [], 'compose']);
  });
});

describe('what the box says of its event', () => {
  it.each(OWN)('counts who it can write to as the Overview and the list do: %s', (state) => {
    const visit = begun(state);
    const id = eventOf(state);
    const { coming, maybe, notComing, noReply } = toldOf(visit, id).guests;

    expect(presetCounts(flowIn(visit, id, null).people)).toMatchObject({
      all: listOf(visit, id).length,
      coming,
      maybe,
      notComing,
      noReply,
    });
  });

  it('names the event it was opened from, and offers its own groups', () => {
    for (const state of OWN) {
      const visit = begun(state);
      const id = eventOf(state);
      const told = toldOf(visit, id);
      const facts = factsOf(told, flowIn(visit, id, null).people);
      const notice = noticeWords(speechIn('fr', facts), 'Abena', 'Ire Events');

      expect(notice.subject, state).toContain(told.event.name);
      if (told.event.name !== EVENT.name) expect(JSON.stringify(notice)).not.toContain('Adaeze');
      expect(facts.now).toBe(told.now);
    }
  });

  it('keeps the drawn states’ own event where none is given', () => {
    expect(speechIn('es').event).toBe(EVENT);
    expect(speechIn('es')).toBe(speechIn('es'));
  });

  it('writes an address that comes back as the same event and guests', () => {
    expect(writeHref('evt wed', NOT_REPLIED, 'pt')).toBe(
      '/demo/write-to-guests?event=evt%20wed&to=noReply&words=pt',
    );
    expect(writeHref('evt-wed-4', null, 'en')).toBe(
      '/demo/write-to-guests?event=evt-wed-4&words=en',
    );
  });
});

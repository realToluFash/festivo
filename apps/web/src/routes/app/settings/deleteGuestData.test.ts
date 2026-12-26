import type { GuestDataRetentionPage, RunEvent } from '@soirely/api-client';
import i18next from 'i18next';
import { describe, expect, it } from 'vitest';

import '../../../i18n/index.ts';
import {
  cardOf,
  dueWords,
  guestDataRow,
  holdRefusalWords,
  isFixed,
  pageRefusalWords,
  questionOf,
  reasonFault,
  releasedWords,
} from './deleteGuestData.ts';
import { hubCard } from './emailDomains.ts';

const t = i18next.getFixedT('en');
const RUN = 'Saturday 24 Oct at 14:20 WAT';
const FOLLOWING = 'Saturday 31 Oct at 14:20 WAT';
const WEDDING: RunEvent = {
  id: 'adunni',
  name: 'Adunni & Femi’s wedding',
  endedAt: '2026-03-14T22:00:00+00:00',
  ended: 'Saturday 14 Mar at 23:00 WAT',
  guests: true,
  staffing: false,
  service: false,
  serviceReport: false,
  door: false,
};
const LAUNCH: RunEvent = { ...WEDDING, id: 'lumen', name: 'Lumen Studio launch' };

function page(over: Partial<GuestDataRetentionPage> = {}): GuestDataRetentionPage {
  return {
    plan: 'enterprise',
    leftEnterpriseAt: null,
    leftEnterprise: null,
    ownerChanges: true,
    periodDays: null,
    nextRun: null,
    firstRun: {
      at: '2026-10-24T13:20:00+00:00',
      written: RUN,
      events: { 30: [WEDDING, LAUNCH], 90: [WEDDING, LAUNCH], 180: [WEDDING], 365: [] },
    },
    held: [],
    ...over,
  };
}

const day = () => 'Friday 6 Nov';

describe('the question (sc-30194)', () => {
  it('counts the first run’s own events, as of the run', () => {
    expect(questionOf(t, page(), 90)?.line).toBe(
      `2 events will have ended at least 90 days before the first run, on ${RUN}, so their guests are in it.`,
    );
    expect(questionOf(t, page(), 180)?.line).toBe(
      `1 event will have ended at least 180 days before the first run, on ${RUN}, so its guests are in it.`,
    );
  });

  it('says email comes later when the first run has no events, as no notice goes for it', () => {
    const asked = questionOf(t, page(), 365);

    expect(asked?.line).toBe(
      `No event will have ended at least 365 days before the first run, on ${RUN}, so it erases nothing yet.`,
    );
    expect(asked?.emailed).toBe(
      'Owners and admins are emailed 7 days before any run with events in it.',
    );
    expect(questionOf(t, page(), 90)?.emailed).toBe('Owners and admins are emailed now.');
  });

  it('turns it on from Off and changes it otherwise, replacing the run already noticed', () => {
    expect(questionOf(t, page(), 90)?.verb).toBe('Turn on');
    const on = page({
      periodDays: 30,
      nextRun: {
        at: 'x',
        written: 'Friday 23 Oct at 09:00 WAT',
        followingAt: 'y',
        following: 'Friday 30 Oct at 09:00 WAT',
        events: [],
      },
    });

    expect(questionOf(t, on, 90)?.verb).toBe('Change');
    expect(questionOf(t, on, 90)?.replaces).toBe(
      'It replaces the run on Friday 23 Oct at 09:00 WAT.',
    );
  });
});

describe('a hold’s reason', () => {
  it('holds nothing blank or over 500 characters once trimmed, and keeps a trimmed 500', () => {
    expect(reasonFault('  \n ')).toBe('blank');
    expect(reasonFault('a'.repeat(501))).toBe('long');
    expect(reasonFault(`  ${'a'.repeat(500)}  `)).toBeNull();
  });
});

describe('the card and the hub row', () => {
  it('reads the period and the next run’s count on Enterprise', () => {
    const on = page({
      periodDays: 90,
      nextRun: {
        at: 'x',
        written: RUN,
        followingAt: 'y',
        following: FOLLOWING,
        events: [WEDDING, LAUNCH],
      },
    });

    expect(cardOf(t, on, 'Ìrè Events', day, null).says).toBe(
      'Guests’ details are erased 90 days after an event ends',
    );
    expect(cardOf(t, on, 'Ìrè Events', day, null).line).toBe('2 events are in the next run.');
    expect(guestDataRow(t, on).line).toBe(`After 90 days · next run ${RUN}, 2 events`);
  });

  it('says a next run with every event held back has no events', () => {
    const empty = page({
      periodDays: 90,
      nextRun: { at: 'x', written: RUN, followingAt: 'y', following: FOLLOWING, events: [] },
    });

    expect(guestDataRow(t, empty).line).toBe(`After 90 days · next run ${RUN}, no events`);
  });

  it('keeps what an organisation that left Enterprise had, read only, and says when it switched off', () => {
    const left = page({
      plan: 'left',
      periodDays: 90,
      firstRun: null,
      leftEnterpriseAt: '2026-11-06T10:00:00+00:00',
      held: [
        {
          eventId: 'tola',
          name: 'Tola & Seun’s wedding',
          by: 'Julien',
          heldAt: 'x',
          held: 'y',
          reason: 'A claim.',
        },
      ],
    });

    expect(cardOf(t, left, 'Ìrè Events', day, null)).toEqual({
      says: 'Guests’ details are kept after an event',
      line: 'Switched off on Friday 6 Nov, when Ìrè Events left Enterprise. The period and the held events are kept as they were, and retention comes back on with Enterprise.',
      step: null,
    });
    expect(guestDataRow(t, left)).toEqual({
      line: '90 days and 1 held event, kept as they were',
      locked: true,
    });
  });

  it('shows only the lock to an organisation that left Enterprise with it Off', () => {
    const free = page({ plan: 'free', firstRun: null });

    expect(cardOf(t, free, 'Ìrè Events', day, null).step).toBe('contact');
    expect(guestDataRow(t, free)).toEqual({
      line: 'Erase guests’ details on time after each event',
      locked: true,
    });
  });

  it('offers an Admin no choice while it is Off', () => {
    expect(cardOf(t, page({ ownerChanges: false }), 'Ìrè Events', day, null)).toEqual({
      says: 'Guests’ details are kept after an event',
      line: 'Only an owner can turn this on.',
      step: null,
    });
  });
});

describe('never on Enterprise (sc-150569)', () => {
  const fixed = (events: RunEvent[]) =>
    page({
      plan: 'free',
      ownerChanges: true,
      periodDays: 365,
      firstRun: null,
      nextRun: {
        at: '2026-10-24T13:20:00+00:00',
        written: RUN,
        followingAt: 'y',
        following: FOLLOWING,
        events,
      },
    });

  it('reads 365 days and the next run, to an Owner and an Admin alike, with nothing to choose', () => {
    const card = {
      says: 'Guest and staff details are erased 365 days after an event ends',
      line: 'Owners and admins are emailed 7 days before any run with events in it.',
      step: null,
    };

    expect(isFixed(fixed([WEDDING]))).toBe(true);
    expect(cardOf(t, fixed([WEDDING]), 'Lumen', day, null)).toEqual(card);
    expect(cardOf(t, { ...fixed([WEDDING]), ownerChanges: false }, 'Lumen', day, null)).toEqual(
      card,
    );
  });

  it('drops the lock from the hub row, and counts the next run as Enterprise does', () => {
    expect(guestDataRow(t, fixed([WEDDING, LAUNCH]))).toEqual({
      line: `After 365 days · next run ${RUN}, 2 events`,
      locked: false,
    });
    expect(guestDataRow(t, fixed([])).line).toBe(`After 365 days · next run ${RUN}, no events`);
  });

  it('is not the rule of one that left Enterprise with it Off', () => {
    expect(isFixed(page({ plan: 'free', periodDays: null }))).toBe(false);
    expect(isFixed(page({ plan: 'left', periodDays: 90 }))).toBe(false);
  });

  it('puts a run with events on the hub card, and otherwise says what still comes with Enterprise', () => {
    const exported = { owner: true, export: null, nextAllowedAt: null, nextAllowed: null };
    const domains = { plan: 'free' as const, ownerChanges: true, domains: [] };

    expect(hubCard(t, exported, domains, fixed([WEDDING, LAUNCH]), 'Lumen', 'en')).toMatchObject({
      does: 'checkRun',
      says: `Next run · ${RUN}`,
      line: '2 events are in the next run.',
    });
    expect(hubCard(t, exported, domains, fixed([]), 'Lumen', 'en')).toEqual({
      does: 'enterprise',
      says: 'Email domains and the audit log come with Enterprise',
      line: 'Email domains and the audit log. Guests’ details are erased 365 days after an event, and on Enterprise an owner chooses how long. Export all data, a guest’s request and the assistant are on every plan.',
    });
    expect(hubCard(t, exported, domains, page({ plan: 'free' }), 'Lumen', 'en').says).toBe(
      'These come with Enterprise',
    );
  });
});

describe('a release', () => {
  const tola = { eventId: 'tola', name: 'Tola & Seun’s wedding' };
  const on = (events: RunEvent[]) =>
    page({
      periodDays: 90,
      nextRun: { at: 'x', written: RUN, followingAt: 'y', following: FOLLOWING, events },
    });

  it('is named in the next run’s notice and erased in the run that notice announces, a week later', () => {
    expect(releasedWords(t, on([WEDDING]), tola)).toBe(
      `Released. Tola & Seun’s wedding is named in the next notice, on ${RUN}, and erased in the run on ${FOLLOWING}.`,
    );
  });

  it('is erased in the next run when it was held and released before that run went', () => {
    expect(releasedWords(t, on([WEDDING]), { eventId: WEDDING.id, name: WEDDING.name })).toBe(
      `Released. Adunni & Femi’s wedding is erased in the run on ${RUN}.`,
    );
  });

  it('only says it is no longer held while it is Off', () => {
    expect(releasedWords(t, page(), tola)).toBe(
      'Released. Tola & Seun’s wedding is no longer held back.',
    );
  });
});

describe('a refusal (sc-30194)', () => {
  it('says a refused Turn off or Release on the card', () => {
    expect(pageRefusalWords(t, 'owner_required', WEDDING.name)).toEqual({
      title: 'Only an owner can change this.',
      line: 'Nothing changed.',
    });
    expect(pageRefusalWords(t, 'plan_required', WEDDING.name)).toEqual({
      title: 'Available on Enterprise',
      line: 'Nothing changed.',
    });
    expect(pageRefusalWords(t, 'not_held', WEDDING.name)).toEqual({
      title: 'Already released',
      line: 'Adunni & Femi’s wedding is no longer held back.',
    });
  });

  it('says a refused Hold back in its dialog', () => {
    expect(holdRefusalWords(t, 'plan_required', WEDDING.name)).toEqual({
      title: 'Available on Enterprise',
      line: 'Nothing was held back.',
    });
    expect(holdRefusalWords(t, 'not_in_next_run', WEDDING.name)).toEqual({
      title: 'No longer in the next run',
      line: 'Adunni & Femi’s wedding is no longer in the next run, so nothing was held back.',
    });
  });
});

describe('the Data and control card (sc-30194)', () => {
  const exported = { owner: true, export: null, nextAllowedAt: null, nextAllowed: null };
  const domains = { plan: 'enterprise' as const, ownerChanges: true, domains: [] };
  const run = (events: RunEvent[]) =>
    page({
      periodDays: 90,
      nextRun: {
        at: '2026-10-24T13:20:00+00:00',
        written: RUN,
        followingAt: 'y',
        following: FOLLOWING,
        events,
      },
    });

  it('asks the reader to check the next run’s events', () => {
    expect(hubCard(t, exported, domains, run([WEDDING, LAUNCH]), 'Ìrè Events', 'en')).toEqual({
      at: '2026-10-24T13:20:00+00:00',
      does: 'checkRun',
      count: 2,
      says: `Next run · ${RUN}`,
      line: '2 events are in the next run.',
    });
  });

  it('asks nothing of a run with no events in it', () => {
    expect(hubCard(t, exported, domains, run([]), 'Ìrè Events', 'en').does).toBe('prove');
  });
});

describe('what the fixed run takes from each event (sc-206777)', () => {
  it('says guest data, staff data or both, as its row in the notice does', () => {
    const due = (guests: boolean, staffing: boolean, service = false, door = false) =>
      dueWords(t, { guests, staffing, service, door });

    expect([due(true, false), due(false, true), due(true, true)]).toEqual([
      'Guest data',
      'Staff data',
      'Guest and staff data',
    ]);
    expect([due(false, false, true), due(true, false, true)]).toEqual([
      'Staff data',
      'Guest and staff data',
    ]);
    expect([due(false, false, false, true), due(true, false, false, true)]).toEqual([
      'Staff data',
      'Guest and staff data',
    ]);
  });
});

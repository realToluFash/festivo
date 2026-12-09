import type { GuestDataRetentionPage, RunEvent } from '@soirely/api-client';
import i18next from 'i18next';
import { describe, expect, it } from 'vitest';

import '../../../i18n/index.ts';
import { cardOf, guestDataRow, questionOf, reasonFault } from './deleteGuestData.ts';

const t = i18next.getFixedT('en');
const RUN = 'Saturday 24 Oct at 14:20 WAT';
const WEDDING: RunEvent = {
  id: 'adunni',
  name: 'Adunni & Femi’s wedding',
  endedAt: '2026-03-14T22:00:00+00:00',
  ended: 'Saturday 14 Mar at 23:00 WAT',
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
      nextRun: { at: 'x', written: 'Friday 23 Oct at 09:00 WAT', events: [] },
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
      nextRun: { at: 'x', written: RUN, events: [WEDDING, LAUNCH] },
    });

    expect(cardOf(t, on, 'Ìrè Events', day, null).says).toBe(
      'Guests’ details are erased 90 days after an event ends',
    );
    expect(cardOf(t, on, 'Ìrè Events', day, null).line).toBe('2 events are in the next run.');
    expect(guestDataRow(t, on).line).toBe(`After 90 days · next run ${RUN}, 2 events`);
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

  it('shows only the lock to an organisation never on Enterprise', () => {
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

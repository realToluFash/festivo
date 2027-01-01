import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { writeSwitchOf } from '../events/GuestsCanWrite.ts';
import { editsIn } from '../events/Reader.ts';
import { readsAt } from '../station/wayInShown.ts';

import {
  WENT_HREF,
  WENT_ROW_BOARDS,
  WENT_ROW_STATES,
  wentLinkOf,
  wentOverviewOf,
  wentRowStateOf,
} from './HowServiceWentRowBoards.ts';

const wayIn = readFileSync(join(import.meta.dirname, '../station/WayInScreen.tsx'), 'utf8');
const eventPage = readFileSync(join(import.meta.dirname, '../events/EventPage.tsx'), 'utf8');

describe('How service went on Overview', () => {
  it('shows the row, opening the page, once service has ended to a reader', () => {
    for (const state of ['ended', 'finished', 'view', 'checkIn', 'runFloor'] as const)
      expect(wentLinkOf(state)?.href).toBe(WENT_HREF);
  });

  it('shows no row to Can work the floor, Can work the pass, or before service has ended', () => {
    for (const state of ['workFloor', 'workPass', 'notEnded'] as const)
      expect(wentLinkOf(state)).toBeNull();
  });

  it('shows Can view and Can check guests in the row as a member, and Can view none from outside', () => {
    for (const state of ['view', 'checkIn'] as const)
      expect(wentOverviewOf(state).page).toBe('organiser');
    expect(wentOverviewOf('viewOutside').page).toBe('rows');
    expect(wentLinkOf('viewOutside')).toBeNull();
  });

  it('draws the member’s Overview at a read level with no Manage, no edits and Guests can write read only, and the Lead’s with them', () => {
    for (const state of ['view', 'checkIn'] as const) {
      const reader = readsAt(wentOverviewOf(state));
      expect(reader).toBe(true);
      expect(editsIn(null, reader)).toBe(false);
      expect(writeSwitchOf(null, reader).canChange).toBe(false);
    }
    const lead = readsAt(wentOverviewOf('ended'));
    expect(lead).toBe(false);
    expect(editsIn(null, lead)).toBe(true);
    expect(writeSwitchOf(null, lead).canChange).toBe(true);
  });

  it('passes the read level from the way-in route to the Overview, which then offers no Manage', () => {
    expect(wayIn).toMatch(/<EventScreen\b[^>]*\sreader=\{readsAt\(shown\)\}/u);
    expect(eventPage).toMatch(/const reads = reader \|\| readsOnly\(state\);/u);
    expect(eventPage).toMatch(/permissions: thanks\.canEnd && !reads \? HOST : VIEWER/u);
  });

  it('says the time on the night and the day afterwards', () => {
    expect(wentLinkOf('ended')?.line).toBe('Service ended at 22:05 · 3 of 4 courses fired');
    expect(wentLinkOf('finished')?.line).toBe(
      'Service ended Saturday, Nov 28 · 3 of 4 courses fired',
    );
  });

  it('keeps the service rows until the event is Finished, then leaves the row alone', () => {
    const ended = wentOverviewOf('ended');
    expect(ended.page).toBe('organiser');
    expect(ended.station).not.toBeNull();
    expect(ended.floor).not.toBeNull();
    const finished = wentOverviewOf('finished');
    expect([finished.station, finished.floor]).toEqual([null, null]);
    expect(finished.went).not.toBeNull();
  });

  it('opens on ended for an unknown state, and lists every state as a board', () => {
    expect(wentRowStateOf('nope')).toBe('ended');
    expect(WENT_ROW_BOARDS.map((b) => b.href)).toEqual(
      WENT_ROW_STATES.map((s) => `/demo/how-service-went-row?state=${s}`),
    );
  });
});

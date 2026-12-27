import { describe, expect, it } from 'vitest';

import {
  EDIT_LEAVES,
  areaBack,
  areaOf,
  changeDatesHref,
  editPartOf,
  eventHref,
  guestsHref,
  hiddenPlaces,
  seatInDetails,
} from './eventNav.ts';

describe('areaOf', () => {
  it('reads an area the event has', () => {
    expect(areaOf('seating')).toBe('seating');
  });

  it('opens on Overview with no area or one the event does not have', () => {
    expect(areaOf(undefined)).toBe('overview');
    expect(areaOf('check-in')).toBe('overview');
  });
});

describe('areaBack', () => {
  it('goes back to Overview from any other area', () => {
    expect(areaBack('reports')).toBe('overview');
    expect(areaBack('guests')).toBe('overview');
  });

  it('leaves the event from Overview', () => {
    expect(areaBack('overview')).toBe('leave');
  });

  it('returns from phone Staff to the same event’s Overview after opening a guest from Search', () => {
    const opensGuest = 'gst_ada';
    expect(areaBack('staff', opensGuest)).toBe('overview');
    expect(areaBack('seating', opensGuest)).toBe('search');
    expect(areaBack('messages', opensGuest)).toBe('search');
    expect(areaBack('staff', opensGuest, false)).toBe('search');
  });
});

describe('eventHref', () => {
  it('says when the event was opened from Happening now', () => {
    expect(eventHref('a b')).toBe('/events/a%20b');
    expect(eventHref('e1', true)).toBe('/events/e1?now=1');
  });
});

describe('editPartOf', () => {
  it("reads the part a link's at= opens, starts being Dates (sc-48600)", () => {
    expect(editPartOf('starts')).toBe('dates');
    expect(editPartOf('venue')).toBe('venue');
    expect(editPartOf('hosts')).toBe('hosts');
    expect(editPartOf('name')).toBe('name');
    expect(editPartOf('type')).toBe('type');
    expect(editPartOf('currency')).toBe('currency');
  });

  it('opens nothing for no part, or one the app does not know', () => {
    expect(editPartOf(undefined)).toBeUndefined();
    expect(editPartOf('cover')).toBeUndefined();
    expect(editPartOf('toString')).toBeUndefined();
  });
});

describe('guestsHref', () => {
  it("opens an event's Guests on the choice a figure counts (sc-3786)", () => {
    expect(guestsHref('evt 1', 'noReply')).toBe('/events/evt%201?area=guests&filter=noReply');
  });
});

describe('changeDatesHref', () => {
  it("opens the event's Dates marked as opened from Events, so Cancel goes back there (sc-48600)", () => {
    const href = new URL(changeDatesHref('evt 1'), 'https://app.test');

    expect(href.pathname).toBe('/events/evt%201/edit');
    expect(editPartOf(href.searchParams.get('at') ?? undefined)).toBe('dates');
    expect(href.searchParams.get(EDIT_LEAVES)).not.toBeNull();
  });
});

describe('hiddenPlaces', () => {
  it('shows Staff, Seating and Budget to a member who may read them', () => {
    expect(hiddenPlaces(['staff.read', 'seating.read', 'budget.read'])).toEqual([]);
  });

  it('leaves out Seating without seating.read, and Staff without staff.read', () => {
    expect(hiddenPlaces(['staff.read', 'seating.manage', 'budget.read'])).toEqual(['seating']);
    expect(hiddenPlaces(['seating.read', 'budget.read'])).toEqual(['staff']);
    expect(hiddenPlaces([])).toEqual(['staff', 'seating', 'budget']);
  });

  it('leaves out Budget without budget.read, so Can edit, Can view and Can check guests in have none (sc-93)', () => {
    expect(hiddenPlaces(['staff.read', 'seating.read'])).toEqual(['budget']);
  });
});

describe('seatInDetails', () => {
  it("shows the Seat card in a guest's details, on a phone and a tablet, to a member who may read Seating (sc-145124)", () => {
    expect(seatInDetails(['guests.read', 'seating.read'])).toBe(true);
    expect(seatInDetails(['guests.read', 'seating.read', 'seating.manage'])).toBe(true);
  });

  it('shows no seat to a member with guests.read alone (sc-4027)', () => {
    expect(seatInDetails(['guests.read'])).toBe(false);
    expect(seatInDetails(['guests.read', 'seating.manage'])).toBe(false);
  });
});

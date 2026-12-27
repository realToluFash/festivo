import { describe, expect, it } from 'vitest';

import { howToReadOut, shownBeforeAnswer } from '../../kit/readOut.ts';
import { E1, E2 } from '../outsideEvents/OutsideModel.ts';
import { GUESTS_BOARDS } from './GuestsBoards.ts';
import { W, say } from './GuestsWords.ts';
import {
  SCAN_STATES,
  isClosed,
  isOffline,
  isRefused,
  lineOf,
  nextRead,
  readOf,
  refusedSaid,
  resultOf,
  scanStateOf,
  scannedOf,
  searchAskOf,
  searchHref,
  doorFromOf,
  doorHref,
  scanHref,
  phoneStackedFinder,
  stackedFinder,
  tell,
  unsyncedOf,
  uprightFinderTop,
  waitingOf,
  wayOnOf,
} from './ScanModel.ts';

describe('the scanner’s states, as guests-a-spec §19 names them', () => {
  it('names each once and opens an unknown one as scanning', () => {
    expect(new Set(SCAN_STATES).size).toBe(SCAN_STATES.length);
    expect(scanStateOf('validHeld')).toBe('validHeld');
    expect(scanStateOf('nope')).toBeNull();
    expect(resultOf(null)).toBeNull();
    expect(resultOf('scanning')).toBeNull();
  });

  it('brings up the guest and their companions together, and nothing else', () => {
    const read = readOf('ines');
    expect(read.kind).toBe('guest');
    if (read.kind !== 'guest') return;
    expect(read.people.map((p) => p.name)).toEqual(['Inês Duarte', 'Rui Duarte']);
    expect(read.people.map((p) => p.companion)).toEqual([false, true]);
    expect(read.twice).toBe(false);
    expect(Object.keys(read.people[0] ?? {}).sort()).toEqual(
      ['arrivedAt', 'by', 'companion', 'key', 'kind', 'name', 'when'].sort(),
    );
  });

  it('shows a held companion as held, and a second scan as already arrived', () => {
    const held = resultOf('validHeld');
    expect(held?.kind === 'guest' && held.people[1]?.kind).toBe('held');
    const twice = resultOf('alreadyArrived');
    expect(twice?.kind === 'guest' && twice.twice).toBe(true);
    expect(twice?.kind === 'guest' && twice.people[0]?.arrivedAt).toBe('18:12');
  });

  it('reads a scanned guest as the door’s row: only Not coming keeps its reply date', () => {
    const lead = (state: 'valid' | 'notComingNow') => {
      const read = resultOf(state);
      return read?.kind === 'guest' ? read.people[0] : undefined;
    };
    const coming = lead('valid');
    const notComing = lead('notComingNow');
    expect(coming && lineOf(coming, 'en', false)).toBe('Coming');
    expect(notComing && lineOf(notComing, 'en', false)).toBe('Not coming · replied Oct 20');
  });

  it('reads the same guest offline as online, and starts the turn again after a seat’s own state (sc-202680)', () => {
    expect(isOffline('offlineValid')).toBe(true);
    expect(resultOf('offlineValid')).toEqual(resultOf('valid'));
    expect(isOffline('validNoChair')).toBe(false);
    expect(nextRead(scannedOf('validNoChair'))).toBe('ines');
  });

  it('gives one answer for any code not on the list, online or offline', () => {
    expect(resultOf('notOnList')).toEqual({ kind: 'notOnList' });
    expect(resultOf('offlineNotOnList')).toEqual({ kind: 'notOnList' });
    expect(readOf(null)).toEqual({ kind: 'notOnList' });
    expect(isOffline('offlineNoList')).toBe(true);
    expect(isOffline('notOnList')).toBe(false);
  });

  it('reads every result in turn, from the first code', () => {
    const seen: (string | null)[] = [];
    let last: string | null | undefined;
    for (let i = 0; i < 6; i += 1) {
      last = nextRead(last);
      seen.push(last);
    }
    expect(seen).toEqual(['ines', 'folasade', 'musa', 'camille', null, 'ines']);
  });

  it('moves on from the code each state shows, from the one table resultOf reads', () => {
    for (const state of SCAN_STATES) {
      const shown = resultOf(state);
      const key = scannedOf(state);
      if (shown?.kind === 'guest') expect(shown.people[0]?.key).toBe(key);
      if (shown?.kind === 'notOnList') expect(key).toBeNull();
      if (shown?.kind !== 'guest' && shown?.kind !== 'notOnList') expect(key).toBeUndefined();
    }
    expect(nextRead(scannedOf('validHeld'))).toBe('musa');
    expect(nextRead(scannedOf('scanning'))).toBe('ines');
  });

  it('says an ended grant’s event is not available, and leads on by who was refused (sc-202680)', () => {
    const onFrom = (state: 'accessEnded' | 'accessEndedOther' | 'accessEndedMember') => {
      const shown = resultOf(state);
      return shown?.kind === 'accessEnded' ? wayOnOf(shown.way) : null;
    };
    expect(W.eventUnavailable).toBe('This event is not available');
    expect(onFrom('accessEnded')).toEqual({ label: 'Continue', href: '/demo/today?orgs=none' });
    expect(onFrom('accessEndedMember')).toEqual({ label: 'Back to Events', href: '/demo/events' });
    expect(onFrom('accessEndedOther')).toEqual({
      label: `Back to ${E1.name}`,
      href: `/demo/outside-events?state=several&ended=${E2.id}`,
    });
  });

  it.each([
    ['1', '1 offline arrival could not be confirmed as synced'],
    ['2', '2 offline arrivals could not be confirmed as synced'],
  ])('warns of %s unconfirmed on every refusal, keeping its way on (sc-203584)', (asked, words) => {
    for (const state of SCAN_STATES.filter((one) => isRefused(one))) {
      const plain = resultOf(state);
      const warned = resultOf(state, unsyncedOf(asked));
      expect(warned).toEqual({ ...plain, unsynced: Number(asked) });
      expect(refusedSaid(unsyncedOf(asked))).toBe(
        `This event is not available. ${words}. Ask the organiser to check the arrival count.`,
      );
    }
  });

  it('warns of nothing when every arrival was confirmed', () => {
    expect([undefined, '0', '', '7'].map(unsyncedOf)).toEqual([0, 0, 0, 0]);
    expect(refusedSaid(0)).toBe('This event is not available');
  });

  it('lists each warning on both screens', () => {
    const hrefs = GUESTS_BOARDS.map((board) => board.href);
    for (const screen of ['check-in', 'scan'])
      for (const query of [
        'accessEnded&unsynced=1',
        'accessEnded&unsynced=2',
        'accessEndedOther&unsynced=2',
        'accessEndedMember&unsynced=2',
      ])
        expect(hrefs).toContain(`/demo/guests/${screen}?state=${query}`);
  });

  it('shows nothing of the event once the grant has ended, online as it is', () => {
    const closed = SCAN_STATES.filter((state) => isClosed(state));
    expect(closed).toEqual([
      'offlineNoList',
      'accessEnded',
      'accessEndedOther',
      'accessEndedMember',
    ]);
    expect(isOffline('accessEnded')).toBe(false);
  });

  it('keeps ‹ Check-in where the list is only missing, and drops it where the event is refused', () => {
    expect(SCAN_STATES.filter((state) => isRefused(state))).toEqual([
      'accessEnded',
      'accessEndedOther',
      'accessEndedMember',
    ]);
    expect(isRefused('offlineNoList')).toBe(false);
    expect(isRefused(null)).toBe(false);
  });

  it('says how many arrivals wait on the device, each count its own words', () => {
    expect(waitingOf(undefined)).toBe(12);
    expect(waitingOf('1')).toBe(1);
    expect(waitingOf('0')).toBe(0);
    expect(waitingOf('7')).toBe(12);
    expect(say.offlineSince('18:31', 12)).toBe('Offline since 18:31 · 12 arrivals waiting to sync');
    expect(say.offlineSince('18:31', 1)).toBe('Offline since 18:31 · 1 arrival waiting to sync');
    expect(say.offlineSince('18:31', 0)).toBe('Offline since 18:31');
  });

  it('says a second “Arrival undone” again, as a new tap’s answer', () => {
    const reading = { os: 'ios', interrupts: false, afterTyping: false };
    const first = tell(null, W.arrivalUndone);
    const second = tell(tell(first, say.arrivedName('Inês Duarte')), W.arrivalUndone);
    const twice = tell(first, W.arrivalUndone);
    expect(second.words).toBe(first.words);
    expect(twice.tap).not.toBe(first.tap);
    const before = shownBeforeAnswer(first.words, first.tap, twice.tap);
    expect(howToReadOut(before, twice.words, reading).handOver?.words).toBe(W.arrivalUndone);
    expect(tell(tell(null, W.notOnList), W.notOnList).tap).toBe(2);
  });

  it('asks Check-in to focus its search on every Search by name tap', () => {
    const askOf = (href: string) =>
      searchAskOf(Object.fromEntries(new URL(href, 'https://demo.soirely').searchParams));
    const one = askOf(searchHref(1, 'guests'));
    const two = askOf(searchHref(2, 'guests'));
    expect(one).not.toBeNull();
    expect(two).not.toBeNull();
    expect(two).not.toBe(one);
    expect(searchAskOf({})).toBeNull();
    expect(searchAskOf({ focus: 'other', tap: '3' })).toBeNull();
  });

  it('keeps Your night as Check-in’s way back through the scanner and its Search by name', () => {
    const paramsOf = (href: string) =>
      Object.fromEntries(new URL(href, 'https://demo.soirely').searchParams);
    for (const href of [scanHref('night'), doorHref('night'), searchHref(3, 'night')])
      expect(doorFromOf(paramsOf(href).from)).toBe('night');
    for (const href of [scanHref('guests'), doorHref('guests'), searchHref(3, 'guests')])
      expect(doorFromOf(paramsOf(href).from)).toBe('guests');
    expect(searchAskOf(paramsOf(searchHref(3, 'night')))).toBe('3');
  });
  it.each([
    ['mini', 1133, 409.5],
    ['11-inch', 1194, 440],
  ])('starts the viewfinder where an upright iPad %s draws it', (_, height, top) => {
    expect(uprightFinderTop(height, 24)).toBe(top);
  });
  it.each([
    ['an iPad mini', 1133, 340],
    ['an 11-inch iPad', 1194, 340],
    ['a short window', 834, 250],
  ])('sizes the viewfinder under a stacked top for %s (sc-213264)', (_, height, side) => {
    expect(stackedFinder(height)).toBe(side);
  });
});

describe('a phone’s viewfinder under a stacked top (sc-213380)', () => {
  it('takes the room it is left, between its least and its full size', () => {
    expect(phoneStackedFinder(0)).toBe(200);
    expect(phoneStackedFinder(221.6)).toBe(221);
    expect(phoneStackedFinder(500)).toBe(248);
  });
});

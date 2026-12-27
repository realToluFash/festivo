import { afterEach, describe, expect, it } from 'vitest';

import { erasedPeople } from './DoorErased.ts';
import { KEPT, refusedArrivalsSaid, refusedNow, refusedOf, showRefused } from './DoorRefusals.ts';
import { GUESTS_BOARDS } from './GuestsBoards.ts';
import { doorPeople, doorShown } from './GuestsModel.ts';
import { doorHref, erasedIn, lineOf, readOf, resultOf, scanHref, searchHref } from './ScanModel.ts';

const paramsOf = (href: string) => new URL(href, 'https://demo.soirely').searchParams;

describe('erased guests at the door (sc-213108)', () => {
  it('keeps each erased person’s reply and arrival, with and without one, and no name', () => {
    const erased = erasedPeople('mixed').filter((p) => p.erased);
    expect(erased.every((p) => p.name === 'Erased guest')).toBe(true);
    expect(Object.fromEntries(erased.map((p) => [p.key, [p.kind, p.arrivedAt]]))).toEqual({
      musa: ['coming', '18:12'],
      'musa.0': ['coming', '18:12'],
      ines: ['coming', null],
      'folasade.0': ['held', null],
      'erased-walkin': ['walkin', '18:20'],
    });
  });

  it('names nobody once everybody is erased, neither guest nor who recorded them', () => {
    const all = erasedPeople('all');
    expect(all).toHaveLength(doorPeople().length + 1);
    expect(all.every((p) => p.erased && p.name === 'Erased guest' && p.by == null)).toBe(true);
    expect(all.some((p) => p.arrivedAt != null)).toBe(true);
  });

  it('keeps a companion under their host, erased or not', () => {
    const keys = erasedPeople('mixed').map((p) => p.key);
    for (const [host, companion] of [
      ['ines', 'ines.0'],
      ['folasade', 'folasade.0'],
    ] as const)
      expect(keys.indexOf(companion)).toBe(keys.indexOf(host) + 1);
  });

  it('finds no erased record by the former name or by the label', () => {
    const people = erasedPeople('mixed');
    for (const typed of ['musa', 'ines', 'erased', 'erased guest'])
      expect(doorShown(people, typed)).toEqual([]);
    expect(doorShown(people, '')).toHaveLength(people.length);
    expect(doorShown(people, 'rui duarte').map((p) => p.key)).toEqual(['ines', 'ines.0']);
  });

  it('keeps an open result on the erased record, and the intact companion’s own', () => {
    const open = resultOf('erasedHost');
    if (open?.kind !== 'guest') throw new Error('The result stays open.');
    expect(open.people.map((p) => [p.name, p.erased ?? false, p.arrivedAt])).toEqual([
      ['Erased guest', true, null],
      ['Rui Duarte', false, null],
    ]);
    const arrived = resultOf('erasedArrived');
    if (arrived?.kind !== 'guest') throw new Error('The result stays open.');
    expect(arrived.twice).toBe(false);
    expect(arrived.people.map((p) => lineOf(p, 'en', false))).toEqual([
      'Coming · Arrived at 18:12 · Ana Souza',
      'Companion · Arrived at 18:12 · Ana Souza',
    ]);
  });

  it('answers an erased guest’s code as any other not on the list, and still reads the rest', () => {
    const erased = erasedIn('erasedScanning');
    expect(readOf('ines', erased)).toEqual({ kind: 'notOnList' });
    expect(readOf('folasade', erased).kind).toBe('guest');
    expect(readOf('folasade', erasedIn('allErasedScanning'))).toEqual({ kind: 'notOnList' });
  });
});

describe('the refused offline arrivals’ warning (sc-213108)', () => {
  afterEach(() => showRefused(0));

  it('counts one and many in their own words, and names nobody', () => {
    expect(refusedArrivalsSaid(1)).toBe(
      '1 offline arrival was not recorded. The guest’s details were erased before it could sync. Your other arrivals are not affected.',
    );
    expect(refusedArrivalsSaid(2)).toBe(
      '2 offline arrivals were not recorded. The guests’ details were erased before they could sync. Your other arrivals are not affected.',
    );
  });

  it('takes its count from the link, and none without one', () => {
    expect([undefined, '0', '7', '1', '2'].map(refusedOf)).toEqual([0, 0, 0, 1, 2]);
    expect(refusedOf(KEPT)).toBeNull();
  });

  it('is one warning for both screens, so Got it on either clears it', () => {
    showRefused(2);
    expect(refusedNow()).toBe(2);
    showRefused(0);
    expect(refusedNow()).toBe(0);
  });

  it('is left as it stands between the two screens, on the same erased list', () => {
    for (const href of [
      doorHref('night', 'mixed'),
      scanHref('night', 'mixed'),
      searchHref(1, 'night', 'mixed'),
    ])
      expect(refusedOf(paramsOf(href).get('refused') ?? undefined)).toBeNull();
    expect(paramsOf(scanHref('guests', 'mixed')).get('state')).toBe('erasedScanning');
    expect(paramsOf(scanHref('guests', 'all')).get('state')).toBe('allErasedScanning');
    expect(paramsOf(scanHref('guests')).get('state')).toBe('scanning');
    expect(paramsOf(doorHref('guests', 'mixed')).get('state')).toBe('mixedErased');
    expect(paramsOf(doorHref('guests', 'all')).get('state')).toBe('allErased');
    expect(paramsOf(doorHref('guests')).get('state')).toBe('door');
  });

  it('lists one and many on both screens', () => {
    const hrefs = GUESTS_BOARDS.map((board) => board.href);
    for (const path of ['check-in?state=mixedErased', 'scan?state=erasedHost'])
      for (const refused of ['', '&refused=1', '&refused=2'])
        expect(hrefs).toContain(`/demo/guests/${path}${refused}`);
    expect(new Set(hrefs).size).toBe(hrefs.length);
  });
});

import { describe, expect, it } from 'vitest';

import { cssRule, stylesheet } from '../test-styles.ts';
import {
  CHECK_IN_PAGES,
  CHECK_IN_STATES,
  CW,
  LONG_NAME,
  PEOPLE,
  addWalkIn,
  arrive,
  backOf,
  checkInStart,
  countOf,
  nameMatches,
  nameProblem,
  sameName,
  seatOf,
  seatingOf,
  shownName,
  shownPeople,
  undo,
} from './doorCheckIn.ts';

describe('check-in in the browser (sc-28230)', () => {
  it('finds a name by the start of each word, accents and case ignored', () => {
    expect(nameMatches('Chief Mrs Adaeze Okonkwo-Williams', 'okon ada')).toBe(true);
    expect(nameMatches('Chief Mrs Adaeze Okonkwo-Williams', 'kwo')).toBe(false);
    expect(nameMatches('Yetúndé Adébáyọ̀', 'yetunde ade')).toBe(true);
    expect(sameName('Folasade  Bello', 'folasade bello')).toBe(true);
  });

  it('shows a whole party when anyone in it matches, unnamed companions named by their host', () => {
    const shown = shownPeople(PEOPLE, 'okon ada');

    expect(shown.map((one) => one.id)).toEqual(['adaeze', 'a1', 'a2']);
    expect(shown.map((one) => shownName(one, PEOPLE)).slice(1)).toEqual([
      'Guest of Chief Mrs Adaeze Okonkwo-Williams',
      'Guest of Chief Mrs Adaeze Okonkwo-Williams · 2',
    ]);
    expect(shownPeople(PEOPLE, 'kemi').map((one) => one.id)).toEqual(['bisi', 'kemi']);
  });

  it('numbers unnamed companions from the second and never counts an erased one (sc-188774)', () => {
    const [first, second] = ['a1', 'a2'].map((id) => PEOPLE.find((one) => one.id === id)!);
    const erased = PEOPLE.map((one) => (one.id === 'a1' ? { ...one, erased: true } : one));

    expect(shownName(first!, PEOPLE)).toBe('Guest of Chief Mrs Adaeze Okonkwo-Williams');
    expect(shownName(second!, PEOPLE)).toBe('Guest of Chief Mrs Adaeze Okonkwo-Williams · 2');
    expect(shownName(second!, erased)).toBe('Guest of Chief Mrs Adaeze Okonkwo-Williams');
  });

  it('lists guests by full name A to Z, companions under their host (sc-1454)', () => {
    const hosts = PEOPLE.filter((one) => one.host == null).map((one) => one.name ?? '');

    expect(hosts).toEqual([...hosts].sort(new Intl.Collator('en').compare));
    expect(PEOPLE.slice(0, 5).map((one) => one.id)).toEqual(['bisi', 'kemi', 'adaeze', 'a1', 'a2']);
  });

  it('checks a walk-in’s name before anything is sent', () => {
    expect(nameProblem('   ')).toBe(CW.blank);
    expect(nameProblem(LONG_NAME)).toBe('Shorten the name to 200 characters or fewer.');
    expect(nameProblem('x'.repeat(200))).toBeNull();
  });

  it('counts the arrived against who is coming, and an arrival or walk-in moves it', () => {
    const before = countOf(PEOPLE);
    const after = countOf(arrive(PEOPLE, 'ngozi', '19:44', 'Samuel Okafor'));

    expect(before.arrived).toBe(0);
    expect(after).toEqual({ arrived: 1, expected: before.expected + 1 });

    const withKunle = addWalkIn(PEOPLE, 'Kunle Adeyemi', '19:42', 'Bisi Adeyemi');
    const kunle = withKunle.find((one) => one.reply === 'walkIn');

    expect(kunle?.arrivedAt).toBe('19:42');
    expect(withKunle.indexOf(kunle ?? PEOPLE[0]!)).toBeLessThan(
      withKunle.findIndex((one) => one.id === 'marie'),
    );
    expect(undo(withKunle, kunle?.id ?? '')).toHaveLength(PEOPLE.length);
  });

  it('goes back to the shift, or for a door code alone to the event by its name', () => {
    expect(backOf('shift')).toEqual({ to: '/demo/check-in/shift', words: 'Your shift' });
    expect(backOf('code').to).toBe('/demo/redeem?state=from-check-in');
  });

  it('opens each state as drawn and lists every one on the demo’s home', () => {
    const links = CHECK_IN_PAGES.flatMap((group) => group.states.map((state) => state.to));

    for (const state of CHECK_IN_STATES)
      expect(links.some((link) => link.includes(`state=${state}`))).toBe(true);
    expect(checkInStart('before_open', 'shift').phase).toBe('before');
    expect(checkInStart('empty_closed', 'shift')).toMatchObject({ phase: 'before', people: [] });
    expect(checkInStart('offline', 'shift')).toMatchObject({ offline: true, failed: 'adaeze' });
    expect(checkInStart('not_signed_in', 'shift').signedOut).toBe(true);
  });

  it('names each person’s own seat, No seat yet for the unseated, nothing when nobody is seated (sc-60684, sc-202680)', () => {
    expect(seatOf('adaeze', 'seated')).toBe('Row C, seat 14 · Upper balcony east');
    expect(seatOf('bisi', 'seated')).toBe('Table 4, seat 7 · Main hall');
    expect(seatOf('kemi', 'seated')).toBe('Table 4, seat 8 · Main hall');
    expect(seatOf('folasade', 'seated')).toBe('Table 2, seat 5');
    expect(seatOf('tunde', 'seated')).toBe('Table 1 · Main hall');
    expect(seatOf('zainab', 'seated')).toBe('Table 2');
    expect(seatOf('a1', 'seated')).toBe(CW.noSeat);
    expect(seatOf('walkin-1', 'seated')).toBe(CW.noSeat);
    expect(seatingOf('none')).toBe('none');
    expect(seatOf('adaeze', seatingOf('none'))).toBeNull();
  });

  it('keeps every row, arrival and count when names are erased, and no name (sc-212911)', () => {
    const mixed = checkInStart('mixed_erased', 'shift').people;
    const all = checkInStart('all_erased', 'shift').people;
    const erased = mixed.filter((one) => one.erased);

    expect(erased.map((one) => [one.id, one.name, one.arrivedAt, one.reply])).toEqual([
      ['bisi', null, '19:31', 'coming'],
      ['kemi', null, '19:31', 'coming'],
      ['walkin-1', null, '19:38', 'walkIn'],
    ]);
    expect(all.every((one) => one.name == null && one.by == null)).toBe(true);
    expect(all).toHaveLength(PEOPLE.length + 1);
    expect(countOf(mixed)).toEqual({ arrived: 4, expected: 7 });
    expect(countOf(all)).toEqual(countOf(mixed));
  });

  it('lists the erased under E, companions under their host, and finds none by a search (sc-212911)', () => {
    const mixed = checkInStart('mixed_erased', 'shift').people;
    const names = mixed.map((one) => shownName(one, mixed));
    const first = names.indexOf(CW.erased);

    expect(names.slice(first - 1, first + 4)).toEqual([
      'Dr Emeka Nwosu',
      CW.erased,
      CW.erased,
      CW.erased,
      'Folasade Bello',
    ]);
    expect(mixed.map((one) => one.id).slice(first, first + 2)).toEqual(['bisi', 'kemi']);
    for (const typed of ['adewale', 'gbenga', 'erased'])
      expect(shownPeople(mixed, typed)).toEqual([]);
    expect(shownPeople(mixed, 'folasade').map((one) => one.id)).toEqual(['folasade']);
  });

  it('moves the button under the words when they have no room beside it (sc-216306)', () => {
    const sheet = stylesheet(import.meta.dirname, 'doorCheckIn.css');
    const words = cssRule('.ci-who', sheet);

    expect(cssRule('.ci-row', sheet)).toContain('flex-wrap: wrap;');
    expect(words).toContain('flex: 9999 1 auto;');
    expect(words).toContain('width: min-content;');
    expect(words).toContain('min-width: min(120px, 100%);');
    expect(cssRule('.ci-name', sheet)).toContain('overflow-wrap: break-word;');
    expect(PEOPLE.map((one) => one.name)).toContain('Zainab Woods');
  });

  it('moves Try again under the offline words before a word or the time splits (sc-222104)', () => {
    const sheet = stylesheet(import.meta.dirname, 'doorCheckIn.css');
    const words = cssRule('.ci-band .offline-band-words', sheet);

    expect(cssRule('.ci-band.offline-band', sheet)).toContain('flex-wrap: wrap;');
    expect(words).toContain('flex: 9999 1 auto;');
    expect(words).toContain('width: min-content;');
    expect(cssRule('.ci-band .offline-band-words span', sheet)).toContain(
      'overflow-wrap: break-word;',
    );
  });

  it('hides the browser’s own cross in the search field (sc-222106)', () => {
    const sheet = stylesheet(import.meta.dirname, 'doorCheckIn.css');

    expect(cssRule('.ci-field input::-webkit-search-cancel-button', sheet)).toContain(
      'display: none;',
    );
  });

  it('keeps the walk-in sheet inside the visible page while the browser bars show (sc-211832)', () => {
    const sheet = cssRule('.ci-sheet', stylesheet(import.meta.dirname, 'doorCheckIn.css'));

    expect(sheet).toContain('max-height: calc(100dvh - 48px);');
    expect(sheet).toContain('overflow-y: auto;');
  });
});

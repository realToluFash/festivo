import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { membersOf } from '../assistant/seatProposal.ts';
import { reduce } from './SeatingActs.ts';
import { type Layout, partyOf, requestOf } from './SeatingModel.ts';
import { startOf } from './SeatingStart.ts';

const LAYOUTS: readonly Layout[] = ['landscape', 'portrait', 'phone'];
const LEAD = { landscape: 'Kwame Mensah', portrait: 'Kwame Mensah', phone: 'Joaquín Ruiz' };

describe('what a guest wrote in Access, Other (sc-202198)', () => {
  it.each(LAYOUTS)('is each person’s own for the party picked, %s', (layout) => {
    const m = startOf('accessPicked', layout);
    const party = partyOf(m, m.picked);
    const people = party == null ? [] : membersOf(party);

    expect(people).toEqual([LEAD[layout], `Guest of ${LEAD[layout]}`]);
    expect(people.map((who) => requestOf(m, who))).toEqual([
      'A chair with arms, and room beside it for crutches',
      'Lip-reads, so a seat facing the speeches',
    ]);
  });

  it.each(['landscape', 'portrait'] as const)(
    'is there for a party near the foot of the list, and for the first one, %s',
    (layout) => {
      const m = startOf('accessPickedLow', layout);
      const party = partyOf(m, m.picked);

      expect(m.tray.findIndex((p) => p.id === m.picked)).toBe(m.tray.length - 2);
      expect(party == null ? [] : membersOf(party)).toEqual(['Sophie Laurent', 'Marc Laurent']);
      for (const who of [
        'Sophie Laurent',
        'Marc Laurent',
        LEAD[layout],
        `Guest of ${LEAD[layout]}`,
      ])
        expect(requestOf(m, who), who).not.toBeNull();
    },
  );

  it('scrolls into view on the iPad on its side, on iOS and Android', () => {
    const read = (file: string) => readFileSync(join(__dirname, file), 'utf8');

    expect(read('SeatingTablet.tsx')).toContain(
      '<SeatingSideScroll>{panelBody}</SeatingSideScroll>',
    );
    for (const file of ['SeatingSideScroll.tsx', '../../components/seating/SeatingKeysPanel.tsx'])
      expect(read(file), file).toMatch(
        /<RevealContext\.Provider value=\{reveal\}>\s*<ScrollView\s+ref=\{scroller\}/,
      );
  });

  it('scrolls clear of the keys while a search has them up', () => {
    expect(
      readFileSync(join(__dirname, '../../components/seating/SeatingReveal.tsx'), 'utf8'),
    ).toContain('Math.min(paneY + paneH, keyboardTopNow(origin) ?? Infinity)');
  });

  it.each(LAYOUTS)('is left out for whoever in the party wrote nothing, %s', (layout) => {
    const requests = (state: 'accessPickedOne' | 'accessPickedNone') => {
      const m = startOf(state, layout);
      const party = partyOf(m, m.picked);
      return party == null ? [] : membersOf(party).map((who) => requestOf(m, who));
    };

    expect(requests('accessPickedOne')).toEqual([null, 'Lip-reads, so a seat facing the speeches']);
    expect(requests('accessPickedNone')).toEqual([null, null]);
  });

  it.each(LAYOUTS)('is only the companion’s once the lead has a seat, %s', (layout) => {
    const m = startOf('accessCompanion', layout);
    const party = partyOf(m, m.picked);

    expect(party == null ? [] : membersOf(party)).toEqual([`Guest of ${LEAD[layout]}`]);
  });

  it.each(LAYOUTS)('is nothing for a guest who wrote nothing, %s', (layout) => {
    const m = startOf('accessNone', layout);
    const party = partyOf(m, m.picked);

    expect(party).not.toBeNull();
    expect(party == null ? [] : membersOf(party).map((who) => requestOf(m, who))).toEqual([null]);
  });

  it.each(LAYOUTS)('stays with each person at their own seat, %s', (layout) => {
    const m = startOf('accessTable', layout);
    const seated = m.items.find((it) => it.id === 't10')?.chairs.slice(0, 2) ?? [];

    expect(seated.map((chair) => requestOf(m, chair.who ?? ''))).toEqual([
      'A chair with arms, and room beside it for crutches',
      'Lip-reads, so a seat facing the speeches',
    ]);
  });

  it.each(LAYOUTS)('is whole at 100 characters, %s', (layout) => {
    expect(requestOf(startOf('accessLong', layout), LEAD[layout])).toHaveLength(100);
  });

  it.each(LAYOUTS)('is not there read only, or without Guests: Manage, %s', (layout) => {
    for (const state of ['accessReadOnly', 'accessNoGuests'] as const)
      expect(requestOf(startOf(state, layout), LEAD[layout]), state).toBeNull();
  });

  it('changes nothing about where a party can sit', () => {
    const asks = startOf('accessPicked', 'landscape');
    const plain = startOf('picked', 'landscape');
    const seat = { type: 'seatAt', id: 't4' } as const;

    expect(reduce(asks, seat).items).toEqual(reduce(plain, seat).items);
  });
});

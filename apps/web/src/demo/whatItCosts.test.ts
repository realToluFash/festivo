import { describe, expect, it } from 'vitest';

import {
  COSTS_PAGES,
  COSTS_STATES,
  afterOf,
  costRows,
  costsViewOf,
  eventRow,
  money,
  rangeOf,
  showsCard,
} from './whatItCosts.ts';

const total = (values: readonly (number | null)[]): number =>
  values.reduce<number>((sum, one) => sum + (one ?? 0), 0);

describe('What it costs on Reports (sc-106)', () => {
  it('links every state from the demo home', () => {
    const linked = COSTS_PAGES.flatMap((page) => page.states.map((state) => state.to)).join(' ');

    for (const state of COSTS_STATES) expect(linked).toMatch(new RegExp(`state=${state}(&|$| )`));
  });

  it('draws a sample whose rows add up to the event’s row, as sc-89 guarantees', () => {
    for (const state of ['costs', 'costs_one_category', 'costs_unpriced']) {
      const view = costsViewOf(state);
      const rows = costRows(view);
      const event = eventRow(view);

      expect(total(rows.map((row) => row.planned))).toBe(event.planned);
      expect(total(rows.map((row) => row.committed))).toBe(event.committed);
      expect(total(rows.map((row) => row.paid))).toBe(event.paid);
      expect(total(rows.map((row) => row.notPriced))).toBe(event.notPriced);
    }
  });

  it('puts the quotes not wholly in one category after the categories', () => {
    const rows = costRows(costsViewOf('costs'));
    const quotes = rows.filter((row) => row.line != null);

    expect(quotes.map((row) => [row.name, row.line])).toEqual([
      ['Glow Lighting', 'Covers no budget line'],
      ['Savour Kitchen', 'Catering · Staffing · Hire'],
    ]);
    expect(quotes[0]?.planned).toBeNull();
    expect(rows.indexOf(quotes[0] ?? rows[0]!)).toBeGreaterThan(
      rows.findIndex((row) => row.line == null),
    );
    expect(rows.some((row) => row.key === 'catering')).toBe(false);
  });

  it('reads Planned only for a category under no quote, and never 0 for one not priced', () => {
    const rows = costRows(costsViewOf('costs_unpriced'));
    const transport = rows.find((row) => row.key === 'transport');

    expect(transport).toMatchObject({ planned: null, unpriced: true, committed: null });
    expect(costRows(costsViewOf('costs_one_category')).filter((row) => row.line != null)).toEqual(
      [],
    );
  });

  it('gives the range lower first, with Budget’s sentence', () => {
    const range = rangeOf(costsViewOf('costs'));

    expect(range.range).toMatch(/^£[\d,]+ to £[\d,]+$/u);
    expect(range.line).toBe(
      'The lower figure is settled; the upper is if everybody still to answer says yes.',
    );
    expect(range.pairs.map((pair) => pair.sub)).toEqual(['96 coming', '133 coming']);
    expect(rangeOf(costsViewOf('costs_nobody_yes')).pairs[1]).toMatchObject({
      sub: '133 coming',
    });
    expect(rangeOf(costsViewOf('costs_nobody_yes')).pairs[0]).toMatchObject({
      label: 'Per head, settled',
      figure: 'No figure yet',
      sub: 'Nobody has said yes',
    });
  });

  it('shows the after-the-event figures with vendors only, and never before the end', () => {
    expect(afterOf(costsViewOf('costs'))).toBeNull();
    expect(afterOf(costsViewOf('costs_without_vendors'))).toBeNull();
    expect(afterOf(costsViewOf('costs_after'))?.map((pair) => pair.label)).toContain(
      'Paid to vendors, per head',
    );
    expect(afterOf(costsViewOf('costs_unrecorded'))?.map((pair) => pair.label)).not.toContain(
      'Paid to vendors, per head',
    );
  });

  it('pays to vendors after the event what the table says is paid', () => {
    const view = costsViewOf('costs_after');
    const paid = afterOf(view)?.find((pair) => pair.label === 'Paid to vendors');

    expect(paid?.figure).toBe(money(eventRow(view).paid ?? 0));
  });

  it('is shown with budget.read only', () => {
    expect(showsCard(null)).toBe(true);
    expect(showsCard('kemi')).toBe(false);
  });
});

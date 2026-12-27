import { describe, expect, it } from 'vitest';

import { costLine } from './budget.ts';
import { headsOf, lineAmounts, linesOf, sumLines } from './budgetHome.ts';
import {
  type MenuCourse,
  MENU_SAMPLES,
  MENU_STATES,
  averageOf,
  averageSentence,
  captionWhy,
  dishEntry,
  figuresOf,
  leftOutSentence,
  menuLineOf,
  perHeadHint,
  perHeadNamed,
  roundHalfUp,
  tableOf,
  waitingLine,
} from './menuLine.ts';
import { onlyPerHeadCatering } from './switchToMenu.ts';

const NONE = { notChosen: 0, needsHost: 0, menuChanged: 0, notNamed: 0 };
const mains = (third: MenuCourse['dishes'][number]): MenuCourse => ({
  name: 'Mains',
  dishes: [{ name: 'A', cost: 4200, guests: 0 }, { name: 'B', cost: 4800, guests: 0 }, third],
  kitchen: 10,
  skipped: 0,
});

describe('a catering line from the menu (sc-163895)', () => {
  it('costs kitchen’s choice at the plain mean of the course, as the AC’s example', () => {
    const table = tableOf(mains({ name: 'C', cost: 5500, guests: 0 }), NONE);

    expect(table.rows.find((one) => one.kind === 'kitchen')?.subtotal).toBe(48333);
  });

  it('enters a dish with variants once, at its Everyone variants’ mean', () => {
    const dish = {
      name: 'C',
      cost: null,
      guests: 0,
      variants: [
        { name: 'One', cost: 5000, forChildren: false, guests: 0 },
        { name: 'Two', cost: 6000, forChildren: false, guests: 0 },
        { name: 'Kids', cost: 2000, forChildren: true, guests: 0 },
      ],
    };

    expect(dishEntry(dish)).toEqual({ minor: 5500 });
    expect(tableOf(mains(dish), NONE).rows.find((one) => one.kind === 'kitchen')?.subtotal).toBe(
      48333,
    );
  });

  it('leaves the average unpriced when an Everyone variant has no cost, and names the dish', () => {
    const dish = {
      name: 'Small chops',
      cost: null,
      guests: 0,
      variants: [{ name: 'Fish', cost: null, forChildren: false, guests: 4 }],
    };
    const table = tableOf(mains(dish), NONE);

    expect(averageOf(mains(dish))).toEqual({
      priced: false,
      why: 'unpriced',
      dishes: ['Small chops'],
    });
    expect(table.noCost).toEqual([{ name: 'Small chops · Fish', guests: 4 }]);
    expect(captionWhy(table)).toBe('No average yet: Small chops has no cost.');
  });

  it('has no average when every dish is Children only', () => {
    const course: MenuCourse = {
      name: 'Desserts',
      dishes: [
        {
          name: 'Ice cream',
          cost: null,
          guests: 0,
          variants: [{ name: 'Vanilla', cost: 400, forChildren: true, guests: 3 }],
        },
      ],
      kitchen: 0,
      skipped: 0,
    };

    expect(captionWhy(tableOf(course, NONE))).toBe(
      'No average yet: no dish on Desserts is for everyone.',
    );
  });

  it('adds up the AC’s worked mains: £7,804.00 confirmed, £8,529.00 with 15 more', () => {
    const worked = figuresOf(MENU_SAMPLES.worked);
    const mainsTable = worked.tables.find((one) => one.name === 'Mains');

    expect(mainsTable?.subtotal).toBe(780400);
    expect(mainsTable == null ? 0 : mainsTable.subtotal + roundHalfUp(15 * (14500 / 3))).toBe(
      852900,
    );
  });

  it('has every course’s Guests column add up to the number coming', () => {
    for (const [key, sample] of Object.entries(MENU_SAMPLES))
      for (const table of figuresOf(sample).tables) expect(table.guests, key).toBe(sample.coming);
  });

  it('adds the tables’ rounded subtotals to the line’s figure', () => {
    const figures = figuresOf(MENU_SAMPLES.notCounted);

    expect(figures.confirmed).toBe(figures.tables.reduce((sum, one) => sum + one.subtotal, 0));
    expect(figures.picksIn).toBe(137);
    expect(figures.room).toBe(165);
  });

  it('says who is costed at the average, each part only at 1 or more', () => {
    expect(averageSentence(MENU_SAMPLES.average)).toBe(
      'Costed at the course’s average: 20 haven’t chosen, 3 waiting on you to choose, 5 whose dish changed, 2 not yet named.',
    );
    expect(averageSentence(MENU_SAMPLES.worked)).toBe(
      'Costed at the course’s average: 20 haven’t chosen.',
    );
  });

  it('says what it leaves out, in words', () => {
    const sample = MENU_SAMPLES.notCounted;

    expect(leftOutSentence(sample, figuresOf(sample))).toBe(
      'Not counted yet: 12 on Vegan tart (no cost yet), 30 on Desserts (no average yet: a dish has no cost), 4 companions waiting on their guest’s answer (in the upper figure).',
    );
    expect(leftOutSentence(MENU_SAMPLES.worked, figuresOf(MENU_SAMPLES.worked))).toBeNull();
    expect(captionWhy(figuresOf(MENU_SAMPLES.twoUnpriced).tables[2]!)).toBe(
      'No average yet: Vegan tart and Sorbet have no cost.',
    );
    expect(waitingLine(1)).toContain('1 companion waiting');
  });

  it('costs nothing with no menu, and only the upper figure with nobody coming', () => {
    expect(figuresOf(MENU_SAMPLES.noMenu)).toMatchObject({ confirmed: 0, potential: 0 });
    const nobody = figuresOf(MENU_SAMPLES.nobody);
    expect(nobody.confirmed).toBe(0);
    expect(nobody.potential).toBeGreaterThan(0);
  });

  it('is on the card at its two figures, and never counted as not priced', () => {
    const heads = headsOf('menu_average');
    const lines = linesOf('menu_average');
    const menu = lines.find((one) => one.basis === 'fromMenu');
    const figures = figuresOf(MENU_SAMPLES.average);

    expect(heads).toEqual({ coming: 167, ifAllCome: 182 });
    expect(menu == null ? null : lineAmounts(menu, heads)).toEqual({
      settled: figures.confirmed,
      ifAll: figures.potential,
    });
    expect(sumLines(linesOf('menu_average'), heads).notPriced).toBe(
      sumLines(linesOf('populated'), headsOf('populated')).notPriced,
    );
    expect(Object.keys(MENU_STATES)).toContain('menu_removed');
  });

  it('costs an NGN event in naira, six figures a cover, and leaves the pounds budget around it alone (#180041)', () => {
    const naira = figuresOf(MENU_SAMPLES.naira);
    const pounds = figuresOf(MENU_SAMPLES.average);
    const beef = naira.tables[1]?.rows.find((row) => row.name === 'Beef suya');

    expect(MENU_STATES.menu_ngn).toBe('naira');
    expect(MENU_SAMPLES.naira.currency).toBe('NGN');
    expect(beef).toMatchObject({ guests: 100, cost: 9_360_000, subtotal: 936_000_000 });
    expect(naira.confirmed).toBeGreaterThan(pounds.confirmed * 1000);
    const heads = headsOf('menu_ngn');
    const menu = linesOf('menu_ngn').find((one) => one.basis === 'fromMenu');
    expect(menu == null ? null : lineAmounts(menu, heads)).toEqual({
      settled: pounds.confirmed,
      ifAll: pounds.potential,
    });
  });

  it('reads Against plan’s fallback, never a blank or a raw basis', () => {
    expect(costLine(menuLineOf('average'))).toBe(
      'Its cost comes from the menu, so it takes no rate here.',
    );
  });

  it('names each Per head Catering line in Add a cost’s hint', () => {
    expect(perHeadHint(linesOf('add_cost_menu'))).toBe(
      'Dinner, £68.00 a head, and Drinks package, £22.00 a head, are also on the budget, so the same guests may be counted twice.',
    );
    expect(perHeadHint(linesOf('add_cost_menu_one'))).toBe(
      'Dinner, £68.00 a head, is also on the budget, so the same guests may be counted twice.',
    );
  });

  it('offers the switch beside the hint only when the hint names one line (sc-164563)', () => {
    const one = linesOf('add_cost_menu_one');
    expect(onlyPerHeadCatering(one)).toEqual(perHeadNamed(one)[0]);
    expect(perHeadNamed(linesOf('add_cost_menu'))).toHaveLength(2);
    expect(onlyPerHeadCatering(linesOf('add_cost_menu'))).toBeNull();
  });
});

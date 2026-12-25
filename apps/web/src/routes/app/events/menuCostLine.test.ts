import { type BudgetLine, type BudgetMenu, asBudgetMenu } from '@soirely/api-client';
import i18next from 'i18next';
import { describe, expect, it } from 'vitest';

import '../../../i18n/index.ts';
import {
  averageSentence,
  captionWhy,
  courseGuests,
  leftOutSentence,
  perHeadHint,
} from './menuCostLine.ts';

const t = i18next.getFixedT('en');
const EN = 'en-GB';

/** sc-163895's worked mains: 167 coming, 100 on £48, 37 on £42, 10 on kitchen's choice and 20 not chosen. */
function menu(fields: Partial<BudgetMenu> = {}): BudgetMenu {
  return {
    ...asBudgetMenu({
      hasMenu: true,
      confirmed: '7804.00',
      potential: '8529.00',
      answered: 147,
      room: 167,
      courses: [
        {
          id: 'mains',
          name: 'Mains',
          average: '48.33',
          missing: [],
          noneForEveryone: false,
          rows: [
            {
              id: 'j',
              kind: 'dish',
              name: 'Jollof',
              dishId: 'j',
              guests: 37,
              cost: '42.00',
              subtotal: '1554.00',
            },
            {
              id: 's',
              kind: 'dish',
              name: 'Suya',
              dishId: 's',
              guests: 100,
              cost: '48.00',
              subtotal: '4800.00',
            },
            {
              id: 'b',
              kind: 'dish',
              name: 'Sea bass',
              dishId: 'b',
              guests: 0,
              cost: '55.00',
              subtotal: '0.00',
            },
          ],
          kitchen: { guests: 10, subtotal: '483.33' },
          skipped: 0,
          notChosen: { guests: 20, subtotal: '966.67' },
          needsHost: { guests: 0, subtotal: '0.00' },
          menuChanged: { guests: 0, subtotal: '0.00' },
          notNamed: { guests: 0, subtotal: '0.00' },
          subtotal: '7804.00',
        },
      ],
      atAverage: { notChosen: 20, needsHost: 0, menuChanged: 0, notNamed: 0 },
      notCounted: { dishes: [], courses: [], waiting: 0 },
    }),
    ...fields,
  };
}

function perHead(label: string, rate: string): BudgetLine {
  return {
    id: label,
    label,
    category: 'catering',
    basis: 'per_head',
    rate,
    amount: null,
    currency: 'GBP',
    note: null,
    notPriced: false,
    quantity: { count: 167, source: 'accepted', reason: null },
    cost: { confirmed: '0', potential: '0' },
  };
}

describe('the From the menu line', () => {
  it('says who is costed at the average, each part only when it is 1 or more', () => {
    expect(averageSentence(t, menu(), EN)).toBe(
      'Costed at the course’s average: 20 haven’t chosen.',
    );
    expect(
      averageSentence(
        t,
        menu({ atAverage: { notChosen: 20, needsHost: 3, menuChanged: 5, notNamed: 2 } }),
        EN,
      ),
    ).toBe(
      'Costed at the course’s average: 20 haven’t chosen, 3 waiting on you to choose, 5 whose dish changed, 2 not yet named.',
    );
    expect(
      averageSentence(
        t,
        menu({ atAverage: { notChosen: 0, needsHost: 0, menuChanged: 0, notNamed: 0 } }),
        EN,
      ),
    ).toBeNull();
  });

  it('says in words what it leaves out', () => {
    const shown = menu({
      notCounted: {
        dishes: [{ id: 't', name: 'Vegan tart', dishId: 't', guests: 12 }],
        courses: [{ id: 'mains', name: 'Desserts', guests: 30, noneForEveryone: false }],
        waiting: 4,
      },
    });

    expect(leftOutSentence(t, shown, EN)).toBe(
      'Not counted yet: 12 on Vegan tart (no cost yet), 30 on Desserts (no average yet: a dish has no cost), 4 companions waiting on their guest’s answer (in the upper figure).',
    );
    expect(leftOutSentence(t, menu(), EN)).toBeNull();
  });

  it('names every dish that leaves a course with no average, or says none is for everyone', () => {
    const [course] = menu().courses;
    if (course == null) throw new Error('no course');

    expect(captionWhy(t, course, EN)).toBeNull();
    expect(captionWhy(t, { ...course, average: null, missing: ['Vegan tart'] }, EN)).toBe(
      'No average yet: Vegan tart has no cost.',
    );
    expect(captionWhy(t, { ...course, average: null, missing: ['Vegan tart', 'Sorbet'] }, EN)).toBe(
      'No average yet: Vegan tart and Sorbet have no cost.',
    );
    expect(
      captionWhy(t, { ...course, name: 'Desserts', average: null, noneForEveryone: true }, EN),
    ).toBe('No average yet: no dish on Desserts is for everyone.');
    expect(courseGuests(course)).toBe(167);
  });

  it('names each Per head line in Catering beside it, without refusing', () => {
    expect(perHeadHint(t, [perHead('Catering', '48.00')], EN)).toBe(
      'Catering, £48.00 a head, is also on the budget, so the same guests may be counted twice.',
    );
    expect(perHeadHint(t, [perHead('Catering', '48.00'), perHead('Canapés', '12.00')], EN)).toBe(
      'Catering, £48.00 a head, and Canapés, £12.00 a head, are also on the budget, so the same guests may be counted twice.',
    );
    expect(perHeadHint(t, [], EN)).toBeNull();
    expect(perHeadHint(t, [{ ...perHead('Canapés', '0.00'), notPriced: true }], EN)).toBeNull();
  });
});

import { describe, expect, it } from 'vitest';

import { intoForm } from './newEventFit.ts';

const SE = { keysUp: true, room: 387, bar: 70, foot: 110 };

describe('what goes into the form while the keys are up', () => {
  it.each([
    ['nothing, where the field fits over both', 207, { foot: false, bar: false }],
    ['Create event, where it does not fit over that', 208, { foot: true, bar: false }],
    [
      'Create event alone, as long as the field fits under the bar',
      317,
      { foot: true, bar: false },
    ],
    ['the bar too, where it does not', 318, { foot: true, bar: true }],
  ])('is %s', (_what, field, into) => {
    expect(intoForm({ ...SE, field })).toEqual(into);
  });

  it('is nothing with the keys down, or before a field is typed in', () => {
    const neither = { foot: false, bar: false };

    expect(intoForm({ ...SE, keysUp: false, field: 600 })).toEqual(neither);
    expect(intoForm({ ...SE, room: 50, field: 0 })).toEqual(neither);
  });
});

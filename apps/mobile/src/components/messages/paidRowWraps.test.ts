import { describe, expect, it } from 'vitest';

import { estimateBeside } from '../../kit/automaticMessages.ts';

const gaps = { label: 8, estimate: 10 };
const iPhone = 3;

describe('Before you come’s paid-texts row (sc-183125, on qa6’s sc-152062 #186254)', () => {
  it('keeps the estimate beside the label and switch while the label reads on one line next to both', () => {
    expect(estimateBeside({ room: 321, label: 160, toggle: 64, estimate: 78 }, gaps, iPhone)).toBe(
      true,
    );
  });

  it('drops a 142-credit estimate below a Spanish label that would not read whole beside it on an iPhone SE', () => {
    expect(estimateBeside({ room: 293, label: 196, toggle: 82, estimate: 104 }, gaps, iPhone)).toBe(
      false,
    );
  });

  it('drops the estimate below by a single point short', () => {
    expect(estimateBeside({ room: 319, label: 160, toggle: 64, estimate: 78 }, gaps, iPhone)).toBe(
      false,
    );
  });

  it('drops the estimate below when the row fills the room to within the pixel layout may have rounded away', () => {
    expect(estimateBeside({ room: 320, label: 160, toggle: 64, estimate: 78 }, gaps, iPhone)).toBe(
      false,
    );
    expect(
      estimateBeside({ room: 320.2, label: 160, toggle: 64, estimate: 78 }, gaps, iPhone),
    ).toBe(false);
  });

  it('waits below until every width has been laid out, so no first frame crushes the label', () => {
    expect(
      estimateBeside({ room: 320, label: undefined, toggle: 64, estimate: 78 }, gaps, iPhone),
    ).toBe(false);
    expect(
      estimateBeside({ room: undefined, label: 100, toggle: 64, estimate: 78 }, gaps, iPhone),
    ).toBe(false);
  });
});

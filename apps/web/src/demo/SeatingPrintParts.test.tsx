import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { cutHall } from './printKeyPlans.ts';
import { A4, partsLayout } from './printParts.ts';
import { PartsDocument } from './SeatingPrintParts.tsx';

afterEach(cleanup);

describe('a part page cuts its own items off at the strip’s outer edge (sc-149337)', () => {
  it('draws every own item inside a clip whose box is the page’s reach', { timeout: 60000 }, () => {
    const plan = cutHall();
    const parts = partsLayout(plan, A4);

    if (parts.refused) throw new Error('refused');
    const { container } = render(<PartsDocument plan={plan} paper="A4" ext="pdf" />);

    for (const page of parts.pages) {
      const letter = page.cell.letter;
      const group = container.querySelector(`[data-own-clip="${letter}"]`)!;
      const id = /^url\(#(.+)\)$/.exec(group.getAttribute('clip-path') ?? '')?.[1];
      const rect = container.querySelector(`clipPath[id="${id}"] > rect`)!;
      const { reach } = page;

      expect(id).toBe(`sp-own-${letter}`);
      expect(['x', 'y', 'width', 'height'].map((name) => Number(rect.getAttribute(name)))).toEqual([
        reach.x0,
        reach.y0,
        reach.x1 - reach.x0,
        reach.y1 - reach.y0,
      ]);
      expect(group.querySelectorAll(':scope > circle.sp-line')).toHaveLength(page.own.length);
    }
  });
});

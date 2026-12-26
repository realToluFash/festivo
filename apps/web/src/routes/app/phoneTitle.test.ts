import { expect, it } from 'vitest';

import { cssRule, mediaBlock, stylesheet } from '../../test-styles.ts';

const NARROW = '(width <= 40rem)';
const PARTS = stylesheet(`${import.meta.dirname}/../../components`, 'SettingsParts.css');
const DEMO = stylesheet(`${import.meta.dirname}/../../demo`, 'deskReflow.css');

it("gives a desk page's title the demo's size at a phone's width (sc-210692)", () => {
  const product = cssRule('.shell:not(.fits-phone) .desk-title', mediaBlock(NARROW, PARTS)).trim();

  expect(product).toContain('font: var(--typeTitlePhone);');
  expect(product).toBe(
    cssRule('.today.desk:not(.dp-fit) .desk-title', mediaBlock(NARROW, DEMO)).trim(),
  );
});

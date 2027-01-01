import { expect, it } from 'vitest';

import { cssRule, mediaBlock, stylesheet } from '../test-styles.ts';

const NARROW = '(width <= 40rem)';
const HEADING = '.demo-heading h1';
const SHEET = stylesheet(import.meta.dirname, 'demo.css');

it("titles a signed-out page at the product's size at a phone's width (sc-213237)", () => {
  const afterBase = SHEET.slice(SHEET.indexOf(`${HEADING} {`));
  const demo = cssRule(HEADING, mediaBlock(NARROW, afterBase)).trim();
  const phoneBlocks = stylesheet(`${import.meta.dirname}/..`, 'styles.css')
    .split(`@media ${NARROW} {`)
    .slice(1)
    .map((rest) => mediaBlock(NARROW, `@media ${NARROW} {${rest}`));
  const product = phoneBlocks.map((block) => cssRule('.auth-heading h1', block)).find(Boolean);

  expect(demo).toContain('font: var(--typeTitlePhone);');
  expect(demo).toBe(product?.trim());
});

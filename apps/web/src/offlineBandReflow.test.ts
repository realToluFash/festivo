import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { cssRule, stylesheet } from './test-styles.ts';

const WEB_SRC = import.meta.dirname;

/** Rules that pad the shell's content sideways on a page that can carry the band: `.is-card` and `.fits-phone` pages have none. */
function rulesPaddingBandedContent(): string[] {
  return readdirSync(WEB_SRC, { recursive: true, encoding: 'utf8' })
    .filter((file) => file.endsWith('.css') && !file.startsWith('demo/'))
    .flatMap((file) =>
      [
        ...readFileSync(join(WEB_SRC, file), 'utf8')
          .replaceAll(/\/\*[\s\S]*?\*\//gu, '')
          .matchAll(/([^{};]+)\{([^{}]*)\}/gu),
      ]
        .map(([, selector = '', body = '']) => ({ selector: selector.trim(), body }))
        .filter(
          ({ selector, body }) =>
            /\.shell-content(?![\w-])(?!\.is-card)/u.test(selector) &&
            !/\.fits-phone|\.is-card/u.test(selector) &&
            /(?:^|[\s;])padding(?:-inline\S*)?\s*:/u.test(body),
        )
        .map(({ selector }) => `${file}: ${selector}`),
    )
    .sort();
}

describe('the offline band at a phone’s width (sc-155961)', () => {
  it('pulls out by the same --shellInline the content is padded by', () => {
    expect(cssRule('.offline-band')).toContain(
      'margin: calc(-1 * var(--shellBlock)) calc(-1 * var(--shellInline)) var(--shellBlock);',
    );
    expect(cssRule('.shell-content')).toContain('padding: var(--shellBlock) var(--shellInline);');
  });

  it('is never outrun by a page that narrows the content’s sides: it sets --shellInline, not the padding', () => {
    expect(rulesPaddingBandedContent()).toEqual(['styles.css: .shell-content']);
  });

  it.each([
    ['routes/app/events', 'menu.css', '.mc.desk-page'],
    ['routes/app/events', 'kitchenScreen.css', '.kitchen.desk-page'],
  ])('%s/%s narrows the sides through --shellInline', (dir, file, page) => {
    expect(cssRule(`.shell-content:has(${page})`, stylesheet(join(WEB_SRC, dir), file))).toContain(
      '--shellInline: var(--spaceSm);',
    );
  });
});

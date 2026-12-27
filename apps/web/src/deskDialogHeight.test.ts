import { globSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { stylesheet } from './test-styles.ts';

const DESK = stylesheet(import.meta.dirname, 'components/SettingsParts.css');

describe('a desk dialog on a phone whose browser bars are showing (sc-204965)', () => {
  it.each(['.desk-dialog', '.desk-ask'])('%s is no taller than the visible page', (selector) => {
    const own = DESK.split(`\n\n${selector} {`)[1]?.split('}')[0];

    expect(own).toContain('max-height: calc(100dvh - 2 * var(--space6xl));');
  });

  it('no desk dialog is limited by 100vh, which counts the page behind the bars', () => {
    const tall = globSync('**/*.css', { cwd: import.meta.dirname }).filter((sheet) =>
      /height: calc\(100vh - 2 \* var\(--space(?:6xl|Xl)\)\)/u.test(
        readFileSync(join(import.meta.dirname, sheet), 'utf8'),
      ),
    );

    expect(tall).toEqual([]);
  });
});

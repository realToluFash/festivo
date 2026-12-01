import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const source = readFileSync(join('src', 'components', 'AskLayer.tsx'), 'utf8');

describe('an ask lowers the keys and gives them back only when it is kept (sc-108268)', () => {
  it('holds the keys as it mounts', () => {
    expect(source).toMatch(/useEffect\(\(\) => \{\s*const giveKeysBack = holdKeysForAsk/u);
  });

  it('gives them back as it closes once Keep editing or the escape was used, and not when its verb was pressed or something else closed it', () => {
    expect(source).toMatch(
      /return \(\) => \{\s*if \(confirmed\.current \|\| !kept\.current\) return;\s*const field = giveKeysBack\(\)/u,
    );
    expect(source).toMatch(/confirmed\.current = true;\s*onConfirm\?\.\(\)/u);
  });

  it('leaves Keep editing and the escape to close it, through one wrapper that marks it kept', () => {
    expect(source).toMatch(/kept\.current = true;\s*onKeep\(\);/u);
    expect(source).toMatch(/onPress=\{keepAsk\}/u);
    expect(source).toMatch(/onAccessibilityEscape=\{keepAsk\}/u);
  });
});

const sources = (folder: string): string[] =>
  readdirSync(folder, { recursive: true, encoding: 'utf8' })
    .filter((file) => /(?<!\.test)\.tsx?$/u.test(file))
    .map((file) => join(folder, file));

describe('what the app does on purpose ends the raises after Keep editing (sc-108268)', () => {
  it('puts the keys away through putKeysAway, outside the demo', () => {
    const ownWay = [
      join('src', 'components', 'keyboardWatch.ts'),
      join('src', 'components', 'AskLayer.tsx'),
    ];
    const dismissing = [...sources('src'), ...sources('app')]
      .filter((file) => !file.startsWith(join('src', 'demo')) && !ownWay.includes(file))
      .filter((file) =>
        /^(?!\s*(?:\/\/|\/\*)).*Keyboard\.dismiss\(\)/mu.test(readFileSync(file, 'utf8')),
      );

    expect(dismissing, 'Call putKeysAway, or Keep editing may raise the keys again.').toEqual([]);
  });

  it.each([
    ['keyboardWatch.ts', 'export function putKeysAway(): void {'],
    ['keyboardWatch.ts', 'export function blurNatively(field: HostInstance): void {'],
    ['Field.tsx', 'export function keysStayDown(): void {'],
  ])('%s ends them first in %s', (file, opening) => {
    const text = readFileSync(join('src', 'components', file), 'utf8');

    expect(text).toContain(`${opening}\n  endRaiseWatch();`);
  });

  it('ends them before the keys are put down for a step that closes', () => {
    const text = readFileSync(join('src', 'components', 'keyboardWatch.ts'), 'utf8');

    expect(text).toMatch(/\): \(\) => void \{\s*endRaiseWatch\(\);\s*return keysDownThen\(/u);
  });

  it('ends them as the Create walk turns a step', () => {
    const walk = readFileSync(join('src', 'components', 'CreateWalkWindow.tsx'), 'utf8');

    expect(walk).toMatch(/holding\.current = null;\s*putKeysAway\(\);/u);
  });
});

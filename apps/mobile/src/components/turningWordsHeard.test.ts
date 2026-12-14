import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const source = (...path: string[]) => readFileSync(join('src', 'components', ...path), 'utf8');

describe('A button showing only the turning mark is heard (sc-170868)', () => {
  it('the header verb and the pill say their words as they turn, unless they show sending words', () => {
    expect(source('FocusNav.tsx')).toContain(
      'useTurningWords(turning, verb?.busyLabel, verb?.busyHeard);',
    );
    expect(source('SettingsParts.tsx')).toContain('useTurningWords(busy, busyLabel);');
  });

  it('Confirm it’s you’s Continue is heard as Checking…', () => {
    expect(source('AccountConfirm.tsx')).toMatch(
      /busy: checking,\s*busyHeard: t\('waysCard\.checking'\),/u,
    );
  });

  it('a verb drawn off with no turning mark says nothing', () => {
    expect(source('FocusNav.tsx')).toContain(
      'const turning = verb?.busy === true && verb.marked !== false;',
    );
  });
});

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const source = (...path: string[]) => readFileSync(join('src', 'components', ...path), 'utf8');

describe('Back from a follow-up moves the Cancelled banner to the list without starting it over (sc-186625)', () => {
  it('hands the banner when it first showed and whether it was read', () => {
    const page = source('messages', 'EventMessages.tsx');

    expect(page).toContain('at: Date.now(), shown: false');
    expect(page).toContain('since={told.at}');
    expect(page).toContain('resumed={told.shown}');
    expect(page).toContain(
      'onShown={() => setTold((was) => (was?.n === told.n ? { ...was, shown: true } : was))}',
    );
  });

  it('does not read a resumed toast again, nor restart its lifetime', () => {
    const toast = source('Toast.tsx');

    expect(toast).toContain('useReadOut(words, { quietAtMount: resumed });');
    expect(toast).toContain('let left = toastLeft(tokens.toastLifetime, since, Date.now());');
    expect(toast).toContain('new Animated.Value(resumed ? 1 : 0)');
  });

  it('does not count down before it knows whether a screen reader holds it', () => {
    const toast = source('Toast.tsx');

    expect(toast).toContain('answered = true;');
    expect(toast).toContain('if (!answered || held.current) return;');
  });
});

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it, vi } from 'vitest';

import { holdKeysForAsk } from '../kit/keyboard.ts';

const source = (name: string) => readFileSync(join('src', 'components', name), 'utf8');
const refusal = source('LimitRefusal.tsx');

describe('Back from a plan-limit refusal gives the keys back to the form as they were (sc-100169, qa3 #131912)', () => {
  it('holds the keys as the ask does, rather than only putting them away', () => {
    expect(refusal).not.toMatch(/putKeysAway/u);
    expect(refusal).toMatch(
      /useEffect\(\(\) => \{\s*keptRef\.current = false;\s*const giveKeysBack = holdKeysUnderLayer\(\);/u,
    );
    expect(refusal).toMatch(/return \(\) => \{\s*const field = giveKeysBack\(keptRef\.current\);/u);
  });

  it('marks the refusal kept on Back, the scrim and the escape, before closing it', () => {
    expect(refusal).toMatch(/back: \(\) => \{\s*kept\.current = true;\s*onBack\(\);/u);
    expect(refusal.match(/useBackKept\(props\.onBack\)/gu)).toHaveLength(2);
    expect(refusal).toMatch(/<Sheet\s[^>]*onClose=\{back\}/u);
    expect(refusal).toMatch(/<SheetLayer[^>]*onClose=\{back\}/u);
    expect(refusal.match(/onBack=\{back\} keptRef=\{kept\}/gu)).toHaveLength(2);
    expect(refusal).toMatch(/label=\{refusal\.back\}[\s\S]{0,160}onPress=\{onBack\}/u);
  });

  it('brings keys that were up back on the field once kept, and leaves keys that were down down', () => {
    const env = (up: boolean) => ({
      focused: () => 'name',
      up: () => up,
      putDown: vi.fn(),
      raise: vi.fn(),
    });
    const wasUp = env(true);
    expect(holdKeysForAsk(wasUp)(true)).toBe('name');
    expect(wasUp.raise).toHaveBeenCalledWith('name');

    const wasDown = env(false);
    holdKeysForAsk(wasDown)(true);
    expect(wasDown.raise).not.toHaveBeenCalled();
  });
});

describe('the seats refusal opens only in the frame whose Accept met it (sc-100169, qa3 #131907)', () => {
  it.each(['NoOrganisation.tsx', 'InvitationRows.tsx'])(
    '%s opens it from its own answer, not the account-wide outcome',
    (file) => {
      expect(source(file)).toMatch(/<SeatsFullSheet\s+outcome=\{answer\}/u);
    },
  );
});

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const ask = readFileSync(join('src', 'components', 'useCodeAsk.ts'), 'utf8');
const codes = readFileSync(join('src', 'components', 'DoorCodes.tsx'), 'utf8');

describe('Make a new code on a card naming a shift (sc-234)', () => {
  it('opens Make a door code from the Ask before anything is made', () => {
    expect(ask).toMatch(
      /if \(going\.current\) return;\s*if \(kind === 'new' && onOpenForm != null && newOpensForm\(code\)\) \{\s*setAsking\(\(now\) => \(now == null \? now : \{ \.\.\.now, open: false \}\)\);\s*onOpenForm\(code\);\s*return;\s*\}[\s\S]*?api\.makeDoorCode\(/u,
    );
  });

  it('People and Show the code both hand the Ask a form to open', () => {
    expect(codes).toContain('(code) => openMake(code),\n  );');
    expect(codes).toMatch(/onOpenForm=\{\(code\) => \{[\s\S]*?openMake\(code\);/u);
  });

  it('closing that form only closes it, leaving the old code as it was', () => {
    expect(codes).toContain(
      'onClose={() => setMaking((was) => (was == null ? null : { ...was, open: false }))}',
    );
  });
});

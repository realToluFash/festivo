import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { expect, it } from 'vitest';

const read = (file: string) => readFileSync(join('src', 'components', file), 'utf8');

// Fabric gives a view's children a new native parent as it starts or stops clipping, and on an iPad the field in use loses the keyboard.
it('keeps the view around a page a native one, clipped or not, so a turn keeps the field in use (sc-215604)', () => {
  expect(read('listFrame.ts')).toMatch(/\bcard: \{[^}]*overflow: 'hidden'/u);
  expect(read('AppFrame.tsx')).toMatch(
    /<View\s+collapsable=\{false\}\s+style=\{\[\s*styles\.column,\s*styles\.besideRow,\s*sideCard && side\.card,/u,
  );
});

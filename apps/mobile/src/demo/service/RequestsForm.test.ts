import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const form = readFileSync(join(__dirname, 'RequestsForm.tsx'), 'utf8');

describe('Add request’s Cancel (sc-4023, #113354)', () => {
  it('is the bordered secondary button beside Add request, as the product and Floor draw it', () => {
    expect(form).toMatch(/<SecondaryButton label="Cancel" paired /);
    expect(form).not.toMatch(/<QuietButton label="Cancel"/);
  });

  it('stacks under Add request in the phone’s sheet', () => {
    expect(form).toMatch(/<SecondaryButton label="Cancel" stacked /);
  });
});

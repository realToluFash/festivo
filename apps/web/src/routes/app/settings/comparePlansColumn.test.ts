import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const read = (path: string) => readFileSync(join(import.meta.dirname, path), 'utf8');

const labelColumn = (css: string) => /\.cp-corner\s*\{[^}]*?\bwidth:\s*([^;]+);/.exec(css)?.[1];

describe('The label column of Compare plans (sc-224337)', () => {
  it('takes 28% of the table, as its demo does', () => {
    expect(labelColumn(read('comparePlans.css'))).toBe('28%');
    expect(labelColumn(read('../../../demo/comparePlans.css'))).toBe('28%');
  });
});

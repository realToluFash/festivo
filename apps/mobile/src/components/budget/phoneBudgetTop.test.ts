import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const budget = readFileSync(join(import.meta.dirname, 'EventBudget.tsx'), 'utf8');
const demo = readFileSync(
  join(import.meta.dirname, '..', '..', 'demo', 'budget', 'BudgetParts.tsx'),
  'utf8',
);

const styleOf = (source: string, name: string) =>
  new RegExp(`^  ${name}: \\{([^}]*)\\}`, 'mu').exec(source)?.[1] ?? '';

describe('the phone Budget’s top (sc-210908)', () => {
  it('opens 14 pt under the event’s head, as the demo’s title does', () => {
    expect(styleOf(demo, 'title')).toContain('paddingTop: 14');
    expect(styleOf(budget, 'phone')).toContain('paddingTop: 14');
  });

  it('adds nothing more above the phone title', () => {
    expect(budget).toContain('style={[styles.heading, !phone && styles.tabletHeading]}');
    expect(styleOf(budget, 'heading')).not.toContain('padding');
  });
});

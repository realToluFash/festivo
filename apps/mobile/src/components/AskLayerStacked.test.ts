import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { actionBoxes } from './textActionBox.ts';

const read = (file: string) => readFileSync(join('src', 'components', file), 'utf8');
const ask = read('AskLayer.tsx');
const rows = read('SummaryRows.tsx');
const action = rows.slice(rows.indexOf('export function TextAction('));

describe('a wrapped label in an ask’s stacked actions ends at the right edge (sc-219826)', () => {
  it('asks for it on both actions, and only while they stack', () => {
    const actions = ask.match(/<TextAction\b[\s\S]*?\n\s*\/>/gu) ?? [];

    expect(actions).toHaveLength(2);
    for (const markup of actions) expect(markup).toMatch(/\n\s*ends=\{stacked\}\n/u);
  });

  it('aligns the label right, in a box no wider than the dialog’s content', () => {
    expect(action).toMatch(/\n\s*ends = false,\n/u);
    expect(action).toContain('ends && actionBoxes.ends,');
    expect(action).toContain('ends && actionBoxes.endsLabel,');
    expect(actionBoxes.endsLabel.textAlign).toBe('right');
    expect(actionBoxes.ends.maxWidth).toBe('100%');
    expect(ask.match(/style=\{stacked && styles\.stacked\}/gu)).toHaveLength(2);
    expect(ask).toMatch(/\n {2}stacked: \{ maxWidth: '100%' \}/u);
  });

  it('leaves the words beside the turning mark at the left', () => {
    const busy = /<TurningMark side=\{BUSY_MARK\} \/>[\s\S]*?<\/Text>/u.exec(ask)?.[0];

    expect(busy).toContain('style={styles.secondary}');
    expect(ask).not.toContain('textAlign');
  });
});

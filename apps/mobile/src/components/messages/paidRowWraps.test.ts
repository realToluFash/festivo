import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

const card = readFileSync(new URL('./AutomaticCard.tsx', import.meta.url), 'utf8');

function styleOf(name: string): string {
  const at = card.indexOf(`\n  ${name}: {`);
  expect(at).toBeGreaterThan(-1);
  return card.slice(at, card.indexOf('}', at) + 1);
}

describe('Before you come’s paid-texts row (sc-183125, on qa6’s sc-152062 #183076)', () => {
  it('keeps the estimate beside the label and switch only while the label fits on one line beside both', () => {
    expect(card).toContain('<View style={[styles.inset, styles.paid]} testID="auto.paid">');
    expect(styleOf('paid')).toContain("flexWrap: 'wrap'");
    expect(styleOf('paidTop')).not.toContain('flexBasis');
  });

  it('sizes the label to its words, so it wraps only at spaces and leaves the switch whole', () => {
    expect(card).toContain(
      '<Text size={15} weight="semibold" style={styles.paidName}>\n              {view.texts.name}',
    );
    expect(styleOf('paidName')).toBe('\n  paidName: { flexGrow: 1, flexShrink: 1 }');
  });
});

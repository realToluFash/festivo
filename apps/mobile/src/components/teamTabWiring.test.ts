import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

const team = readFileSync(new URL('./TeamTab.tsx', import.meta.url), 'utf8');
const styleOf = (name: string) =>
  new RegExp(`\\n  ${name}: \\{[\\s\\S]*?\\n  \\},`, 'u').exec(team)?.[0] ?? '';

describe("the lead's Team on the app (sc-36034)", () => {
  it('leaves Move someone here pressable offline across its whole width, since Android turns a disabled view off', () => {
    const move = /<Pressable\s+ref=\{moverRef\}[\s\S]*?<\/Pressable>/u.exec(team)?.[0] ?? '';

    expect(move).toContain('onPress={onMove}');
    expect(move).not.toContain('disabled');
    expect(move).toContain(
      "accessibilityHint={online ? undefined : t('service.team.needsConnection')}",
    );
  });

  it('draws Move someone here solid again once the connection is back', () => {
    expect(styleOf('moveOff')).toContain("borderStyle: 'dashed'");
    expect(styleOf('move')).toContain("borderStyle: 'solid'");
  });

  it('scrolls up to the card when a move was beaten, without animation under Reduce Motion', () => {
    expect(team).toMatch(/if \(beaten == null\) return;\s+page\.current\?\.scrollTo\(/u);
    expect(team).toContain('animated: !still');
    expect(team).toMatch(/<ScrollView\s+ref=\{page\}/u);
  });

  it('draws the chosen place’s bar as a view, not a left border', () => {
    expect(team).toContain('{lit && <View style={styles.litBar} />}');
    expect(team).not.toContain('borderLeft');
  });

  it('keeps the same gap above the first person offered as between them', () => {
    expect(team).toContain('<View accessibilityRole="radiogroup" style={styles.choices}>');
    expect(team).toContain('choices: { gap: tokens.spaceXs }');
    expect(styleOf('choice')).not.toContain('marginTop');
  });
});

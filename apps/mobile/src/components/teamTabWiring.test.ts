import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

const team = readFileSync(new URL('./TeamTab.tsx', import.meta.url), 'utf8');
const serviceTabs = readFileSync(new URL('./ServiceTabs.tsx', import.meta.url), 'utf8');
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

describe('the phone Team page beside Service and Floor (sc-212752)', () => {
  it('sits 16 from the sides and 8 from the top, with 12 between its blocks', () => {
    expect(team).toContain('body: { padding: tokens.spaceXl, gap: tokens.spaceLg }');
    expect(team).toContain('bodyPhone: { paddingTop: tokens.spaceSm }');
  });

  it('keeps those insets while the team loads or fails to, so the back link does not move', () => {
    const pages = team.match(/styles\.body,\s+phone && styles\.bodyPhone,/gu) ?? [];

    expect(pages).toHaveLength(2);
    expect(team.match(/styles\.body,/gu)).toHaveLength(2);
  });
});

describe('the tablet Team keyboard cycle (sc-181756)', () => {
  it('uses the Android draw-order cycle for Team in both tablet layouts', () => {
    expect(serviceTabs).toContain("TabCycleView != null && kind !== 'phone' && chosen === 'team'");
    expect(serviceTabs).toContain('TABLET_TEAM_CYCLE = [TEAM_PAGE, TAB_BAR]');
    expect(serviceTabs).toContain('cyclePageId={teamCycle ? TEAM_PAGE : undefined}');
    expect(serviceTabs).toContain('nativeID={cycle == null ? undefined : TAB_BAR}');
    expect(team).toContain("KINDS = ['section', 'kitchen']");
  });

  it('exposes the Team page to the cycle while the Move panel is closed', () => {
    expect(team).toContain('nativeID={moving == null ? cyclePageId : undefined}');
  });
});

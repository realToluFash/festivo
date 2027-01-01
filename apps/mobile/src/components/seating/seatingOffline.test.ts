import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const screen = readFileSync(join('src', 'components', 'EventScreen.tsx'), 'utf8');
const seating = readFileSync(join('src', 'components', 'seating', 'EventSeating.tsx'), 'utf8');
const panel = readFileSync(join('src', 'components', 'seating', 'SeatingArrangePanel.tsx'), 'utf8');
const tablet = readFileSync(join('src', 'components', 'seating', 'SeatingTablet.tsx'), 'utf8');
const sheets = readFileSync(join('src', 'components', 'seating', 'SeatingSheets.tsx'), 'utf8');

describe('Seating offline (sc-5034, qa6’s #149554)', () => {
  it('draws only its own notice: the app-wide band does not show over it', () => {
    expect(screen).toContain("const ownOffline = ownBar || (area === 'seating' && !noSeating);");
    expect(screen).toContain('ownOffline ? null : opened.stale');
  });

  it('puts the tablet’s offline line ahead of any message but a refusal while arranging', () => {
    expect(seating).toContain(
      "const refusedWhileArranging = arrangeable && message?.tone === 'amber' ? message : null;",
    );
    expect(seating).toMatch(
      /const bar: Message \| null =\s+refusedWhileArranging \?\?\s+offlineLine \?\?\s+message \?\?/u,
    );
  });

  it('keeps Snap to grid under Room, switched off, with no read-only line (qa3’s #154201)', () => {
    expect(panel).toMatch(
      /on=\{arrange\.snapOn\}\s+disabled=\{!editable\}\s+onChange=\{arrange\.setSnapOn\}/u,
    );
    expect(panel).not.toContain('seating.readOnly');
  });

  it('keeps Add table, Add row and Add seat on the plan offline, off (qa’s #159577)', () => {
    expect(tablet).toMatch(/const adds = adding\(\{ manages, floorPlan: view === .plan.,/u);
    expect(tablet).toContain('const add = adds && (');
    expect(tablet).toContain(
      '<AddTools arrange={arrange} off={!editable} menu={menu} onMenu={setMenu} />',
    );
    expect(tablet).toContain('onPress={off ? undefined : onPress}');
  });

  it('says why a table’s sheet is off under its title, in place of the pick line (ux’s #159651)', () => {
    expect(seating).toMatch(/readOnly=\{!manages\}\s+offline=\{offline\}/u);
    expect(sheets).toMatch(
      /<SheetTitle words=\{name\} onClose=\{onClose\} \/>\s+\{offline && <OfflineNote \/>\}/u,
    );
    expect(sheets).toContain('{party != null && !offline && (');
  });

  it('keeps a chosen chair’s Unseat, Move to… and Mark unusable in place, off (ux’s #159681)', () => {
    expect(sheets).toContain(
      "kind={readOnly || offline ? 'off' : pill === 'seat' ? 'primary' : 'secondary'}",
    );
    for (const act of ['unseat', 'moveTo', 'mark'])
      expect(sheets).toMatch(
        new RegExp(`off=\\{offline\\}\\s+testID="seating\\.sheet\\.${act}"`, 'u'),
      );
  });
});

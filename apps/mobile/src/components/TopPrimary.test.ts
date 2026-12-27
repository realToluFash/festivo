import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const primary = readFileSync(join('src', 'components', 'TopPrimary.tsx'), 'utf8');
const exporting = readFileSync(join('src', 'components', 'GuestExport.tsx'), 'utf8');

describe('the title row’s pills at the largest text sizes (sc-67659)', () => {
  it('grows the labelled primary, + Add guest and + New event, to hold its words', () => {
    expect(primary).toMatch(
      /glyph="plus"\s+height=\{tokens\.sizeHit\}\s+full=\{false\}\s+grows\s/u,
    );
  });

  it('chooses the words or the round + from the growing pill it draws, measured on one line', () => {
    expect(primary).toMatch(
      /<Pill\s+label=\{label\}\s+glyph="plus"\s+height=\{tokens\.sizeHit\}\s+full=\{false\}\s+grows\s+focusable=\{false\}\s+\/>/u,
    );
    expect(primary).toMatch(/measure: \{[^}]*width: 10000,/u);
  });

  it('grows Export to hold its word', () => {
    expect(exporting).toMatch(
      /kind="secondary"\s+height=\{tokens\.sizeHit\}\s+full=\{false\}\s+grows\s/u,
    );
  });

  it('draws Export’s offline words whole, under the title’s cap', () => {
    expect(exporting).toMatch(
      /<CappedWholeWords\s+size=\{13\.5\}[^>]*>\s+\{t\('guestExport\.needsConnection'\)\}/u,
    );
  });
});

describe('Export’s title at the largest text sizes (sc-72136)', () => {
  it('draws the title as a Title given the row’s room, reporting the size it drew', () => {
    expect(exporting).toMatch(
      /<Title\s+size=\{TITLE\}[^<]*\sroom=\{room > 0 [^<]*\sonDrawn=\{onDrawn\}\s*>\s+\{title\}\s+<\/Title>/u,
    );
  });

  it('puts Cancel under the title by the shared rule', () => {
    expect(exporting).toMatch(/import \{ cancelUnder \} from '\.\.\/layout\/titleFit\.ts';/u);
    expect(exporting).toMatch(/const under = cancelUnder\(/u);
  });

  it('caps the sheet’s and the panel’s body at the title’s drawn size', () => {
    expect(exporting.match(/<TitleCap\.Provider value=\{drawn\}>/gu)).toHaveLength(2);
    expect(exporting.match(/onDrawn=\{setDrawn\}/gu)).toHaveLength(2);
  });

  it('scrolls the note and Share with the body in the sheet and the panel', () => {
    expect(
      exporting.match(/\{scrolls && <View style=\{styles\.footScrolled\}>\{foot\}<\/View>\}/gu),
    ).toHaveLength(2);
  });
});

describe('Export’s Share at the largest text sizes (sc-72136, QA #72920)', () => {
  it('hands the file to the share sheet only once every sheet’s window is down', () => {
    expect(exporting).toMatch(
      /props\.onShare\(\);\s+await sheetsGone\(\);[^]*?\s+hand\(\)\.catch\(/u,
    );
  });
});

const messages = readFileSync(join('src', 'components', 'messages', 'EventMessages.tsx'), 'utf8');

describe('Messages’ + New by the title on a tablet (sc-107762)', () => {
  it('chooses the labelled + New or the round + by the shared rule, from the title’s slot', () => {
    expect(messages).toMatch(
      /const newLabel = usePrimaryLabel\(\{\s+title: t\('eventNav\.messages'\),/u,
    );
    expect(messages).toMatch(
      /<View style=\{styles\.grow\} onLayout=\{newLabel\.onSlot\}>\s+\{newLabel\.measure\}/u,
    );
    expect(messages).toMatch(/\{!phone && manages && newWide && \(\s+<Pill/u);
    expect(messages).toMatch(/\{!phone && manages && !newWide && \(\s+<TopPrimary/u);
  });

  it('draws the round + off on a closed event, named with the reason', () => {
    expect(messages).toMatch(
      /<TopPrimary[^>]*\soff=\{closed != null\}\s+accessibilityLabel=\{newName\}/u,
    );
    expect(primary).toMatch(/disabled=\{off\}/u);
    expect(primary).toMatch(/off \? tokens\.colorInkSecondary : tokens\.colorInkOnDark/u);
    expect(primary).toMatch(/off: \{ backgroundColor: tokens\.colorNeutralFill \}/u);
  });
});

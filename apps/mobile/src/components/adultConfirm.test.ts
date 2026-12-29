import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const read = (name: string) => readFileSync(join('src', 'components', name), 'utf8');
const redeem = read('Redeem.tsx');

describe('18 or older, confirmed before a door code sends its phone code (sc-206778)', () => {
  it('starts unticked each time the step opens', () => {
    expect(redeem).toContain('const [adult, setAdult] = useState(false);');
    expect(redeem).toMatch(/<EventStep\s+key=\{key\}/u);
  });

  it('docks the box over Send code, and scrolls it with the fields at the accessibility sizes', () => {
    expect(redeem).toMatch(
      /\{!over && confirm\}\s*<View style=\{styles\.sendAndPrivacy\}>\s*<PrimaryButton\s*label=\{t\('redeem\.phone\.sendCode'\)\}/u,
    );
    expect(redeem).toMatch(
      /<\/FieldsAboveSend>\s*\{!signedIn && over && \(\s*<View[^>]*>\s*\{confirm\}/u,
    );
  });

  it('puts the keys away and takes the screen reader to the box when it alone stops the press', () => {
    expect(redeem).toMatch(
      /putKeysAway\(\);\s*setStoppedAtBox\(\{\}\);\s*setTimeout\(\(\) => moveScreenReaderFocus\(adultBox\.current\), SETTLED_MS\);/u,
    );
  });

  it('is a checkbox whose hint carries the refusal, read out on every press it stops', () => {
    const box = read('AdultConfirm.tsx');
    expect(box).toContain('accessibilityRole="checkbox"');
    expect(box).toContain('accessibilityState={{ checked: on, disabled: busy }}');
    expect(box).toContain('accessibilityHint={said ?? undefined}');
    expect(redeem).toContain('useReadOut(adultSaid, { answer: attempt });');
  });
});

describe('the host is told to add only staff of 18 or older (sc-206778)', () => {
  it('leads Make a door code and Someone’s at the door, until the door is refused', () => {
    expect(read('MakeDoorCode.tsx')).toMatch(
      /<AdultGuidance testID="door\.make\.adults" \/>\s*<View>\s*<SectionHead title=\{t\('doorCodes\.shift'\)\}/u,
    );
    expect(read('WhosHereScreen.tsx')).toMatch(
      /\{!refused && <AdultGuidance testID="whosHere\.door\.adults" \/>\}\s*<Field label=\{t\('whosHere\.name'\)\}/u,
    );
  });
});

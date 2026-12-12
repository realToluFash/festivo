import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const text = readFileSync(join('src', 'components', 'Text.tsx'), 'utf8');

describe('Text draws the line textLineHeight chooses, over its caller style (sc-145604)', () => {
  it("chooses it from the caller's style and the text size", () => {
    expect(text).toMatch(/const lineHeight = textLineHeight\(Platform\.OS, fontScale, \{/u);
    expect(text).toMatch(/const given = StyleSheet\.flatten\(style\);/u);
    expect(text).toMatch(/^ {4}given,$/mu);
  });

  it('puts it after the style, so a style line height is drawn respaced', () => {
    expect(text).toMatch(/\s+style,\s+lineHeight != null && \{ lineHeight \},\s+\],/u);
  });

  it('is made again under textRemountKey, at the window size, so a decorated text keeps its line on a turn (sc-150522)', () => {
    expect(text).toMatch(/const \{ fontScale, width, height \} = useWindowDimensions\(\);/u);
    expect(text).toMatch(
      /key=\{textRemountKey\(Platform\.OS, given, \{ fontScale, laidOut, width, height \}\)\}/u,
    );
  });
});

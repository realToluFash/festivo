import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const source = readFileSync(join('src', 'components', 'AskLayer.tsx'), 'utf8');

describe('an ask lowers the keys and gives them back only when it is kept (sc-108268)', () => {
  it('holds the keys as it mounts', () => {
    expect(source).toMatch(/useEffect\(\(\) => \{\s*const giveKeysBack = holdKeysForAsk/u);
  });

  it('gives them back as it closes once Keep editing or the escape was used, and not when its verb was pressed or something else closed it', () => {
    expect(source).toMatch(
      /return \(\) => \{\s*if \(confirmed\.current \|\| !kept\.current\) return;\s*const field = giveKeysBack\(\)/u,
    );
    expect(source).toMatch(/confirmed\.current = true;\s*onConfirm\?\.\(\)/u);
  });

  it('leaves Keep editing and the escape to close it, through one wrapper that marks it kept', () => {
    expect(source).toMatch(/kept\.current = true;\s*onKeep\(\);/u);
    expect(source).toMatch(/onPress=\{keepAsk\}/u);
    expect(source).toMatch(/onAccessibilityEscape=\{keepAsk\}/u);
  });

  it('asks Android again for the keys once the ask has gone, if the first raise left them down', () => {
    expect(source).toMatch(
      /Platform\.OS === 'android'[\s\S]*?if \(!Keyboard\.isVisible\(\)\) raiseKeysOn\(field\)/u,
    );
  });
});

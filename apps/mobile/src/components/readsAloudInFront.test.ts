import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const read = (file: string) => readFileSync(join('src', 'components', file), 'utf8');

describe('a frame not in front reads nothing aloud (sc-110091)', () => {
  it('tells what it holds whether it is in front', () => {
    expect(read('AppFrame.tsx')).toMatch(/<ReadsAloud\.Provider value=\{inFront\}>/u);
  });

  it('holds a message’s words by it, and reads them again as it comes back', () => {
    const readOut = read('ReadOut.tsx');

    expect(readOut).toMatch(/const aloud = useContext\(ReadsAloud\);/u);
    expect(readOut).toMatch(/howToReadOutOnFrame\(aloud, before, words, reading, waiting\)/u);
    expect(readOut).toMatch(/\}, \[aloud, words,/u);
  });
});

describe('the pick notice is said last, behind the focus move back (sc-110091)', () => {
  it('says the notice after what the pick brings on screen', () => {
    expect(read('AppFrame.tsx')).toMatch(/useReadOut\(words, \{ last: true \}\);/u);
    expect(read('ReadOut.tsx')).toMatch(
      /afterMs: handOverMs\(handOver\.afterMs, last, Platform\.OS\),\n\s+afterKeysDown,\n\s+last,/u,
    );
  });

  it('holds the notice from the pick until focus is back on the opener', () => {
    const frame = read('AppFrame.tsx');

    expect(frame).toMatch(
      /letNoticeGo: holdLastWords\(saidUntil \+ PICK_FOCUS_STALE_MS - Date\.now\(\)\),\n\s+\};\n\s+setCreated\(/u,
    );
    expect(frame).toMatch(
      /focusMoving\.current = moveThenLetNoticeGo\(\n\s+\(\) => moveScreenReaderFocus\(opener\.current\),/u,
    );
  });

  it('cancels a move under way once the switcher opens again or the frame leaves the front', () => {
    expect(read('AppFrame.tsx')).toMatch(
      /if \(choosing \|\| !inFront\) \{\n(?:.*\n){0,3}\s+focusMoving\.current\?\.\(\);\n\s+focusMoving\.current = null;/u,
    );
  });
});

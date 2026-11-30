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

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const eventScreen = readFileSync(join('src', 'components', 'EventScreen.tsx'), 'utf8');

describe('the event page takes no keyboard focus as its rows arrive (sc-214644)', () => {
  it('draws its scrolling page inside UnofferedFocus', () => {
    expect(eventScreen).toMatch(
      /<UnofferedFocus style=\{styles\.fill\}>\s*<Screen\s(?:(?!<\/Screen>).)*\{body\}\s*<\/Screen>\s*<\/UnofferedFocus>/su,
    );
  });
});

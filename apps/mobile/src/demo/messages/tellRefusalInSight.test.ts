import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const overlays = readFileSync(join('src', 'demo', 'messages', 'MessagesOverlays.tsx'), 'utf8');
const tell = overlays.slice(
  overlays.indexOf('export function TellGuests('),
  overlays.indexOf('const ARRIVE_MS'),
);

describe('a refused Tell sheet shows its refusal in sight (sc-156159)', () => {
  it('takes the iPhone sheet to its top on each refused press', () => {
    expect(tell).toContain('scroll.current?.scrollTo({ y: 0, animated: false });');
    expect(tell).toContain('ref={scroll}');
  });

  it('takes the iPad screen to its top on each refused press, and not as Not now clears it', () => {
    expect(tell).toContain(
      'if (refusedPress > 0 && refusedPress !== lastPress) setLastPress(refusedPress);',
    );
    expect(tell).toContain('toTop={lastPress}');
  });
});

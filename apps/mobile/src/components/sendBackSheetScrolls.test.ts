import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const floor = readFileSync(join('src', 'components', 'FloorScreen.tsx'), 'utf8');
const between = (source: string, start: string, end: string) =>
  source.slice(source.indexOf(start), source.indexOf(end, source.indexOf(start)));
const sendBack = between(floor, 'function SendBackSheet(', '\nconst styles');

describe('Send back’s sheet taller than the screen (sc-126439)', () => {
  it('scrolls its title, reasons and buttons under the grabber’s strip', () => {
    expect(sendBack).toMatch(/return \(\s+<SheetScrollView\s+holdsHeading\b/u);
    expect(sendBack).toContain('style={styles.sheetScroll}');
    expect(sendBack).toContain('contentContainerStyle={styles.sheet}');
    expect(sendBack.indexOf('<SheetActions>')).toBeLessThan(sendBack.indexOf('</SheetScrollView>'));
  });
});

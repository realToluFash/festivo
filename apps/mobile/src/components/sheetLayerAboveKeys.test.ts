import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const source = readFileSync(join('src', 'components', 'FormLayers.tsx'), 'utf8');
const layer = source.slice(
  source.indexOf('export function SheetLayer('),
  source.indexOf('export function SheetBody('),
);

describe('a sheet over a focused screen ends above the keys (sc-31228, qa6 #154888)', () => {
  it('measures what the keys cover of it, against the window it is in', () => {
    expect(layer).toContain('const origin = useWindowOrigin();');
    expect(layer).toContain('const { cover, measure } = useKeysCover(layer, origin);');
    expect(layer).toMatch(/<View\s+ref=\{layer\}\s+onLayout=\{measure\}/u);
  });

  it("pads a phone's sheet by that, and centres a tablet's card in the room left", () => {
    expect(layer).toMatch(/\[styles\.layerPhone, \{[^}]*paddingBottom: cover \}\]/u);
    expect(layer).toContain('[styles.centred, { paddingBottom: cover }]');
  });

  it('keeps the focused field in sight as the sheet shrinks and scrolls', () => {
    expect(layer).toContain(
      'const { resized } = useFocusedFieldInSight(scroll, offset, originNow);',
    );
    expect(layer).toMatch(/<ScrollView\s+ref=\{scroll\}[^>]*onLayout=\{resized\}/u);
    expect(layer).toContain('offset.current = event.nativeEvent.contentOffset.y;');
  });
});

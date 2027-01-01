import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const screen = readFileSync(join('src', 'demo', 'coverEditor', 'CoverEditorScreen.tsx'), 'utf8');

describe('an iPad turned on New event keeps what is typed and its place (sc-190510)', () => {
  it('draws both ways up through the one frame', () => {
    const host = screen.slice(
      screen.indexOf('function FormHost('),
      screen.indexOf('function DiscardAsk('),
    );

    expect(host).toMatch(/if \(device === 'phone'\)\s*return \(/u);
    expect(host.match(/<Landscape\b/gu)).toHaveLength(1);
    expect(host.match(/\breturn \(/gu)).toHaveLength(2);
    expect(host).toContain("uprightTop={device === 'upright' ? <></> : undefined}");
  });
});

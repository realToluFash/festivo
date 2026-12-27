import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const messages = readFileSync(join('src', 'components', 'messages', 'EventMessages.tsx'), 'utf8');

describe('the phone Messages list’s place as content lands above its rows (sc-196444)', () => {
  it('holds the credits banners, the switched notice and Tell guests? above the rows', () => {
    expect(messages).toMatch(
      /\{phone && \(\s*<HeldAbove style=\{styles\.heldAbove\}>[\s\S]{0,200}?\{creditsBanners\}[\s\S]{0,120}?\{notice\}[\s\S]{0,80}?\{untold\}[\s\S]{0,40}?<\/HeldAbove>/u,
    );
  });

  it('moves the phone list’s own scroll by what grew there', () => {
    expect(messages).toContain('const listHold = useBandHold(listScroll);');
    expect(messages).toMatch(
      /ref=\{listScroll\}\s+onScroll=\{listHold\.onScroll\}\s+scrollEventThrottle=\{16\}\s+onLayout=\{listHold\.onFrame\}\s+onContentSizeChange=\{listHold\.onContentSize\}\s*>\s*<HoldsAbove value=\{listHold\.onAbove\}>\{listColumn\}<\/HoldsAbove>/u,
    );
  });
});

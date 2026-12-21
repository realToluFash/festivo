import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const composer = readFileSync(join('src', 'components', 'messages', 'Composer.tsx'), 'utf8');
const messages = readFileSync(join('src', 'components', 'messages', 'EventMessages.tsx'), 'utf8');

describe('To pressed with the keys up on a phone (sc-32077, on qa3’s #110088 and #112452)', () => {
  it('keeps its open state on the page, as the keys going down remount To', () => {
    expect(composer).not.toContain('useState(opens)');
    expect(messages).toContain('picking={picks}');
    expect(messages).toContain('onPicking={onPicks}');
  });

  it('draws its sheet from the page, so the keys remounting To never remount a sheet as it opens', () => {
    const head = composer.slice(
      composer.indexOf('export function ToHead('),
      composer.indexOf('export type FieldWords'),
    );
    expect(head).not.toContain('<ToAudience');
    expect(messages).toContain('<ToAudience');
    expect(messages).toContain('open={picks}');
  });

  it('puts the keys down before the sheet opens', () => {
    expect(composer).toContain('if (phone) putKeysAway();');
  });
});

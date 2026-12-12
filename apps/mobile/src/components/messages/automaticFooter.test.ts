import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import en from '../../i18n/locales/en.json';

const card = readFileSync(join('src', 'components', 'messages', 'AutomaticCard.tsx'), 'utf8');

describe('the automatic messages footer (sc-112821)', () => {
  it('reads the line that says each guest is reached as their invitation went', () => {
    expect(card).toContain("const KEY = 'eventMessages.automatic';");
    expect(card).toContain('t(`${KEY}.footerByInvitation`)');
    expect(en.eventMessages.automatic.footerByInvitation).toBe(
      'Each guest gets these by email, text or both, as their invitation went, and by email if it went another way. Every message sent appears in All messages, with who it reached.',
    );
  });

  it('no longer reads the email-only line', () => {
    expect(card).not.toContain('footerByEmail');
    expect(en.eventMessages.automatic).not.toHaveProperty('footerByEmail');
  });
});

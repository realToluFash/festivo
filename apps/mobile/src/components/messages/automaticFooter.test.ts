import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import en from '../../i18n/locales/en.json';

const card = readFileSync(join('src', 'components', 'messages', 'AutomaticCard.tsx'), 'utf8');

describe('the automatic messages footer (sc-112821, sc-181859)', () => {
  it('reads the line that says each message follows the invitation, its paid channels opted in', () => {
    expect(card).toContain("const KEY = 'eventMessages.automatic';");
    expect(card).toContain('t(`${KEY}.footerByInvitation`)');
    expect(en.eventMessages.automatic.footerByInvitation).toBe(
      'Automatic messages follow how each guest was invited. SMS and WhatsApp are used only when enabled for that message. Email can be used as a fallback. See who each message reached in All messages.',
    );
  });

  it('no longer reads the email-only line', () => {
    expect(card).not.toContain('footerByEmail');
    expect(en.eventMessages.automatic).not.toHaveProperty('footerByEmail');
  });
});

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { ApiError } from '@soirely/api-client';
import { describe, expect, it } from 'vitest';

import { ssoRequiredRefusal } from './kit/redeem.ts';

const buttons = readFileSync(join('src', 'components', 'ProviderSignIn.tsx'), 'utf8');
const signIn = readFileSync(join('app', '(sign-in)', 'sign-in.tsx'), 'utf8');

describe('Google or Apple refused under required single sign-on (sc-610)', () => {
  it('reads the provider to go through from the refusal', () => {
    const refused = new ApiError({
      type: 'https://soirely.com/errors/sso_sign_in_required',
      title: 'No',
      status: 403,
      organisation: 'Ìrè Events',
      provider: 'Okta',
      email: 'julien@ire.events',
    });

    expect(ssoRequiredRefusal(refused)).toEqual({
      kind: 'ssoRequired',
      organisation: 'Ìrè Events',
      provider: 'Okta',
      email: 'julien@ire.events',
    });
  });

  // No renderer here (vitest.config.ts), so the wiring is read from the source.
  it('is said as the refusal, never as the provider failing', () => {
    expect(buttons).toMatch(
      /if \(required != null\) onSsoRequired\(required\);\s+else onFailed\(/u,
    );
    expect(signIn).toContain(
      "onSsoRequired={(rule) => setStatus({ kind: 'ruled', refusal: rule })}",
    );
  });
});

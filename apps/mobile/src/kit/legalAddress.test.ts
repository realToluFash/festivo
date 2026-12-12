import { expect, it } from 'vitest';

import { legalAddress } from './legalAddress.ts';

it('opens the web’s page in the app’s language', () => {
  expect(legalAddress('https://app.soirely.com', 'terms', 'pt')).toBe(
    'https://app.soirely.com/terms?lang=pt',
  );
  expect(legalAddress('https://qa.soirely.com', 'privacy', 'fr')).toBe(
    'https://qa.soirely.com/privacy?lang=fr',
  );
});

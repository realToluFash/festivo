import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

import { REGISTRATION_SOURCES } from './index.ts';

it('accepts the same registration sources as the API', () => {
  const source = readFileSync(
    new URL('../../../services/api/src/Enum/RegistrationSource.php', import.meta.url),
    'utf8',
  );
  const values = Array.from(
    source.matchAll(/^\s*case\s+\w+\s*=\s*['"]([^'"\r\n]+)['"];$/gm),
    ([, value]) => value,
  );

  expect([...REGISTRATION_SOURCES].sort()).toEqual(values.sort());
});

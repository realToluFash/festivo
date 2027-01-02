import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { expect, it } from 'vitest';

it('keeps the line whenever the words do not fit beside Back, showing or not (sc-215926)', () => {
  const screen = readFileSync(join('src', 'demo', 'guests', 'GuestsScreen.tsx'), 'utf8');

  expect(screen).toMatch(
    /\{pageReload != null && !reloadBeside && \(\s*<View testID="guest\.refreshingLine">\{pageReload\}<\/View>/u,
  );
  expect(screen).toMatch(
    /const pageReload = whose == null && guest != null && guestPhase === 'ok' \? guestReload : null;/u,
  );
  expect(screen).toMatch(/const guestReload =\s*reload == null \? null : \(\s*<KeptRefreshing/u);
  expect(screen).toMatch(/showing=\{reload\.showing\}/u);
});

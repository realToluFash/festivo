import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const screen = readFileSync(join('src', 'components', 'EventsScreen.tsx'), 'utf8');
const home = readFileSync(join('src', 'components', 'EventsHome.tsx'), 'utf8');

describe("The Events card's step, by the event's own permissions (sc-108830)", () => {
  it('asks about the card it draws, by its id', () => {
    expect(home).toMatch(/takes: \(id: string, action: StepAction\) => boolean;/u);
    expect(home).toMatch(/takes=\{\(action\) => takes\(card\.id, action\)\}/u);
  });

  it('finds that listed event and passes it, never the organisation, to takesCardStep', () => {
    expect(screen).toMatch(
      /takes=\{\(id, action\) => \{\s*const listed = \[\.\.\.load\.unfinished, \.\.\.load\.past\]\.find\(\(event\) => event\.id === id\);\s*return listed != null && takesCardStep\(listed, action\);/u,
    );
    expect(screen).not.toMatch(/takesCardStep\(organisation\b/u);
  });
});

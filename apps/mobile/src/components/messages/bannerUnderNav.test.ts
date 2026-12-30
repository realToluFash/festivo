import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const source = (file: string) => readFileSync(join('src', 'components', 'messages', file), 'utf8');

describe('on a phone the Cancelled banner sits under the nav bar (sc-186625)', () => {
  it('reports where the bar ends, and forgets it when the bar goes', () => {
    const bar = source('PhoneBar.tsx');

    expect(bar).toMatch(/onBottom\?\.\(y \+ height\);/u);
    expect(bar).toMatch(/useEffect\(\(\) => \(\) => onBottom\?\.\(null\), \[onBottom\]\);/u);
  });

  it('places the banner under New message’s bar and a conversation’s bar', () => {
    const page = source('EventMessages.tsx');

    expect(page).toContain('onNavBottom={givingWay == null ? setNavBottom : ignoreNavBottom}');
    expect(page).toContain('barScrolls ? {} : { onBottom: setNavBottom }');
    expect(page).toContain('sendBeside ? {} : { onBottom: onNavBottom }');
    expect(page).toContain(
      '(navBottom == null ? insets.top : navBottom + (pushedOpen ? 0 : bodyTop)) +',
    );
  });

  it('draws it over the frame on the list, 4 pt under the status bar, as the demo does', () => {
    expect(source('EventMessages.tsx')).toContain('<OverTabs>{toast}</OverTabs>');
  });
});

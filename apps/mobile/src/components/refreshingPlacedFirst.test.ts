import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const besideBack = readFileSync(join('src', 'components', 'BesideBack.tsx'), 'utf8');
const screen = readFileSync(join('src', 'components', 'EventScreen.tsx'), 'utf8');
const seating = readFileSync(join('src', 'components', 'seating', 'EventSeating.tsx'), 'utf8');
const givingWay = besideBack.slice(besideBack.indexOf('function GivingWay('));

describe('Refreshing… on Guests opened with its list kept (sc-57731)', () => {
  it('is placed only once Back’s row has measured it', () => {
    expect(givingWay).toMatch(/const measured = statusMeasured\(row\);/u);
    expect(givingWay).toMatch(/if \(measured\) onPlaced\(fits\);/u);
    expect(givingWay).toMatch(/useEffect\(\(\) => \(\) => onPlaced\(null\), \[onPlaced\]\);/u);
  });

  it('is drawn under the heading only once it is known not to fit beside Back, so Paste does not move under a press', () => {
    expect(screen).toMatch(/useState<boolean \| null>\(null\)/u);
    expect(screen).toMatch(
      /besideBackRow === 'givingWay' && refreshingBesideBack !== false\s+\? null\s+: refreshing/u,
    );
  });
});

describe('Refreshing… under the heading on Overview and Seating', () => {
  it('uses the phone’s Seating reload to show and clear the frame status', () => {
    expect(seating).toMatch(
      /useHandOffline\(onOffline, \{ stale, refreshing: refreshing && !onlyChecking \}\);/u,
    );
    expect(screen).toMatch(/<EventSeating\b[^>]+onOffline=\{setSeatingOffline\}/u);
    expect(screen).toMatch(
      /const refreshingNow =[^;]+\(phone && seating && seatingOffline\.refreshing\);/u,
    );
  });

  it('uses a wrapping line only during a refresh once the status cannot fit beside Back', () => {
    expect(screen).toMatch(
      /const ownLine =\s+besideBackRow === 'givingWay' && refreshingBesideBack === false && refreshingNow \? \(\s+<Refreshing [^>]+ wraps \/>/u,
    );
    expect(screen).toMatch(/<EventSeating\b[^>]+refreshStatus=\{ownLine\}/u);
    expect(seating).toMatch(/\{event\.name\}\s+<\/Text>\s+<\/View>\s+\{refreshStatus\}/u);
    expect(screen).toMatch(/\{ownLine\}\s+\{area !== 'overview' && switched\}/u);
  });
});

describe('Refreshing… on a guest’s page on a phone (sc-215926)', () => {
  it('keeps its room there alone, showing only once the details are loaded', () => {
    expect(screen).toMatch(/const guestPage = phone && guests && guestsTop\.guest != null;/u);
    expect(screen).toMatch(
      /const keptRefreshing = guestPage \? \(\s+<KeptRefreshing\s+testID="events\.page\.refreshing"\s+showing=\{refreshingNow && guestsTop\.guest === 'loaded'\}\s+\/>\s+\) : null;/u,
    );
  });

  it('takes the line above the details only once it is known not to fit beside Back', () => {
    expect(screen).toMatch(
      /refreshLine=\{refreshingBesideBack === false \? keptRefreshing : null\}/u,
    );
  });
});

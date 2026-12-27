import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { HELD_PAGES, HELD_REFRESH_BOARDS, heldLanguageOf, heldRefreshOf } from './heldRefresh.ts';

const PAGE_FILES: Record<(typeof HELD_PAGES)[number]['page'], string> = {
  account: 'Account.tsx',
  security: 'Security.tsx',
  notifications: 'Notifications.tsx',
  signInRules: 'SignInRules.tsx',
  dataAndControl: 'DataHub.tsx',
};

describe('a Settings page’s held reload (sc-200744)', () => {
  it('is at rest or out, and any other link holds none', () => {
    expect(heldRefreshOf('idle')).toBe('idle');
    expect(heldRefreshOf('out')).toBe('out');
    expect(heldRefreshOf(undefined)).toBeNull();
    expect(heldRefreshOf('on')).toBeNull();
  });

  it('reads in a language the app has, else the app’s own', () => {
    expect(['en', 'es', 'fr', 'pt'].map(heldLanguageOf)).toEqual(['en', 'es', 'fr', 'pt']);
    expect(heldLanguageOf('de')).toBeNull();
    expect(heldLanguageOf(undefined)).toBeNull();
  });

  it('lists each of the five pages at rest, out, and out in French', () => {
    expect(HELD_REFRESH_BOARDS.map(({ href }) => href)).toEqual(
      ['account', 'security', 'notifications', 'sign-in-rules', 'data-and-control'].flatMap(
        (slug) =>
          ['refresh=idle', 'refresh=out', 'refresh=out&lang=fr'].map(
            (query) => `/demo/settings/${slug}?${query}`,
          ),
      ),
    );
  });

  it.each(HELD_PAGES)(
    '$name keeps room for Refreshing… beside its translated title',
    ({ page }) => {
      const source = readFileSync(join('src', 'demo', 'settings', PAGE_FILES[page]), 'utf8');

      expect(source).toMatch(
        /<SummaryPage title=\{(?:t\('[^']+'\)|title)\}[^>]* showsRefreshing(?:=\{loaded\})?>/u,
      );
    },
  );

  it('keeps no room on Notifications until its settings have loaded', () => {
    const source = readFileSync(join('src', 'demo', 'settings', PAGE_FILES.notifications), 'utf8');

    expect(source).toContain('showsRefreshing={loaded}');
    expect(source).toContain("useState(start.grid.status === 'loaded')");
    expect(source).toContain('onLoaded={setLoaded}');
  });

  it.each(['SignInRules.tsx', 'DataHub.tsx'])(
    'keeps no room in %s while it loads or could not load',
    (file) => {
      const source = readFileSync(join('src', 'demo', 'settings', file), 'utf8');

      expect(source).toMatch(
        /<SummaryPage title=\{(?:t\('[^']+'\)|title)\}>\s*\{load === 'failed'/u,
      );
    },
  );

  it('takes the held reload over the connection’s own', () => {
    const source = readFileSync(join('src', 'demo', 'settings', 'SummaryPage.tsx'), 'utf8');

    expect(source).toContain('showsRefreshing ? (heldRefresh ?? reach?.reloading) : undefined');
  });
});

describe('a Settings page on a phone on its side', () => {
  it.each(['SummaryPage.tsx', 'SettingsHome.tsx'])('%s sits past the notch, 20 in', (file) => {
    const source = readFileSync(join('src', 'demo', 'settings', file), 'utf8');

    expect(source).toContain('...sidePadding(tokens.spaceXxl, insets)');
  });
});

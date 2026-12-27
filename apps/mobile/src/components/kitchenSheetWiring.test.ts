import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const read = (...path: string[]) => readFileSync(join('src', 'components', ...path), 'utf8');
const screen = read('EventScreen.tsx');
const hook = read('useKitchenSheet.ts');
const page = read('KitchenSheet.tsx');

describe('Give the kitchen final numbers in the app (sc-209019)', () => {
  it('opens Kitchen sheet from Needs you and from Menu, and goes back where it came from', () => {
    expect(screen).toMatch(/kitchenWay\.open\('overview'\);\s+chooseArea\('menu'\);/u);
    expect(screen).toContain("onKitchenSheet={() => kitchenWay.open('menu')}");
    expect(screen).toMatch(
      /kitchenWay\.close\(\);\s+if \(kitchenFrom === 'overview'\) chooseArea\('overview'\);/u,
    );
  });

  it('keeps the press on the device before the request leaves', () => {
    const give = hook.slice(hook.indexOf('const give = async'));

    expect(give.indexOf('await keepPress(')).toBeGreaterThan(-1);
    expect(give.indexOf('await keepPress(')).toBeLessThan(give.indexOf('api.giveFinalNumbers('));
  });

  it('opens sharing only for a press that answered with its PDF, once the question has gone', () => {
    expect(hook).toMatch(/await sheetsGone\(\);[\s\S]+?hand\(file\);/u);
    const check = hook.slice(hook.indexOf('const checking ='), hook.indexOf('const hand ='));

    expect(check).toContain('api.kitchenCopyAttempt(');
    expect(check).not.toMatch(/writeToShare|hand\(/u);
  });

  it('draws Give for a member who manages the menu alone', () => {
    expect(page).toMatch(/\{sheet\.manages && \(\s+<View style=\{styles\.give\}>/u);
  });
});

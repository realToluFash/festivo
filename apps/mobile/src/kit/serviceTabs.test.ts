import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { OPENS_ON, floorTitle, opensOn, serviceTabs, serviceTitle } from './serviceTabs.ts';

describe('the service tabs (sc-4009)', () => {
  it('draws Floor, then Service, with service.manage, opening on Floor', () => {
    expect(serviceTabs(true)).toEqual(['floor', 'service']);
    expect(OPENS_ON).toBe('floor');
  });

  it('draws no bar without service.manage', () => {
    expect(serviceTabs(false)).toEqual([]);
  });

  it('opens on Service only when the link names it (sc-114856)', () => {
    expect(opensOn('service')).toBe('service');
    expect(opensOn(undefined)).toBe('floor');
    expect(opensOn('elsewhere')).toBe('floor');
  });
});

describe('the title the service shows, which ‹ reads over it (sc-110934)', () => {
  it.each([
    [{ read: false, wide: false, table: null }, null],
    [{ read: false, wide: false, table: 'Table 4' }, null],
    [{ read: true, wide: false, table: null }, 'Floor'],
    [{ read: true, wide: false, table: 'Table 4' }, 'Table 4'],
    [{ read: true, wide: true, table: 'Table 4' }, 'Floor'],
  ])('Floor with %o reads %s', (at, title) => {
    expect(floorTitle(at, 'Floor')).toBe(title);
  });

  it.each([
    [['floor', 'service'], 'service', 'Table 4', 'Service'],
    [['floor', 'service'], 'floor', 'Table 4', 'Table 4'],
    [['floor', 'service'], 'floor', 'Floor', 'Floor'],
    [[], 'service', 'Floor', 'Floor'],
    [['floor', 'service'], 'floor', null, null],
  ] as const)('tabs %o on %s over %s reads %s', (tabs, tab, floor, title) => {
    expect(serviceTitle({ tabs, tab, floor }, 'Service')).toBe(title);
  });

  it('is the title Floor and the service tabs say', () => {
    const source = (name: string) => readFileSync(`src/components/${name}.tsx`, 'utf8');

    expect(source('FloorScreen')).toMatch(/onTitle\?\.\(topTitle\)/);
    expect(source('FloorScreen')).toMatch(/const topTitle = floorTitle\(/);
    expect(source('ServiceTabs')).toMatch(/useShownTitle\(serviceTitle\(/);
  });
});

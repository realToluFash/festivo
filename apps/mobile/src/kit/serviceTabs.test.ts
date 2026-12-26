import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import {
  OPENS_ON,
  firstTab,
  floorTitle,
  nightOf,
  opensOn,
  SERVICE_TABS,
  serviceTabsFor,
  serviceTitle,
} from './serviceTabs.ts';

describe('the service tabs (sc-4009, sc-1361)', () => {
  it('draws Next, Floor and Service on a tablet, with service.manage or without it (sc-4026), and Team for service.manage alone (sc-36034)', () => {
    expect(serviceTabsFor({ phone: false, manage: true })).toEqual([
      'next',
      'floor',
      'service',
      'team',
    ]);
    expect(serviceTabsFor({ phone: false, manage: false })).toEqual(['next', 'floor', 'service']);
    expect(OPENS_ON).toBe('floor');
  });

  it('draws Service on a phone only for service.manage (sc-34107, Decided 9 Dec)', () => {
    expect(serviceTabsFor({ phone: true, manage: true })).toEqual([
      'next',
      'floor',
      'service',
      'team',
    ]);
    expect(serviceTabsFor({ phone: true, manage: false })).toEqual(['next', 'floor']);
  });

  it("opens a waiter's phone on Next or Floor, never on a Service it does not draw", () => {
    const tabs = serviceTabsFor({ phone: true, manage: false });

    expect(firstTab({ named: 'service', onSection: true, manage: false, last: null, tabs })).toBe(
      'next',
    );
    expect(firstTab({ named: null, onSection: true, manage: false, last: 'service', tabs })).toBe(
      'next',
    );
    expect(firstTab({ named: 'service', onSection: false, manage: false, last: null, tabs })).toBe(
      'floor',
    );
  });

  it('builds the bar from the device and service.manage', () => {
    const source = readFileSync('src/components/ServiceTabs.tsx', 'utf8');

    expect(source).toMatch(
      /serviceTabsFor\(\{ phone: kind === 'phone', manage: read\?\.manage \?\? true \}\)/,
    );
    expect(source).toMatch(/tabs\.includes\('service'\) && \(/);
  });

  it('opens on Service only when the link names it (sc-114856)', () => {
    expect(opensOn('service')).toBe('service');
    expect(opensOn(undefined)).toBeNull();
    expect(opensOn('elsewhere')).toBeNull();
  });

  it('opens a section waiter on Next the first time that night, then on the tab last chosen; anyone else on Floor', () => {
    const tabs = SERVICE_TABS;

    expect(firstTab({ named: null, onSection: true, manage: false, last: null, tabs })).toBe(
      'next',
    );
    expect(firstTab({ named: null, onSection: true, manage: false, last: 'floor', tabs })).toBe(
      'floor',
    );
    expect(firstTab({ named: null, onSection: false, manage: false, last: 'next', tabs })).toBe(
      'floor',
    );
    expect(firstTab({ named: 'service', onSection: true, manage: false, last: 'next', tabs })).toBe(
      'service',
    );
    expect(firstTab({ named: null, onSection: true, manage: false, last: 'service', tabs })).toBe(
      'service',
    );
  });

  it('opens on Service for service.manage, then on the tab last chosen that night (sc-34107)', () => {
    const tabs = SERVICE_TABS;

    expect(firstTab({ named: null, onSection: true, manage: true, last: null, tabs })).toBe(
      'service',
    );
    expect(firstTab({ named: null, onSection: false, manage: true, last: null, tabs })).toBe(
      'service',
    );
    expect(firstTab({ named: null, onSection: true, manage: true, last: 'floor', tabs })).toBe(
      'floor',
    );
    expect(firstTab({ named: null, onSection: true, manage: true, last: 'next', tabs })).toBe(
      'next',
    );
  });

  it('counts the hours after midnight in the night before', () => {
    expect(nightOf(new Date(2027, 2, 7, 1, 30))).toBe('2027-03-06');
    expect(nightOf(new Date(2027, 2, 6, 19, 0))).toBe('2027-03-06');
  });
});

describe('the title the service shows, which ‹ reads over it (sc-110934)', () => {
  const words = { service: 'Service', next: 'Next' };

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
    [['next', 'floor', 'service'], 'service', 'Table 4', 'Service'],
    [['next', 'floor', 'service'], 'floor', 'Table 4', 'Table 4'],
    [['next', 'floor'], 'floor', 'Floor', 'Floor'],
    [['next', 'floor'], 'next', 'Floor', 'Next'],
    [['next', 'floor'], 'next', null, null],
    [['next', 'floor', 'service'], 'floor', null, null],
  ] as const)('tabs %o on %s over %s reads %s', (tabs, tab, floor, title) => {
    expect(serviceTitle({ tabs, tab, floor }, words)).toBe(title);
  });

  it('is the title Floor and the service tabs say', () => {
    const source = (name: string) => readFileSync(`src/components/${name}.tsx`, 'utf8');

    expect(source('FloorScreen')).toMatch(/onTitle\?\.\(topTitle\)/);
    expect(source('FloorScreen')).toMatch(/const topTitle = floorTitle\(/);
    expect(source('ServiceTabs')).toMatch(/useShownTitle\(\s*serviceTitle\(/);
  });

  it('gives Service its controls and cues only with service.manage (sc-4026)', () => {
    const source = (name: string) => readFileSync(`src/components/${name}.tsx`, 'utf8');

    expect(source('ServiceTabs')).toMatch(/<ServiceTab\s[^>]*manage=\{read\.manage\}/);
    expect(source('ServiceTab')).toMatch(/roomControls\(room, manage, happening\)/);
    expect(source('ServiceTab')).toMatch(/shownCues\(room, \{ manage, online, now \}\)/);
  });
});

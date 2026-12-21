import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { STAFF_TOP_BOARDS, staffTopStart } from './staffTop.ts';

const route = readFileSync(join(import.meta.dirname, 'Route.tsx'), 'utf8');
const components = join(import.meta.dirname, '..', '..', 'components');
const screen = readFileSync(join(components, 'EventScreen.tsx'), 'utf8');

describe('the phone Staff top (sc-198028)', () => {
  it('heads Staff with Assistant closed and ‹ Overview, asked in Staff', () => {
    expect(staffTopStart('staff', 'populated', undefined)).toMatchObject({
      open: false,
      titleIn: 'en',
      tabBack: 'overview',
      area: 'staff',
    });
  });

  it.each(['es', 'fr', 'pt'] as const)('puts the controls in %s with ?lang=', (lang) => {
    expect(staffTopStart('staff', 'populated', lang)).toMatchObject({
      open: false,
      titleIn: lang,
      tabBack: 'overview',
      area: 'staff',
    });
  });

  it.each(['guests', 'seating', 'overview', null] as const)('lends no assistant to %s', (area) => {
    expect(staffTopStart(area, null, undefined)).toBeNull();
  });

  it('lends none to Staff without staff.read, which opens the event page instead', () => {
    expect(staffTopStart('staff', 'noRead', undefined)).toBeNull();
  });

  it('is what the event route wraps the page in, from its area and roster', () => {
    expect(route).toMatch(/const staffTop = staffTopStart\(area, staff, params\.lang\);/u);
    expect(route).toMatch(
      /if \(staffTop != null\) return <AssistantProvider start=\{staffTop\}>\{page\}<\/AssistantProvider>;/u,
    );
  });

  it('draws the scrolling phone Staff title at the same frame size in the app and demo', () => {
    const title = readFileSync(join(components, 'PhoneAreaTitle.tsx'), 'utf8');
    const frame = readFileSync(join(import.meta.dirname, 'EventFrame.tsx'), 'utf8');

    expect(screen).toMatch(
      /<Screen\b[^>]*styles\.phoneStaff[^>]*>[\s\S]*?\{phoneStaffTitle \? \(\s*<PhoneAreaTitle label=\{t\('eventNav\.staff'\)\} ref=\{title\}/u,
    );
    expect(frame).toMatch(/area === 'staff'\) return <PhoneAreaTitle label=\{frameWord\(area\)\}/u);
    expect(title).toMatch(/size=\{frameTitleSize\(false, Math\.min\(width, height\)\)\}/u);
  });

  it('uses the phone guest opened from Search when choosing the area Back action and label', () => {
    expect(screen).toContain('areaBack(area, phone ? opensGuest : undefined, top.inEvent)');
    expect(screen).toContain("backPlace === 'overview' ? () => chooseArea('overview') : leave");
    expect(screen).toContain("const fromSearch = backPlace === 'search'");
    expect(screen).toContain("fromSearch ? t('todayScreen.search') : t('eventNav.overview')");
  });

  it('links the populated roster at both control layouts, then in Portuguese, empty and failed', () => {
    expect(STAFF_TOP_BOARDS.map(({ href }) => href)).toEqual([
      '/demo/events/evt-wed-4?area=staff&staff=smsOn&shift=several_shifts',
      '/demo/events/evt-wed-4?area=staff&staff=smsOn&shift=several_shifts&lang=fr',
      '/demo/events/evt-wed-4?area=staff&staff=smsOn&shift=short_span&lang=pt',
      '/demo/events/evt-wed-4?area=staff&staff=empty&shift=empty',
      '/demo/events/evt-wed-4?area=staff&staff=failed',
    ]);
  });
});

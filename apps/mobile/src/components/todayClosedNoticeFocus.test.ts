import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

const read = (file: string) => readFileSync(new URL(file, import.meta.url), 'utf8');
const home = read('./Home.tsx');
const landing = read('./TodayLanding.tsx');
const screen = read('./TodayScreen.tsx');
const parts = read('./TodayParts.tsx');
const signInNotices = read('./SignInRulesNotices.tsx');
const block = (source: string, name: string) =>
  new RegExp(`\\n(?:export )?function ${name}\\([\\s\\S]*?\\n\\}\\n`, 'u').exec(source)?.[0] ?? '';

describe('closing Today’s last notice leaves screen reader focus on a heading (sc-169200)', () => {
  it('hands Today its first heading as the place focus goes', () => {
    expect(block(home, 'TodayBody')).toContain('firstHeading={giveHeading}');
    expect(block(landing, 'TodayLanding')).toContain('firstHeading={firstHeading}');
    expect(block(screen, 'TodayScreen').match(/firstHeading=\{firstHeading\}/gu)).toHaveLength(2);
    expect(block(screen, 'Scrolled')).toMatch(/<Body[^>]*firstHeading=\{firstHeading\}/u);
  });

  it('attaches it to First run and Needs you, upright and in landscape', () => {
    for (const layout of ['Body', 'Landscape']) {
      const body = block(screen, layout);

      expect(body).toMatch(/<FirstRun [^>]*headingRef=\{firstHeading\}/u);
      expect(body).toMatch(/<NeedsYou [^>]*headingRef=\{firstHeading\}/u);
    }
  });

  it('attaches it to This week only when Needs you is not shown', () => {
    const body = block(screen, 'Body');

    expect(body).toContain('const weekHeading = moment.needs == null ? firstHeading : undefined;');
    expect(body.match(/<ThisWeek [^>]*headingRef=\{weekHeading\}/gu)).toHaveLength(2);
    expect(block(screen, 'Landscape')).toMatch(
      /<ThisWeek[\s\S]*?headingRef=\{moment\.needs == null \? firstHeading : undefined\}/u,
    );
  });

  it('passes it down to the heading each section draws', () => {
    expect(block(parts, 'FirstRun')).toMatch(/<SectionHead[\s\S]*?headingRef=\{headingRef\}/u);
    expect(block(parts, 'ThisWeek')).toMatch(/<SectionHead[\s\S]*?headingRef=\{headingRef\}/u);
    const needs = block(parts, 'NeedsYou');

    expect(needs).toMatch(/<SectionHead [^>]*headingRef=\{headingRef\}/u);
    expect(needs).toMatch(/<View\s+ref=\{headingRef\}\s+accessible\s+accessibilityRole="header"/u);
    expect(block(parts, 'SectionHead').match(/ref=\{headingRef\}/gu)).toHaveLength(2);
  });
});

describe('Today hands focus to the next item before a sign-in notice closes (sc-172985)', () => {
  it('bounds the notice scroll by Today’s measured compact band and phone tab bar', () => {
    expect(block(home, 'TodayBody')).toMatch(/<TodayLanding[^>]*noticeScroll=\{noticeScroll\}/u);
    expect(block(landing, 'TodayLanding')).toMatch(
      /<TodayScreen[^>]*noticeScroll=\{noticeScroll\}/u,
    );
    expect(block(screen, 'TodayScreen')).toMatch(/<Scrolled[^>]*noticeScroll=\{noticeScroll\}/u);
    const scrolled = block(screen, 'Scrolled');
    expect(scrolled).toContain('bandFoot: insets.top + bandHeight');
    expect(scrolled).toMatch(
      /useImperativeHandle\(\s*noticeScroll,\s*\(\) => \(\{[^}]*topInset: phone \? fold\.bandFoot : 0,\s*bottomInset: phone \? phoneTabBarClearance\(insets\.bottom\) : 0,/u,
    );
  });

  it('routes sign-in notice closes through the handoff only on Android phones', () => {
    const today = block(home, 'TodayBody');
    expect(signInNotices).toContain("onPress={() => closeNotice('twoFactor',");
    expect(signInNotices).toContain("onPress={() => closeNotice('changed',");
    expect(today).toMatch(/<SignInRulesNotices[^>]*closeNotice=\{closeSignInNotice\}/u);
    expect(today).toMatch(
      /if \(\s*Platform\.OS !== 'android' \|\|\s*kind !== 'phone' \|\|[^{}]*\) \{\s*closed\(false\);\s*return;\s*\}\s*stopClosing\.current = focusBeforeNoticeCloses\(scroll, target, closed\);/u,
    );
  });

  it('uses the after-close focus only when the handoff did not focus the destination', () => {
    const today = block(home, 'TodayBody');
    expect(today).toMatch(/if \(!focused\) onClosed\(at\);/u);
    expect(today.match(/onClosed\(at\)/gu)).toHaveLength(1);
  });
});

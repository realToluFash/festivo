import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const read = (...path: string[]) => readFileSync(join('src', 'components', ...path), 'utf8');
const screen = read('EventScreen.tsx');
const needs = read('EventNeeds.tsx');
const seating = read('seating', 'EventSeating.tsx');
const tablet = read('seating', 'SeatingTablet.tsx');
const card = read('seating', 'ShareTables.tsx');

describe('Share tables with guests in Seating (sc-209020)', () => {
  it('opens the same event’s Seating from Needs you, as a button', () => {
    expect(screen).toMatch(
      /onOpenSeating=\{\(\) => \{\s+sharing\.setArriving\(true\);\s+chooseArea\('seating'\);/u,
    );
    expect(needs).toMatch(
      /need\.opens === 'seating'\s+\? \{ onPress: onOpenSeating, testID: 'event\.needsYou\.shareTables' \}/u,
    );
    expect(needs).toMatch(/open != null \? \(\s+<OpenRow/u);
    expect(needs).toMatch(/accessibilityRole="button"\s+accessibilityLabel=\{label\}/u);
  });

  it('sits under the summary on a phone, across a tablet on its side unless its strip is pinned, and over the room upright', () => {
    expect(seating).toMatch(/\{summary\}\s+\{shareCard\('phone'\)\}\s+<SeatingRoomCard/u);
    expect(tablet).toMatch(
      /\{!strip && <View style=\{seatingKeyboard\.cover > 0 && styles\.hidden\}>\{share\('side'\)\}<\/View>\}/u,
    );
    expect(tablet.match(/share\('upright'/gu)).toHaveLength(2);
  });

  it('is settled by any read or write that answers, and by no failed one', () => {
    expect(seating.match(/stepShare\(sharingRead\(seating\)\);/gu)).toHaveLength(2);
    expect(seating).toContain("stepShare({ type: 'readFailed' });");
  });

  it('is checked by Check status, a pull and Try again, never by a read the screen starts itself (sc-209795)', () => {
    expect(seating.match(/stepShare\(\{ type: 'check' \}\);/gu)).toHaveLength(3);
    expect(seating).toMatch(/onCheck=\{\(\) => \{\s+stepShare\(\{ type: 'check' \}\);/u);
    expect(seating).toMatch(/stepShare\(\{ type: 'check' \}\);\s+unreached\.retry\(\);/u);
    expect(seating).toMatch(
      /stepShare\(\{ type: 'check' \}\);\s+\(stale\?\.retry \?\? freshen\)\(\);/u,
    );
  });

  it('ends the check of a read a write or a later read has made old, so Checking status… never stays (sc-209795)', () => {
    expect(seating).toContain("if (read.end(isCurrent())) stepShare({ type: 'readFailed' });");
  });

  it('keeps Check status on offline, with Share and Stop off', () => {
    const check = card.slice(
      card.indexOf('const checkStatus ='),
      card.indexOf('return (\n    <View'),
    );

    expect(check).not.toContain('offline');
    expect(card).toContain("kind={offline || !known ? 'off' : on ? 'secondary' : 'primary'}");
  });

  it('leaves the offline sentence to the bar on a phone’s card', () => {
    expect(card).toContain(
      "{offline && !readOnly && !phone && <Line words={t('seating.changesNeedConnection')} />}",
    );
    expect(card.match(/seating\.changesNeedConnection/gu)).toHaveLength(1);
  });

  it('hides Refreshing… for Check status alone: any other reload, a pull and Try again show it (sc-213753)', () => {
    expect(seating).toMatch(/reload\(\);\s+setOnlyChecking\(!refreshing\);/u);
    expect(seating.match(/setOnlyChecking\(!refreshing\)/gu)).toHaveLength(1);
    expect(seating).toMatch(
      /const reload = useCallback\(\(\) => \{\s+setOnlyChecking\(false\);\s+setAttempt/u,
    );
    expect(seating).toMatch(
      /usePullToRefresh\(refreshing, \(\) => \{\s+setOnlyChecking\(false\);/u,
    );
    expect(seating).toMatch(/retry: \(\) => \{\s+setOnlyChecking\(false\);/u);
    expect(seating).toContain(
      'useHandOffline(onOffline, { stale, refreshing: refreshing && !onlyChecking });',
    );
  });

  it('finishes a check a colleague’s change overtook with a second read, leaving Refreshing… as it was (sc-213753)', () => {
    const overtaken = seating.slice(seating.indexOf('if (heardPlans.current !== heardBefore)'));
    const branch = overtaken.slice(0, overtaken.indexOf('return;'));

    expect(branch).toContain('setAttempt((n) => n + 1);');
    expect(branch).not.toMatch(/reload\(\)|setOnlyChecking/u);
  });

  it('draws no act for a member who can only view', () => {
    expect(card).toMatch(/\{!readOnly && \(\s+<View style=\{phone \? styles\.actions/u);
  });
});

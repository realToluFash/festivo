import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createInstance } from 'i18next';
import { describe, expect, it } from 'vitest';

import en from '../../i18n/locales/en.json';

const read = (name: string) => readFileSync(join(import.meta.dirname, name), 'utf8');

const roster = read('StaffRosterList.tsx');
const lastMatch = (source: string, pattern: RegExp) =>
  Math.max(...[...source.matchAll(pattern)].map((m) => m.index ?? -1));
const panel = read('BriefingPanel.tsx');
const check = read('StaffTextCheck.tsx');
const sheet = read('../Sheet.tsx');
const field = read('../Field.tsx');

describe("the phone's Staff area (sc-138190)", () => {
  it('reads the roster and the house rules from the same API as the tablet, on every layout', () => {
    expect(roster).toContain('api.staffPlan(eventId)');
    expect(roster).not.toContain('api.staff(eventId)');
    expect(roster).not.toMatch(/kind !== 'phone'/);
  });

  it('shows the Briefing card, then the reminder, above the roster, whatever the layout', () => {
    const page = roster.slice(lastMatch(roster, /return \(\s*<View style=\{styles\.page\}>/g));
    expect(roster).toContain("if (seen.kind !== 'shown')");
    const order = ['{card}', '{reminderCard}', '{roster}'].map((part) => page.indexOf(part));
    expect(order.every((at) => at >= 0)).toBe(true);
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });

  it("draws each row's briefing state, change-notice lines and the footnote on a phone too", () => {
    expect(roster).toContain('<View style={styles.status} testID={`staff.briefing.${entry.id}`}>');
    expect(roster).toContain('...noticeLines(entry, finished, clock, t),');
    expect(roster).toContain('<NoticeLines person={entry.id} lines={lines} />');
    expect(roster).toMatch(/\{!finished && \(\s*<Text[^>]*testID="staff\.footnote"/);
  });

  it('names both statuses in the phone roster row announcement', () => {
    const label = roster.slice(
      roster.indexOf("accessibilityLabel={t('staffRoster.rowLabel'"),
      roster.indexOf('testID={`staff.row.'),
    );
    expect(roster).toMatch(
      /const statuses = phone\s*\? t\('staffRoster\.rowBriefingStatuses', \{ link: word, briefing: briefingWord \}\)/u,
    );
    expect(label).toMatch(/status: \[\s*statuses,/u);
    expect(label).toContain('...lines.map((one) => one.words)');
  });

  it('speaks the Link and Briefing prefixes from the English catalog', async () => {
    const t = await createInstance().init({ lng: 'en', resources: { en: { translation: en } } });

    expect(t('staffRoster.rowBriefingStatuses', { link: 'Link opened', briefing: 'Read' })).toBe(
      'Link: Link opened. Briefing: Read',
    );
  });

  it("sends the briefing from the phone through the tablet's own calls", () => {
    expect(roster).toContain('api.checkBriefingTexts(eventId, scope)');
    expect(roster).toContain('api.sendBriefingTexts(eventId, scope, brief.check?.rates)');
    expect(roster).toContain('api.sendBriefingTextAgain(eventId, scope.id, brief.check?.rates)');
  });

  it("keeps a changed row's Send again and Copy link side by side, wrapping when they do not fit, on a phone and a tablet alike", () => {
    expect(roster).toContain('<View style={styles.rowButtons}>');
    expect(roster).toMatch(/rowButtons: \{\s*flexDirection: 'row',\s*flexWrap: 'wrap'/);
  });

  it('opens each panel as a bottom sheet, never docked, its heading scrolling with it', () => {
    expect(roster).toContain('phone={phone}');
    const phoneBranch = panel.slice(
      panel.indexOf('if (phone)'),
      panel.search(/return \(\s*<View style=\{\[styles\.panel/),
    );
    expect(phoneBranch).toContain('<SheetScrollView');
    expect(phoneBranch).toContain('holdsHeading');
    expect(phoneBranch).toMatch(/\{!sideways && top\}\s*\{body\}/);
  });

  it('stacks Save changes over Cancel in Edit the rules, the box scrolling inside itself past ten lines', () => {
    expect(panel).toMatch(/const box = phone \? \(\s*<NoteBox/);
    expect(panel).toMatch(/<SheetActions>\s*\{confirm\}\s*\{cancel\}\s*<\/SheetActions>/);
  });

  it('keeps the rules box to half the sheet the keys leave, so the count and Save changes scroll up under it with the keys up', () => {
    expect(panel).toContain('const room = sheetRoomAboveKeys(useKeyboardTopAhead(), insets.top);');
    expect(panel).toMatch(/\? sidewaysRulesBox\([^)]*\)\s*: noteBoxTallest\(room\)/);
  });

  it('uses Field help and a regular-weight count in the phone rules editor', () => {
    expect(panel).toContain("help={phone && !sideways ? t('briefing.rulesWhere') : undefined}");
    expect(panel).toMatch(/\{!phone && \(\s*<Text[^>]*>\s*\{t\('briefing.rulesWhere'\)\}/);
    const count = panel.slice(panel.indexOf('testID="briefing.rules.count"'));
    expect(count).toMatch(
      /^[\s\S]*?<Text\s+size=\{14\}\s+weight=\{phone \? 'regular' : 'semibold'\}[^>]*>\s*\{countShown.words\}/,
    );
  });

  it('sets the count and the buttons beside the box on its side with the keys up, the box staying mounted as they rise', () => {
    expect(panel).toMatch(
      /const sideways =\s*phone && width > height && side\.kind === 'rules' && side\.editing && room != null;/,
    );
    expect(panel.match(/\{box\}/g)).toHaveLength(1);
    expect(panel).toContain('style={[styles.list, sideways && styles.sideways]}');
    expect(panel).toContain("sideways: { flexDirection: 'row'");
    const beside = panel.slice(panel.indexOf('sideways && styles.sidewaysActs'));
    expect(beside).toContain('testID="briefing.rules.count"');
    expect(beside).toContain('<SheetActions>');
  });

  it("draws a failed save's line above Save changes on its side with the keys up, never under the box the keys hide", () => {
    expect(panel).toMatch(
      /<Field\s+label=\{t\('briefing.rules'\)\}\s+error=\{wrong\}\s+errorAttempt=\{errorAttempt\}\s+errorAside=\{sideways\}/u,
    );
    expect(field).toContain('const errorUnder = errorAside ? null : error;');
    expect(
      field.match(/<FieldError\s+message=\{[^}]*\}/g)?.map((line) => line.replace(/\s+/g, ' ')),
    ).toEqual(['<FieldError message={errorUnder}']);
    expect(panel).toContain('const wrongAside = sideways ? wrong : null;');
    const beside = panel.slice(panel.indexOf('sideways && styles.sidewaysActs'));
    expect(
      beside.indexOf('<FieldError message={wrongAside} attempt={errorAttempt} />'),
    ).toBeGreaterThan(0);
    expect(
      beside.indexOf('<FieldError message={wrongAside} attempt={errorAttempt} />'),
    ).toBeLessThan(beside.indexOf('<SheetActions>'));
  });

  it('holds one line in that place: the failed save, else the cut line, else the count', () => {
    expect(panel).toContain('const cutShown = cut && wrongAside == null;');
    expect(panel).toContain(
      'const countShown = wrongAside == null && !(sideways && cut) ? count : null;',
    );
    expect(panel).toContain('{countShown != null && (');
    expect(panel).toContain('{cutShown && (');
  });

  it("takes the failed save's line and the box's error edge away at the next keystroke there, and only there", () => {
    const typed = panel.slice(panel.indexOf('function typed('), panel.indexOf('function leave()'));
    expect(typed).toMatch(/^ {4}if \(sideways\) setWrong\(null\);$/m);
    expect(typed.match(/setWrong/g)).toHaveLength(1);
  });

  it('still says the box is refused, and why, while its line is drawn beside it', () => {
    expect(panel.slice(panel.indexOf('<NoteBox'))).toMatch(/^[^>]*wrong=\{wrong != null\}/);
    expect(field).toContain('value={{ labelID, line: error, invalidNameID }}');
    expect(field).toContain("{error == null ? label : withInvalid(label, t('forms.invalid'))}");
  });

  it('goes back to the top of the sheet as the rules replace the box, so Saved shows after long rules', () => {
    const leave = panel.slice(
      panel.indexOf('function leave()'),
      panel.indexOf('async function save()'),
    );
    expect(leave).toMatch(/onEdit\(false\);\s*onReveal\?\.\(0, true\);/);
    const save = panel.slice(
      panel.indexOf('async function save()'),
      panel.indexOf('} catch (error)'),
    );
    expect(save).toMatch(/setSaved\(true\);[^}]*leave\(\);/);
    expect(panel.match(/onEdit\(false\)/g)).toHaveLength(1);
    expect(sheet).toContain(
      'scrollRef.current?.scrollTo({ y: reveal.y, animated: reveal.jump !== true });',
    );
  });

  it('stacks the check before sending, confirm on top, its whole content scrolling', () => {
    expect(check).toMatch(/\{go\}\s*\{copy\}\s*\{cancel\}/);
    expect(check).toContain('stacked={phone}');
    expect(check).toMatch(/<Body phone=\{phone\}>/);
    expect(check).toContain('holdsHeading');
  });
});

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const read = (name: string) => readFileSync(join(import.meta.dirname, name), 'utf8');

const screen = read('StaffLinkScreen.tsx');
const roster = read('StaffRosterList.tsx');
const check = read('StaffTextCheck.tsx');

describe('Text the link on the link screen (sc-77904)', () => {
  it('comes first and primary, gated as the other link actions, with Share link after it as secondary', () => {
    const text = screen.indexOf('testID="staffLink.text"');
    const share = screen.indexOf('testID="staffLink.share"');
    expect(screen).toContain('offersText(entry, may, asking) && (\n        <PrimaryButton');
    expect(text).toBeGreaterThan(screen.indexOf('const actions = !doing ? null'));
    expect(text).toBeLessThan(share);
    expect(screen.slice(text, share)).toContain('showsStopped(entry, may)');
    expect(screen.slice(text, share)).toMatch(
      /<SecondaryButton\s+label=\{t\('staffLink\.share'\)\}/,
    );
  });

  it('keeps Copy link, Mark as sent and Replace link… where they were', () => {
    const share = screen.indexOf('testID="staffLink.share"');
    const copy = screen.indexOf('testID="staffLink.copy"');
    const mark = screen.indexOf('testID="staffLink.markSent"');
    const replace = screen.indexOf('testID="staffLink.replace"');
    expect(share).toBeLessThan(copy);
    expect(copy).toBeLessThan(mark);
    expect(mark).toBeLessThan(replace);
    expect(screen).toContain('offersMarkSent(entry, may, asking) &&');
    expect(screen).toContain('offersReplace(entry, may) &&');
  });

  it('checks first, confirms with the opener’s label, and says the result', () => {
    expect(screen).toContain('api.checkStaffLinkText(eventId, entry.id)');
    expect(screen).toContain('api.textStaffLink(eventId, entry.id, textCheck?.rates)');
    expect(screen).toMatch(
      /title=\{t\('staffText\.checkOne', \{ name: entry\.fullName \}\)\}\s+goLabel=\{t\('staffText\.text'\)\}/,
    );
    expect(screen).toMatch(
      /resultLine\(t, answer\.result, answer\.staff, locale\);\s+if \(words != null\) \{\s+setToast\(words\);\s+announce\(words\);/,
    );
  });

  it('keeps the check open with its failed line on a refused press', () => {
    const pressed = screen.slice(
      screen.indexOf('async function text('),
      screen.indexOf('const back ='),
    );
    const caught = pressed.slice(pressed.indexOf('} else if'), pressed.indexOf('} finally'));
    expect(caught).toContain('setTextFailed(true)');
    expect(caught).not.toContain('setTextCheck(null)');
    expect(screen).toContain('failed={textFailed}');
  });

  it('shows the text’s note in the status card only with staff.manage', () => {
    expect(screen).toContain('const note = !may || isGone ? null : textNote(t, entry, locale);');
    expect(screen.indexOf('testID="staffLink.textNote"')).toBeLessThan(
      screen.indexOf('{helpLine(t, entry.link)}'),
    );
  });
});

describe('Text links to {n} on the Staff list', () => {
  it('shows the bulk button or the texting summary in the roster head for staff.manage', () => {
    expect(roster).toMatch(/acts && owed > 0 && \(/);
    expect(roster).toContain('acts && staff != null && owed === 0 ? staffLinkTextSummary(staff)');
    expect(roster).toContain(
      "summary === 'pending' ? t('staffText.pending') : t('staffText.allSent')",
    );
    expect(roster.indexOf('testID="staff.bulk"')).toBeGreaterThan(
      roster.indexOf('testID="staff.heading"'),
    );
    expect(roster.indexOf('testID="staff.bulk"')).toBeLessThan(
      roster.indexOf('{body}', roster.indexOf('const roster')),
    );
  });

  it('confirms with the button’s own label and announces the result', () => {
    expect(roster).toContain("goLabel={t('staffText.bulk', { count: bulkCheck?.people ?? 0 })}");
    expect(roster).toContain("title={t('staffText.checkMany', { count: bulkCheck?.people ?? 0 })}");
    expect(roster).toContain('api.textStaffLinks(eventId, bulkCheck?.rates)');
    expect(roster).toMatch(
      /const lines = resultLines\(t, answer\.result\);\s+if \(lines\.length > 0\) said\(lines\.join\(' '\)\);/,
    );
    expect(roster).toMatch(/tell\(words\);\s+readOut\(words\);/);
  });

  it('puts the text status on the link line unless the phone already shows it under the briefing', () => {
    expect(roster).toMatch(
      /const word = rowLinkWord\(\s*t,\s*linkWord\(t, entry\.link\),\s*entry,\s*locale,\s*phone \? note\?\.kind : undefined,/,
    );
    expect(roster).toContain('{note.line}');
    expect(roster).toMatch(/rowBriefingStatuses', \{ link: word,/u);
    expect(roster).toContain(": [word, briefingWord].join('. ')");
    expect(roster).toContain('...(note == null ? [] : [note.line]),');
  });
});

describe('a press whose check finds only people with no price (sc-148721)', () => {
  it('records why on their rows, for the links and for the briefing', () => {
    expect(roster).toMatch(
      /check\.people > 0\) setBulkCheck\(check\);\s+else if \(check\.unpriced > 0\)\s+tookAll\(\(await api\.textStaffLinks\(eventId, null, true\)\)\.staff\);/,
    );
    expect(roster).toContain('if (check.unpriced > 0) await recordUnpriced(scope);');
    expect(roster).toContain('api.sendBriefingTexts(eventId, scope, null, true)');
    expect(roster).toContain('api.sendBriefingTextAgain(eventId, scope.id, null, true)');
  });
});

describe('the check (sc-3931)', () => {
  it('has Cancel beside the confirm and no countdown', () => {
    expect(check).toContain("label={t('staffText.cancel')}");
    expect(check).not.toMatch(/sendingIn|countdown|setInterval/);
  });

  it('says why the press did not work, as an alert, inside the check', () => {
    expect(check).toMatch(/accessibilityRole="alert"[\s\S]*?t\('staffLink\.notIssued'\)/);
  });

  it('asks an owner without billing.manage, and says credits are not added in the app with it', () => {
    expect(check).toContain('<AskOwner event={event}');
    expect(check).toContain("t('eventMessages.creditsNotInApp')");
  });
});

describe('the briefing’s check on the tablet (sc-95657)', () => {
  it('opens as its check starts, working out the cost, and keeps open with Try again if the cost fails', () => {
    const asked = roster.slice(
      roster.indexOf('async function askBrief('),
      roster.indexOf('async function sendBrief('),
    );
    const caught = asked.slice(asked.indexOf('} catch'), asked.indexOf('} finally'));
    expect(roster).toContain('open={acts && brief != null}');
    expect(roster).toContain("working: t('briefing.working')");
    expect(caught).toContain('setCostFailed(true)');
    expect(caught.slice(caught.lastIndexOf('return;'))).not.toContain('setBrief(null)');
    expect(check).toContain('open={open && (check != null || cost != null)}');
    expect(check).toContain('onPress={cost.onRetry}');
  });

  it('keeps Copy link between Cancel and the confirm, closing the check onto the copy sheet', () => {
    const copied = roster.slice(
      roster.indexOf('onCopy={() => {'),
      roster.indexOf('onCancel={() => {', roster.indexOf('onCopy={() => {')),
    );
    expect(copied).toContain('setBrief(null)');
    expect(copied).toContain("setSide({ kind: 'copy' })");
    expect(check).toContain("label={t('staffLink.copy')}");
    expect(check).toMatch(/\{cancel\}\s*\{copy\}\s*\{go\}/);
  });

  it('counts no stopped numbers before sending', () => {
    expect(roster).toContain('countsStopped={false}');
    expect(check).toContain('skipLines(t, check, countsStopped)');
  });
});

describe('The check’s wait for 09:00 (sc-77904, qa3’s #140691)', () => {
  it('draws sc-3946’s wait line, a clock and semibold words, as the demo does', () => {
    expect(check).toContain("import { QuietLine } from '../messages/QuietLine.tsx';");
    expect(check).toContain('<QuietLine line={quiet.words} testID={`${testID}.quiet`} />');
  });
});

describe('the briefing’s check and result beside the tablet demo (sc-95657, qa8’s #145802)', () => {
  it('draws the wait for 09:00 under the credits panel, not inside it', () => {
    const panel = check.slice(check.indexOf('testID={`${testID}.credits`}'));
    const closes = panel.indexOf('</View>');
    expect(panel.slice(0, closes)).not.toContain('line(quiet)');
    expect(panel.slice(closes)).toMatch(
      /^<\/View>\s+\{quiet != null && perChannel && line\(quiet\)\}/,
    );
  });

  it('keeps the card’s count on the confirm while the cost loads or fails', () => {
    expect(roster).toMatch(
      /count:\s+brief\?\.check\?\.people \?\?\s+briefingDue\(seen\.staff, brief\?\.scope === 'changed' \? 'changed' : 'unsent'\)\.length/,
    );
  });

  it('parts each held person from the result line with a divider, aligned with it, and puts the result in no toast', () => {
    expect(roster).toContain('style={styles.heldRow} testID={`briefing.result.${one.id}`}');
    expect(roster).toMatch(/heldRow: \{[^}]*borderTopWidth: 1,[^}]*\}/);
    expect(roster).not.toMatch(/heldRow: \{[^}]*paddingHorizontal[^}]*\}/);
    const sent = roster.slice(
      roster.indexOf('async function sendBrief('),
      roster.indexOf('function closeSide('),
    );
    expect(sent).toMatch(
      /setBriefResult\(\{ lines, held: heldIds \}\);\s+if \(lines\.length > 0\) readOut\(lines\.join\(' '\)\);/,
    );
  });
});

describe('the briefing’s check beside the tablet demo (sc-95657, qa3’s #147420)', () => {
  it('centres Ask an owner in the credits panel, as the staff link’s check does', () => {
    expect(check).toContain('<AskOwner event={event} quiet testID={testID} />');
  });

  it('draws the send-failed line with no alert icon, as the demo does', () => {
    expect(check).toContain(
      '{!perChannel && <Glyph name="alert" size={18} ink={tokens.colorBrokenText} />}',
    );
  });
});

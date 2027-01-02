import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const read = (name: string) => readFileSync(join(import.meta.dirname, name), 'utf8');

const page = read('EventMessages.tsx');
const unsent = read('Unsent.tsx');

const body = (from: string, to: string) => page.slice(page.indexOf(from), page.indexOf(to));

describe('Send while Soirely has stopped the organisation’s messages (sc-156159)', () => {
  it('refuses at once with the stop known: no check is asked, the words stay', () => {
    const check = body('const check = () => {', 'const recheck =');
    const refused = check.indexOf('refusesAtOnce(stop?.stoppedAt)');

    expect(refused).toBeGreaterThan(-1);
    expect(refused).toBeLessThan(check.indexOf('api.guestMessageCheck('));
    expect(check.slice(refused, check.indexOf('return;', refused))).toContain('refuseForStop();');
  });

  it('keeps Send in the tablet pane foot outside the scrolling conversation', () => {
    const newPage = page.slice(page.indexOf('function NewPage('), page.indexOf('const styles ='));
    const compose = newPage.slice(
      newPage.indexOf('const compose = ('),
      newPage.lastIndexOf('return whole('),
    );

    const stream = compose.slice(compose.indexOf('<ScrollView'), compose.indexOf('</ScrollView>'));
    expect(stream).toContain('keyboardShouldPersistTaps="handled"');
    expect(compose.indexOf('<NewComposer')).toBeGreaterThan(compose.indexOf('</ScrollView>'));
    expect(newPage).toMatch(
      /<KeysClear[^>]*>\s*\{hasPageScroller \? \(\s*<ScrollView[\s\S]*?\{compose\}\s*<\/ScrollView>\s*\) : \(\s*compose\s*\)\}/,
    );
  });

  it('turns the check’s refused Send into the refusal and reads the stopped list again', () => {
    const send = body('const send = (written', 'const stopCountdown =');
    const caught = send.indexOf('if (refusedByStop(error))');

    expect(caught).toBeGreaterThan(-1);
    expect(caught).toBeLessThan(send.indexOf('sendFailed(sendProblem(error), t)'));
    expect(send.slice(caught, send.indexOf('return;', caught))).toMatch(
      /step: \{ kind: 'write' \}[\s\S]*refuseForStop\(\);\s+again\(\);/,
    );
  });

  it('closes Later and refuses a Schedule Soirely refused, nothing scheduled', () => {
    const later = body('const scheduleNew =', 'const editWrite =');
    const caught = later.indexOf('if (refusedByStop(error))');

    expect(later.indexOf('setLater(null);', later.indexOf('(error: unknown)'))).toBeLessThan(
      caught,
    );
    expect(later.slice(caught, later.indexOf('return;', caught))).toContain('refuseForStop();');
  });

  it('refuses a scheduled message’s Send now, before its check with the stop known and at its Send in the race', () => {
    const checkNow = body('const checkNow =', 'const goNow =');
    const goNow = body('const goNow =', 'const editScheduled =');

    expect(checkNow.indexOf('refusesAtOnce(stop?.stoppedAt)')).toBeLessThan(
      checkNow.indexOf('api.scheduledGuestMessageCheck('),
    );
    expect(goNow).toMatch(
      /if \(refusedByStop\(error\)\) \{\s+setSendNow\(null\);\s+refuseForStop\(\);\s+again\(\);/,
    );
  });

  it('shows the refusal where the sent message would be, end-aligned, and the notice above each composer', () => {
    expect(page).toMatch(
      /<StopRefusalLine\s+refusal=\{stopWords\}\s+press=\{stopRefused\.press\}\s+end/,
    );
    expect(page).toContain("useStopRefusal('stillHere')");
    expect(page).toMatch(
      /\{stopped\}<\/StopRefusalLayout\.Provider>\s+\{!toFixed && !toFolded && toHead\}/,
    );
    expect(page).toMatch(
      /<MessagesStopNotice timeZone=\{event\.timeZone\} testID="messages\.stop\.notice" \/>\s+<\/View>\s+\)\}\s+\{draft\.line != null && <DraftRefusalLine/,
    );
    expect(page).toMatch(
      /<MessagesStopNotice timeZone=\{event\.timeZone\} testID="messages\.stop\.notice" \/>\s+<\/View>\s+\{composerFoot\}/,
    );
  });

  it('keeps the list pane at its own width beside a refusal, so Messages and + New never squeeze', () => {
    expect(page).toMatch(/listPane: \{\s*flexGrow: 0,\s*flexShrink: 0,/);
  });

  it('keeps the refusal on the page it was pressed on', () => {
    expect(page).toContain('stopRefused?.on === showing ?');
  });

  it('reads a cancelled row and an opened message the stop caught in its own words', () => {
    expect(page).toMatch(
      /row\.reason === 'messages_stopped'\s+\? t\('messagesStop\.rowStatus'\)\s+: t\('eventMessages\.cancelledTag'\)/,
    );
    expect(unsent).toContain("cancelled && message.reason === 'messages_stopped'");
    expect(unsent).toContain('caughtWholeLines(t, message, organisation');
  });

  it('writes the cancelled line in the device’s region, as the notice beside it', () => {
    expect(unsent).toContain(
      'caughtWholeLines(t, message, organisation, dateLocale(), held.timeZone)',
    );
  });
});

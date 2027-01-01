import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const here = join('src', 'components');
const tell = readFileSync(join(here, 'TellGuests.tsx'), 'utf8');
const screen = readFileSync(join(here, 'EventScreen.tsx'), 'utf8');
const page = readFileSync(join(here, 'EventPage.tsx'), 'utf8');
const messages = readFileSync(join(here, 'messages', 'EventMessages.tsx'), 'utf8');
const sheet = tell.slice(tell.indexOf('function TellSheet('), tell.indexOf('function TellCost('));
const message = tell.slice(
  tell.indexOf('function TellMessage('),
  tell.indexOf('function ChangeReceiptLines('),
);
const cost = tell.slice(tell.indexOf('function TellCost('), tell.indexOf('const styles ='));

describe('Tell guests? in the app (sc-4330)', () => {
  it('offers the sheet after a save of the dates or the venue, and after a change of status', () => {
    expect(screen).toContain(
      "if (editing.part === 'dates' || editing.part === 'venue') told.offer();",
    );
    expect(tell).toMatch(/was\.status !== status\s*\)\s*offer\(status\);/);
    expect(tell).toContain('hasLifecycleNotice(status, next.items)');
  });

  it('draws the banner under the card on Overview and at the head of Messages, and nowhere else', () => {
    expect(screen.match(/told\.banner/g)).toHaveLength(2);
    expect(page).toMatch(/left=\{\s*<>\s*\{untold\}/);
    expect(page).toMatch(/stacked=\{\s*<>\s*\{untold\}/);
    expect(messages).toMatch(
      /\{untold != null && <View style=\{styles\.aboveRows\}>\{untold\}<\/View>\}\s*<\/HeldAbove>\s*\)\}\s*\{!phone && untold\}/,
    );
  });

  it('sends nothing while the figures load, and says so once they show', () => {
    expect(sheet).toMatch(
      /if \(figures === 'loading'\) \{\s*pressedEarly\.current = true;\s*return;/,
    );
    expect(sheet).toContain("line: 'pressedEarly'");
  });

  it('reloads figures that failed on Send, sending nothing', () => {
    expect(sheet).toMatch(
      /if \(shown == null\) \{[^}]*setFigures\('loading'\);\s*void fetchFigures\(\);\s*return;/,
    );
  });

  it('keeps one key for every press, so a press again tells nobody twice', () => {
    expect(sheet).toContain('const key = useRef(randomUUID());');
    expect(sheet).toMatch(
      /api\.sendChangeNotice\(\s*eventId,\s*key\.current,\s*note,\s*shown\.rates \?\? null,\s*scope,?\s*\)/u,
    );
  });

  it('asks nothing of the API while Soirely has stopped the messages', () => {
    expect(sheet).toMatch(/if \(stop != null\) \{\s*setLine\(null\);\s*setStopPress/);
  });

  it('names WhatsApp under Sent by when the check reaches a phone by WhatsApp', () => {
    expect(sheet).toContain("t('tellGuests.chipEmail'");
    expect(sheet).toContain("t('tellGuests.chipSms'");
    expect(sheet).toContain('shown.toldByWhatsApp > 0');
    expect(sheet).toContain("t('tellGuests.chipWhatsApp'");
  });

  it('opens See who in place, its state announced', () => {
    expect(sheet).toContain('accessibilityState={{ expanded: seeing }}');
    expect(sheet).toContain('untoldLines(one, currentLocale())');
  });

  it('puts every shared-audience change line in one message panel', () => {
    expect(message).toMatch(
      /sheet\.parts\.length > 0 && <ChangeMessagePanel lines=\{sheet\.parts\.map\(\(\{ line \}\) => line\)\} \/>/u,
    );
  });

  it('shows the opened change lines in the receipt with the language caption under its card', () => {
    const receipt = messages.slice(
      messages.indexOf('{shown.changePreview != null'),
      messages.indexOf("{shown.kind === 'change' && shown.message.trim()"),
    );
    expect(receipt).toMatch(
      /<ChangeReceiptLines[\s\S]*?\/>\s*<\/View>\s*<\/View>\s*<Text[^>]*>\s*\{t\('eventMessages\.invite\.soirelysOwn'\)\}/u,
    );
    expect(receipt).not.toContain('<TellMessage');
  });

  it('left-aligns wrapped caption text in the right-aligned receipt', () => {
    expect(messages).toMatch(/changeReceipt: \{[^}]*alignItems: 'flex-end'/u);
    expect(messages).toMatch(/changeCaption: \{[^}]*textAlign: 'left'/u);
  });

  it('puts the planned email address hint after the language hint', () => {
    expect(sheet).toContain('emailAddsAddress={shown?.emailAddsAddress === true}');
    expect(message).toMatch(
      /quiet\(t\('tellGuests\.eachLanguage'\)\)\}\s*\{emailAddsAddress === true && quiet\(t\('tellGuests\.emailAddsAddress'\)\)\}/u,
    );
  });

  it('draws the uses and balance in separate text elements and omits a held balance', () => {
    expect(sheet).toContain('<TellCost figures={shown} />');
    expect(cost).toContain('tellCreditLines(figures, channels)');
    expect(cost).toMatch(
      /eventMessages\.\$\{one\.key\}[^<]+<\/Text>\s*\{one\.after != null && \(\s*<Text [^>]+>\s*\{t\('tellGuests\.balanceAfter', \{ count: one\.after \}\)\}/u,
    );
  });
});

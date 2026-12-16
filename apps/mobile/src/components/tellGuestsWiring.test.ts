import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const here = join('src', 'components');
const tell = readFileSync(join(here, 'TellGuests.tsx'), 'utf8');
const screen = readFileSync(join(here, 'EventScreen.tsx'), 'utf8');
const page = readFileSync(join(here, 'EventPage.tsx'), 'utf8');
const messages = readFileSync(join(here, 'messages', 'EventMessages.tsx'), 'utf8');
const sheet = tell.slice(tell.indexOf('function TellSheet('), tell.indexOf('function TellCost('));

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
    expect(messages).toMatch(/\{phone && notice\}\s*\{untold\}/);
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
    expect(sheet).toContain('untoldKeys(one)');
  });
});

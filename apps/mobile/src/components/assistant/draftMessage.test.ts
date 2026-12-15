import { readFileSync } from 'node:fs';

import type { AssistantDrafting, DraftedMessage } from '@soirely/api-client';
import type { TFunction } from 'i18next';
import { describe, expect, it } from 'vitest';

import { costWords, draftToWords, leftOutWords } from './draftWords.ts';

const read = (file: string) => readFileSync(new URL(file, import.meta.url), 'utf8');
const state = read('./EventAssistant.tsx');
const parts = read('./AssistantParts.tsx');
const card = read('./DraftParts.tsx');
const frame = read('./AssistantFrame.tsx');
const screen = read('../EventScreen.tsx');
const messages = read('../messages/EventMessages.tsx');
const locales = ['en', 'es', 'fr', 'pt'].map(
  (locale) =>
    JSON.parse(read(`../../i18n/locales/${locale}.json`)) as {
      draftAssist: Record<string, string>;
      assistant: Record<string, string>;
    },
);

const said: TFunction = ((key: string, values?: Record<string, unknown>) =>
  values == null ? key : `${key}${JSON.stringify(values)}`) as unknown as TFunction;

const DRAFTING: AssistantDrafting = {
  on: true,
  includedLeft: 3,
  includedTotal: 5,
  creditsPerDraft: 2,
  creditsLeft: 40,
  backOn: null,
};

function drafted(conditions: DraftedMessage['conditions'], count: number): DraftedMessage {
  return { conditions, count, subject: 'Can you still make it?', message: 'Hello' };
}

describe('the draft’s words in the app (sc-3994)', () => {
  it('names the audience as To does, with the server’s count', () => {
    expect(draftToWords(said, drafted([{ type: 'notReplied' }], 61), 'en')).toBe(
      'eventMessages.hasntReplied · 61',
    );
    expect(draftToWords(said, drafted([], 120), 'en')).toBe('eventMessages.allGuests · 120');
    expect(
      draftToWords(said, drafted([{ type: 'notReplied' }, { type: 'hasEmail' }], 4), 'en'),
    ).toBe('eventMessages.guestsWho · eventMessages.guests{"count":4}');
  });

  it('says the included drafts left, then the price of one, and nothing on a plan without a cap', () => {
    expect(costWords(said, DRAFTING)).toBe('assistant.draftsLeft{"left":3,"count":5}');
    expect(costWords(said, { ...DRAFTING, includedLeft: 0 })).toMatch(/^assistant\.draftCosts/u);
    expect(costWords(said, { ...DRAFTING, includedTotal: 'unlimited' })).toBeNull();
  });

  it('says why a draft was left out, or that it was incomplete', () => {
    expect(leftOutWords(said, 'concerne un élément que vous ne voyez pas ici')).toBe(
      'draftAssist.leftOut concerne un élément que vous ne voyez pas ici',
    );
    expect(leftOutWords(said, '')).toBe('draftAssist.leftOut draftAssist.incomplete');
  });

  it('has every string in all four languages', () => {
    const keys = Object.keys(locales[0]?.draftAssist ?? {});
    expect(keys.length).toBeGreaterThan(10);
    for (const locale of locales) {
      expect(Object.keys(locale.draftAssist).sort()).toEqual([...keys].sort());
      expect(locale.assistant.draftCosts).toBeTruthy();
    }
  });
});

describe('drafting wired into the app’s assistant (sc-3994)', () => {
  it('drafts only on Messages and Overview, for a person who holds messages.manage', () => {
    expect(screen).toMatch(
      /\(area === 'messages' \|\| area === 'overview'\) &&\s*event\.permissions\.includes\('messages\.manage'\)/u,
    );
    expect(parts).toMatch(
      /assistant\.drafts == null && \(\s*<Text[\s\S]*?assistant\.explainsOnly/u,
    );
  });

  it('sends a chip’s turn with the event alone, so no guest’s row reaches the model', () => {
    expect(state).toMatch(/asked === MESSAGES\s*\?\s*\[`soirely:\/\/events\/\$\{eventId\}`\]/u);
    expect(state).toMatch(/ask\(chipWords\(t, chip\), false, MESSAGES\)/u);
  });

  it('shows the chips only in the empty conversation, with the cost line under them', () => {
    expect(parts).toMatch(/const empty = turns\.length === 0 && !going;[\s\S]*?<OpeningChips/u);
    expect(card).toMatch(/testID="draft\.cost"/u);
  });

  it('records the outcome once, accepted or discarded', () => {
    expect(state).toMatch(/api\.recordProposalOutcome\(settled\.interactionId, now\)/u);
  });

  it('opens New message with the draft, keeps what is typed until Use this draft, and Undo puts it back', () => {
    expect(state).toMatch(/waitInMessages\(eventId, filled\);\s*onArea\('messages'\);/u);
    expect(messages).toMatch(/shareComposer\(event\.id, link\)/u);
    expect(messages).toMatch(/replace: \(filled: Composed\) => \{\s*before\.current = heldNow;/u);
    expect(messages).toMatch(/setDraft\(back\);/u);
  });

  it('stops the sheet at half height over New message', () => {
    expect(frame).toMatch(/assistant\.drafts\?\.composing === true\s*\?\s*OVER_COMPOSER/u);
  });

  it('settles the half sheet on the line of the card acted on, and never the landscape panel', () => {
    expect(parts).toContain(
      "const halfSheet = assistant.form === 'sheet' && assistant.drafts?.composing === true;",
    );
    expect(parts).toMatch(/settle: SettleOn \| null =\s*assistant\.form === 'sheet'/u);
    expect(parts).toContain('if (halfSheet) (noticeWins ? onNotice : onLine)();');
    expect(parts).toContain('line.measureLayout(content,');
    expect(parts).toContain('y: Math.max(0, end + tokens.spaceLg - inSight.current),');
    expect(parts).toContain('settleAt(y + height);');
    expect(parts).toContain('settle={settle}');
    expect(parts).not.toMatch(/composing === true\)\s*scroll\.current\?\.scrollToEnd/u);
    expect(card).toContain(
      'const { line: settleRef, foot: settleFoot } = useSettleOn(settle, at);',
    );
    expect(card).toContain("<View ref={at === 'kept' ? settleRef : null}");
    expect(card).toContain('<View ref={settleRef} style={styles.undo} testID="draft.replaced">');
    expect(card.match(/ref=\{lineAndSettleRef\}/gu)).toHaveLength(2);
  });

  it('marks the card acted on, and scrolls the half sheet to its line with animation', () => {
    expect(card).toMatch(
      /if \(at === was\.current\) return;\s*was\.current = at;\s*settle\?\.\(line, foot\);/u,
    );
    expect(parts).toMatch(
      /\(line, foot\) => \{\s*acted\.current = \{ line, foot \};\s*onLine\(\);\s*\}/u,
    );
    expect(parts).toMatch(
      /scroll\.current\?\.scrollTo\(\{\s*y: Math\.max\(0, end \+ tokens\.spaceLg - inSight\.current\),\s*animated: true,\s*\}\)/u,
    );
  });

  it("beside New message's words, settles under Use this draft and Keep mine when the line still shows above them", () => {
    expect(parts).toContain('under.measureLayout(content,');
    expect(parts).toContain(
      'settleAt(end - y + tokens.spaceLg <= inSight.current ? end : y + height);',
    );
    expect(card).toMatch(/testID: 'draft\.keepMine',\s*\}\}\s*foot=\{settleFoot\}/u);
    expect(card.match(/<View ref=\{foot\} style=\{styles\.(?:stack|row)\}>/gu)).toHaveLength(2);
  });
});

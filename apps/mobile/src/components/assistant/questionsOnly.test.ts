import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { shortfallWay } from '../../kit/staffNotices.ts';

const read = (file: string) => readFileSync(new URL(file, import.meta.url), 'utf8');
const notice = read('./QuestionsOnly.tsx');
const parts = read('./AssistantParts.tsx');
const locales = ['en', 'es', 'fr', 'pt'].map(
  (locale) =>
    JSON.parse(read(`../../i18n/locales/${locale}.json`)) as {
      assistant: Record<string, string>;
      eventMessages: Record<string, string>;
    },
);
const [en] = locales;

describe('Questions only in the app (sc-3983, Guideline 3.1.1)', () => {
  it('tells a person with billing.manage that credits cannot be added in the app, and anyone else gets Ask an owner', () => {
    expect(shortfallWay(true, 'o1')).toBe('notInApp');
    expect(shortfallWay(false, 'o1')).toBe('askOwner');
    expect(notice).toMatch(
      /way === 'notInApp' && \([\s\S]*?\{t\('eventMessages\.creditsNotInApp'\)\}[\s\S]*?\)\}/u,
    );
    expect(notice).toMatch(/way === 'askOwner' && [\s\S]*?<AskOwner\b/u);
    expect(en?.eventMessages.creditsNotInApp).toBe('Credits cannot be added in the app.');
  });

  it('gives billing.manage no button and no link, only the line', () => {
    const forBilling =
      /way === 'notInApp' && ([\s\S]*?)\{way === 'askOwner'/u.exec(notice)?.[1] ?? '';
    expect(forBilling).toContain('creditsNotInApp');
    expect(forBilling).not.toMatch(/Pressable|Button|Pill|TextAction|Link|onPress|Linking/u);
    expect(notice).not.toMatch(/Linking|openURL|href/u);
  });

  it('shows sc-3982’s dated line and names no way or place to buy, in every locale', () => {
    expect(en?.assistant.draftingOff).toBe(
      'Drafting is off until {{date}}, or sooner if credits are added.',
    );
    for (const catalogue of locales) {
      expect(catalogue.assistant.draftingOff).toContain('{{date}}');
    }
    expect(en?.assistant.draftingOff).not.toMatch(/buy|add credits|web|soirely\.com/iu);
    expect(notice).toMatch(/draftingBackWords\(only\.back, today, dateLocale\(\)\)/u);
  });

  it('takes the place of Explains only in the conversation once an area’s flow sets it', () => {
    expect(parts).toMatch(
      /assistant\.questionsOnly == null \? \([\s\S]*?assistant\.explainsOnly[\s\S]*?\) : \([\s\S]*?<QuestionsOnly\b/u,
    );
  });
});

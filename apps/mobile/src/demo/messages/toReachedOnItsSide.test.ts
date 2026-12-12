import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const screen = readFileSync(join('src', 'demo', 'messages', 'MessagesScreen.tsx'), 'utf8');
const phone = screen.slice(
  screen.indexOf('function PhoneConversation('),
  screen.indexOf('function PaneConversation('),
);

describe('the demo’s New message on a phone on its side with the keys up (sc-31556, on lead’s #6244 review)', () => {
  it('follows the app’s rule for a phone on its side with the keys up', () => {
    expect(phone).toContain(
      'const sideways = parts.head != null && onItsSideTyping({ phone: true, width, height, keysUp });',
    );
    expect(phone).toContain('scrollEnabled={sideways}');
    expect(phone).toContain('scrollEnabled={!sideways}');
  });

  it('keeps one composer in one place, as a remounted field drops the keys', () => {
    expect(phone.match(/\{parts\.foot\}/g)).toHaveLength(1);
    expect(phone).not.toMatch(/sideways (&&|\?) \(?\s*</);
  });

  it('opens at the composer’s head for the Subject or a refusal by the composer, dropping a drag', () => {
    expect(phone).toContain("draft.over.length > 0 || draft.toRefused?.at === 'send'");
    expect(phone).toContain('subjectRef.current?.isFocused() === true');
    expect(phone).toMatch(
      /pageView\.current\.kept = false;\s+settlePage\(\);\s+\}, \[sideways, footRefused/,
    );
  });
});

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
    expect(phone).toContain('const onePage = sideways || whole;');
    expect(phone).toContain('scrollEnabled={onePage}');
    expect(phone).toContain('scrollEnabled={!onePage}');
  });

  it('keeps one composer in one place, as a remounted field drops the keys', () => {
    expect(phone.match(/\{parts\.foot\}/g)).toHaveLength(1);
    expect(phone).not.toMatch(/sideways (&&|\?) \(?\s*</);
  });

  it('settles where a refused Send says why, over the Subject’s focus, dropping a drag', () => {
    expect(screen).toContain("if (draft.over.includes('subject')) return 'head';");
    expect(screen).toContain(
      "return draft.over.length > 0 || draft.toRefused?.at === 'send' ? 'end' : null;",
    );
    expect(phone).toMatch(
      /const atHead =\s+refusedAt == null \? subjectRef\.current\?\.isFocused\(\) === true : refusedAt === 'head';/,
    );
    expect(phone).toMatch(
      /pageView\.current\.refusedAt = pageView\.current\.refusedNow;\s+pageView\.current\.kept = false;\s+if \(!onePage\) \{\s+page\.current\?\.scrollTo\(\{ y: 0, animated: false \}\);\s+settleHeld\(\);\s+\}\s+settlePage\(\);\s+\}, \[onePage, refusals, settlePage, settleHeld\]\);/,
    );
  });

  it('keeps the place a refused press gave it as the host types, until it is refused again or turns', () => {
    expect(phone).toMatch(
      /pageView\.current\.refusedNow = refusedAt;\s+if \(refusedAt == null\) pageView\.current\.refusedAt = null;\s+\}, \[refusedAt\]\);/,
    );
    expect(phone).not.toMatch(/\[sideways, refusedAt/);
  });

  it('settles again on each refused press, not only the first', () => {
    expect(phone).toContain('refusedRef.current = () => setRefusals((now) => now + 1);');
    expect(screen).toMatch(/if \(over\[0\] != null\) \{\s+refusedRef\.current\?\.\(\);/);
    expect(screen).toContain('} else refusedRef.current?.();');
  });
});

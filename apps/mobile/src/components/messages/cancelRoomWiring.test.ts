import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const read = (file: string) => readFileSync(join('src', 'components', 'messages', file), 'utf8');
const page = read('EventMessages.tsx');
const countdown = read('Unsent.tsx');

describe('a Cancel at Sending in 1… on a long conversation, in the app (qa4 #149391 on sc-134137)', () => {
  it('reads Sending… with no Cancel once its own ten seconds are over, not when Soirely is next read', () => {
    expect(countdown).toContain(
      "if (counted) return <SendingLine words={t('eventMessages.sending')} />;",
    );
    expect(countdown).toMatch(
      /if \(!wentOver\.current && countdownReads\(counting\.current\) <= 0\) \{\s*wentOver\.current = true;\s*cancelWent\(counting\.current\.id, holds\.current\);\s*setCounted\(true\);/,
    );
  });

  it('reads Sending… on the list row at 0 too', () => {
    expect(page).toContain('row.sendsAt == null || countdownReads(row) <= 0');
  });

  it('sends every read of Messages through one gate, so the countdown’s start and its Cancel find a connection', () => {
    expect(page).toContain('const gate = createReadGate();');
    expect(page.match(/gate\(\s*\(\) => api\.\w+\(/g)).toHaveLength(6);
    expect(page).not.toMatch(
      /^\s*api\.(guestMessages|waitingForCredits|automaticMessages|automaticSend)\(/m,
    );
  });
});

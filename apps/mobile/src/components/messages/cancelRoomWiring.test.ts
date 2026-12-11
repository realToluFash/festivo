import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const read = (file: string) => readFileSync(join('src', 'components', 'messages', file), 'utf8');
const page = read('EventMessages.tsx');
const countdown = read('Unsent.tsx');

// What the countdown says, held or not, is countdownNow's, tested in packages/domain/src/messageCountdown.test.ts.
describe('a Cancel at Sending in 1… on a long conversation, in the app (qa4 #149391 on sc-134137)', () => {
  it('lets countdownNow decide when the countdown and its list row read Sending…', () => {
    expect(countdown).toContain('const now = countdownNow(counting.current);');
    expect(countdown).toContain('if (!wentOver.current && now.sending) {');
    expect(page).toContain(
      "const counting = row.state === 'countdown' ? countdownNow(row) : null;",
    );
  });

  it('sends every read of Messages through one gate, with its signal, so the countdown’s start and its Cancel find a connection', () => {
    expect(page).toContain('const gate = createReadGate();');
    expect(page.match(/gate\(\s*\(signal\) => api\.\w+\([^)]*\{ signal \}\)/g)).toHaveLength(6);
    expect(page).not.toMatch(
      /^\s*api\.(guestMessages|waitingForCredits|automaticMessages|automaticSend)\(/m,
    );
  });
});

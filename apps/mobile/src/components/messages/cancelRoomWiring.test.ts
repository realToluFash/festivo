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
      "<CountedRow message={row} beside={selected && open?.kind === 'message'}>",
    );
    expect(page).toContain('...(unconfirmedPreview ?? shownAt(counting, heard)),');
  });

  it('never draws the whole open conversation for a second of the countdown (qa4 #155476)', () => {
    expect(page).not.toMatch(/useServerNowAt|countdownEdges|countdownNow/);
  });

  it('sends every read of Messages through one gate, with its signal, so the countdown’s start and its Cancel find a connection', () => {
    expect(read('messagesGate.ts')).toContain('export const gate = createReadGate();');
    expect(page).toContain("import { gate } from './messagesGate.ts';");
    expect(page.match(/gate\(\s*\(signal\) => api\.\w+\([^)]*\{ signal \}\)/g)).toHaveLength(5);
    expect(page).toMatch(
      /gate\(\s*\(signal\) =>\s*Promise\.all\(\[\s*api\.guestMessages\(event\.id, \{ signal \}\),\s*api\.conversations\(event\.id, \{ signal \}\)/,
    );
    expect(page).not.toMatch(
      /^\s*api\.(guestMessages|waitingForCredits|automaticMessages|automaticSend|conversations)\((?![^)]*\{ signal \}\))/m,
    );
  });

  it('sends the countdown’s start and its Cancel through the same gate’s write, so the reads out make way (qa4 #151533)', () => {
    expect(countdown).toContain("import { gate } from './messagesGate.ts';");
    expect(countdown).toMatch(
      /gate\s*\.write\(\(\) => api\.startGuestMessageCountdown\(eventId, id\)\)/,
    );
    expect(page).toContain(
      'const cancel = gate.write(() => api.stopGuestMessageCountdown(event.id, id));',
    );
  });
});

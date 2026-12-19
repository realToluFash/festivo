import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { linesUnder, reduce, sendingReach, startOf } from './MessagesModel.ts';
import { reachViewOf } from './Reach.ts';

const read = (file: string) => readFileSync(join(__dirname, file), 'utf8');
const conversation = read('Conversation.tsx');
const stream = read('Stream.tsx');
const sendingLine = stream.slice(
  stream.indexOf('export function SendingLine'),
  stream.indexOf('export function FailedLine'),
);

describe('a sending message opens Who it reached so far (sc-3966, pm #194396)', () => {
  it('puts Sending… under the newest message, counting 38 of 96 so far', () => {
    const m = startOf('sending', false);
    const draft = m.draft;

    expect(draft?.step).toBe('sending');
    if (draft == null) return;
    expect(linesUnder(draft, true)).toContainEqual({ kind: 'sending' });
    expect(sendingReach(m, draft)).toEqual({ soFar: 38, of: 96 });
  });

  it("opens the draft's Who it reached, titled with the count so far", () => {
    const m = reduce(startOf('sending', false), {
      type: 'open',
      open: { kind: 'reached', of: 'draft' },
    });

    expect(reachViewOf(m, 'draft').title).toBe('Reached 38 of 96 so far');
  });

  it('hands Sending… under the newest message its Who it reached press', () => {
    expect(
      conversation,
      'Without onWho the app’s ?state=sending loses Who it reached and nothing goes red (qa5, #193797 on sc-3978).',
    ).toMatch(/<SendingLine[\s\S]*?\{\.\.\.\(last \? \{ onWho: talk\.onWhoSent \} : \{\}\)\}/u);
    expect(read('MessagesScreen.tsx')).toMatch(
      /onWhoSent: \(\) => dispatch\(\{ type: 'open', open: \{ kind: 'reached', of: 'draft' \} \}\)/u,
    );
  });

  it('draws Who it reached under Sending…, at the right, whenever it is given the press', () => {
    expect(
      sendingLine,
      'TextAction sets alignSelf flex-start, so without its own View it leaves the right edge, as Receipt’s does (sc-31370).',
    ).toMatch(
      /\{onWho != null && \(\s*<View>\s*<TextAction\s+label=\{W\.whoItReached\}[\s\S]*?onPress=\{onWho\}\s+testID="messages\.who"\s*\/>\s*<\/View>/u,
    );
  });
});

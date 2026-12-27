import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const screen = readFileSync(join('src', 'demo', 'messages', 'MessagesScreen.tsx'), 'utf8');
const composers = readFileSync(join('src', 'demo', 'messages', 'Composers.tsx'), 'utf8');
const conversation = readFileSync(join('src', 'demo', 'messages', 'Conversation.tsx'), 'utf8');

describe("with the keys up on a phone the answer's lines scroll with the transcript (sc-190829)", () => {
  it('moves them only on a phone held upright with the keys up, and not in the one scroll', () => {
    expect(screen).toContain(
      'const linesInStream = keysUp && !onePage && parts.footLines != null;',
    );
    expect(screen).toContain('{linesInStream && (');
    expect(screen).toContain('<AnswerLinesInStream.Provider value={linesInStream}>');
  });

  it('keeps the field and Send in the foot, where they were, so the keys stay up', () => {
    expect(composers).toContain(
      '{closed ? <WhyNot words={reason} /> : inStream ? null : <AnswerLines {...lines} />}',
    );
    expect(composers.indexOf('inStream ? null')).toBeLessThan(
      composers.indexOf('testID="messages.answer"'),
    );
  });

  it('keeps the keys up through a drag on the transcript, upright, as the product does (#195553)', () => {
    const page = screen.slice(screen.indexOf('ref={page}'));
    expect(page.slice(0, page.indexOf('>\n'))).toContain(
      'disableScrollViewPanResponder={!onePage}',
    );
  });

  it('gives a guest conversation the same lines its answer box draws', () => {
    expect(conversation).toContain(
      'footLines: stop.manage && talk.closed == null ? <AnswerLines {...lines} /> : undefined,',
    );
    expect(conversation).toMatch(/<AnswerBox\s+\{\.\.\.lines\}/u);
  });
});

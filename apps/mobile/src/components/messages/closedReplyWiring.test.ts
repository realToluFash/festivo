import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const composer = readFileSync(join(import.meta.dirname, 'ReplyComposer.tsx'), 'utf8');

describe('a guest reply on a Draft or long-finished event', () => {
  it('shows the closed reason and gates the entire page and delivery hint', () => {
    expect(composer).toContain('{closed != null && <WhyNot words={closed} />}');
    expect(composer).toMatch(
      /\{closed == null && \(\s+<View style=\{styles\.line\}>\s+<MessageGlyph name="page"[^\n]+\n\s+<View style=\{styles\.grow\}>\s+<Text[^>]+>\s+\{line\}\s+<\/Text>\s+\{channel == null && \(\s+<Text[^>]+>\s+\{t\('eventMessages\.noNoticeChannel'\)\}/u,
    );
  });

  it('gives the disabled answer field an accessible name that includes the reason', () => {
    const field = composer.match(/<TextField\b[\s\S]*?\/>/u)?.[0];
    expect(field).toContain('testID="messages.answer"');
    expect(field).toContain(
      'accessibilityLabel={closed == null ? answerLabel : `${answerLabel}, ${closed}`}',
    );
    expect(field).toContain('accessibilityState={{ disabled: closed != null }}');
    expect(field).toContain('editable={closed == null && !sending}');
  });
});

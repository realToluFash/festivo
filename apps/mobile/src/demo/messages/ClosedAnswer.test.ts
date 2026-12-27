import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const composers = readFileSync(join('src', 'demo', 'messages', 'Composers.tsx'), 'utf8');
const conversation = readFileSync(join('src', 'demo', 'messages', 'Conversation.tsx'), 'utf8');

describe('a closed event’s answer gives its reason and no page or delivery hint (sc-3976, pm 19 Dec)', () => {
  it('puts sc-3942’s reason where the answer line, its cost and its notices were', () => {
    expect(composers).toMatch(
      /\{closed \? <WhyNot words=\{reason\} \/> : inStream \? null : <AnswerLines \{\.\.\.lines\} \/>\}/u,
    );
    expect(composers).toMatch(/: AnswerLinesProps\) \{\s+return \(\s+<>\s+\{notice\.closed\}/u);
  });

  it('reads the reason with the disabled field', () => {
    expect(composers).toMatch(
      /accessibilityLabel=\{closed \? `\$\{W\.writeYourAnswer\}, \$\{reason\}` : W\.writeYourAnswer\}/u,
    );
    expect(composers).toMatch(/editable=\{!closed\}/u);
  });

  it('drops the SMS line that promises a page post and a text', () => {
    expect(conversation).toMatch(/key === 'kwame' && kase == null && talk\.closed == null/u);
  });
});

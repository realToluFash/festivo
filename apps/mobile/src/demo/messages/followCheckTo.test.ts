import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const source = readFileSync(join('src', 'demo', 'messages', 'Conversation.tsx'), 'utf8');
const many = source.slice(
  source.indexOf('function manyParts('),
  source.indexOf('export function partsOf('),
);

describe('a follow-up’s send check keeps its To line on a phone, whatever it follows (sc-199878, qa3 #200522)', () => {
  it('hands the check’s line to the header of a sent message, a sent change and the invitation', () => {
    expect(many.match(/\bline:\s+own\?\.writing === true\s+\? own\.line\s+:/gu)).toHaveLength(3);
    expect(many).not.toMatch(/\bline:\s+own\?\.writing === true\s+\? undefined/u);
  });

  it('builds that line from the locked audience and the channels, on a phone only', () => {
    expect(source).toContain('say.toGroup(locked ? followChip(draft) : draftChip(draft))');
    expect(source).toContain(
      'line: talk.wide ? undefined : `${toWord} · ${toldBy(draft.channels, talk.locale)}`',
    );
  });
});

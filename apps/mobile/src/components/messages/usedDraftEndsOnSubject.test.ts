import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const messages = readFileSync(join('src', 'components', 'messages', 'EventMessages.tsx'), 'utf8');
const between = (from: string, to: string) => {
  const start = messages.indexOf(from);
  const end = messages.indexOf(to, start);
  expect(start).toBeGreaterThan(-1);
  expect(end).toBeGreaterThan(start);
  return messages.slice(start, end);
};

describe('A draft used beside the panel ends on Subject (sc-3994, lead’s #4911863530)', () => {
  it('makes the arrival effect stand down before it starts its own move', () => {
    const arrival = between(
      "if (arrived === '' || focusPushedHeading) return undefined;",
      'clearTimeout(later);',
    );
    const standsDown = arrival.indexOf('if (subjectPending.current)');
    expect(standsDown).toBeGreaterThan(-1);
    expect(standsDown).toBeLessThan(arrival.indexOf('setTimeout('));
  });

  it('marks the draft pending and moves only the screen reader to Subject', () => {
    const move = between('const toSubject = () => {', '\n  };');
    expect(move).toContain('subjectPending.current = true;');
    expect(move).toContain('moveScreenReaderFocus(subjectRef.current);');
  });

  it('has Use it in Messages and Undo both go through it, raising no keyboard', () => {
    const fill = between('const fill = (filled: Composed', 'const fillFrom = ');
    const undo = between('undo: () => {', '}),');
    for (const part of [fill, undo]) {
      expect(part).toContain('if (beside) toSubject();');
      expect(part).not.toContain('subjectRef.current?.focus()');
    }
    expect(messages).not.toContain('subjectRef.current?.focus()');
  });
});

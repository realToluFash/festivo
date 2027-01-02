import { describe, expect, it } from 'vitest';

import { boardsOpen } from './gate.ts';

describe('the drawn screens', () => {
  it('open in a development bundle', () => {
    expect(boardsOpen(true, undefined)).toBe(true);
  });

  it.each(['development', 'qa', 'phone'])('open in a %s build', (environment) => {
    expect(boardsOpen(false, environment)).toBe(true);
  });

  it.each(['production', 'staging', '', undefined])('stay shut in "%s"', (environment) => {
    expect(boardsOpen(false, environment)).toBe(false);
  });
});

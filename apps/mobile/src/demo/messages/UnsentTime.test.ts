import { describe, expect, it } from 'vitest';

import { type Step, draftRowTime, sampleDraft } from './MessagesModel.ts';
import { NOW } from './MessagesSample.ts';

describe('An unsent New message has no time on its row (sc-160355)', () => {
  it.each<Step>(['write', 'preview', 'check'])('shows none at %s', (step) => {
    expect(draftRowTime(sampleDraft(step))).toBe('');
  });

  it('shows the time once the countdown starts', () => {
    expect(draftRowTime(sampleDraft('countdown'))).toBe(NOW);
  });
});

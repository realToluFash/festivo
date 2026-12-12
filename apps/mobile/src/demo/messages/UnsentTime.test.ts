import { describe, expect, it } from 'vitest';

import { type Step, sampleDraft, unsent } from './MessagesModel.ts';

describe('An unsent New message has no time on its row (sc-160355)', () => {
  it.each<Step>(['write', 'preview', 'check'])('has none at %s', (step) => {
    expect(unsent(sampleDraft(step))).toBe(true);
  });

  it.each<Step>(['countdown', 'sending', 'sent', 'failed', 'scheduled', 'cancelled'])(
    'keeps its time at %s',
    (step) => {
      expect(unsent(sampleDraft(step))).toBe(false);
    },
  );
});

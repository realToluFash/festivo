import { createInstance } from 'i18next';
import { beforeAll, describe, expect, it, vi } from 'vitest';

import en from '../../i18n/locales/en.json';
import { conversationBadge } from './useConversationBadge.ts';

vi.mock('../../api.ts', () => ({ api: {} }));
vi.mock('../../followTopic.ts', () => ({ followReadingAgain: vi.fn() }));

const i18n = createInstance();

beforeAll(async () => {
  await i18n.init({ lng: 'en', resources: { en: { translation: en } } });
});

describe('Messages conversation badge', () => {
  it.each([
    {
      waiting: 3,
      notMatched: 1,
      count: 4,
      words: '3 waiting · 1 not matched',
      name: 'Messages, 3 waiting, 1 not matched',
    },
    { waiting: 3, notMatched: 0, count: 3, words: '3 waiting', name: 'Messages, 3 waiting' },
    {
      waiting: 0,
      notMatched: 1,
      count: 1,
      words: '1 not matched',
      name: 'Messages, 1 not matched',
    },
  ])(
    'names the conversation counts for $waiting waiting and $notMatched not matched',
    ({ waiting, notMatched, count, words, name }) => {
      expect(conversationBadge({ waiting, notMatched }, i18n.t)).toEqual({ count, words, name });
    },
  );

  it('omits the badge when both counts are zero', () => {
    expect(conversationBadge({ waiting: 0, notMatched: 0 }, i18n.t)).toBeNull();
  });
});

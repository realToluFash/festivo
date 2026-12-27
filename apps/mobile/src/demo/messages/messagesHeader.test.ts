import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { createInstance } from 'i18next';
import { beforeAll, describe, expect, it } from 'vitest';

import en from '../../i18n/locales/en.json';
import es from '../../i18n/locales/es.json';
import fr from '../../i18n/locales/fr.json';
import pt from '../../i18n/locales/pt.json';
import { messagesStart } from '../events/messagesReturn.ts';
import { startOf } from './MessagesModel.ts';
import { W } from './MessagesWords.ts';
import { headerWordsOf, messagesHeaderIn } from './messagesHeader.ts';

const i18n = createInstance();

beforeAll(async () => {
  await i18n.init({
    resources: {
      en: { translation: en },
      es: { translation: es },
      fr: { translation: fr },
      pt: { translation: pt },
    },
    lng: 'en',
    interpolation: { escapeValue: false },
  });
});

const headerAt = (lang: string | undefined, state: 'inUse' | 'titleFr' | 'closedDraft') => {
  const own = startOf(state, true);
  const headerIn = messagesHeaderIn(own.titleIn, messagesStart('messages', lang)!.titleIn);
  const closed = own.closed == null ? null : W.closedDraft;

  return headerWordsOf(headerIn, closed, own.closed, i18n.getFixedT(headerIn));
};

describe('Messages’ title row in the frame’s language (sc-190507)', () => {
  it.each([
    [undefined, 'Messages', 'New'],
    ['es', 'Mensajes', 'Nuevo'],
    ['fr', 'Messages', 'Nouveau'],
    ['pt', 'Mensagens', 'Nova'],
  ])('with ?lang=%s is titled %s and New reads %s', (lang, heading, newWord) => {
    expect(headerAt(lang, 'inUse')).toEqual({ heading, newWord, why: null });
  });

  it('keeps its own French states French under an English frame', () => {
    expect(headerAt(undefined, 'titleFr')).toMatchObject({ newWord: 'Nouveau' });
  });

  it.each([
    [undefined, W.closedDraft],
    ['es', es.eventMessages.closedDraft],
    ['fr', fr.eventMessages.closedDraft],
    ['pt', pt.eventMessages.closedDraft],
  ])('with ?lang=%s says why New is off in that language', (lang, why) => {
    expect(headerAt(lang, 'closedDraft').why).toBe(why);
  });

  it('is what the title row draws', () => {
    expect(readFileSync(join(import.meta.dirname, 'MessagesList.tsx'), 'utf8')).toMatch(
      /messagesHeaderIn\(m\.titleIn, useAssistant\(\)\?\.titleIn \?\? 'en'\)[^]*?headerWordsOf\(headerIn, closed, m\.closed, i18n\.getFixedT\(headerIn\)\)/u,
    );
  });
});

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { MESSAGES_RETURN_BOARDS, messagesStart } from './messagesReturn.ts';
import { TAB_ROOT_BOARDS } from './rootBack.ts';

const read = (...path: string[]) => readFileSync(join(import.meta.dirname, ...path), 'utf8');

describe('back from a Messages conversation (sc-190507)', () => {
  it('heads Messages with Assistant closed and the opener’s ‹, in English', () => {
    expect(messagesStart('messages', undefined)).toMatchObject({
      area: 'messages',
      open: false,
      titleIn: 'en',
      tabBack: 'opener',
    });
  });

  it.each(['es', 'fr', 'pt'])('puts the frame in %s with ?lang=', (lang) => {
    expect(messagesStart('messages', lang)).toMatchObject({ titleIn: lang, tabBack: 'opener' });
  });

  it.each(['guests', 'staff', 'overview', null] as const)('lends nothing to %s', (area) => {
    expect(messagesStart(area, 'fr')).toBeNull();
  });

  it('is what the event route wraps Messages in', () => {
    expect(read('Route.tsx')).toMatch(
      /const inMessages = messagesStart\(area, params\.lang\);[^]*?<AssistantProvider start=\{inMessages\}>\{page\}<\/AssistantProvider>/u,
    );
  });

  it('lays a phone’s conversation over the event’s frame, so the header under it stays settled', () => {
    const phone = read('..', 'messages', 'MessagesScreen.tsx').match(
      /\n {2}if \(phone\)\n {4}return \(\n {6}<EventFrame[^]*?\n {4}\);\n/u,
    )?.[0];

    expect(phone).toMatch(/overlay=\{\s*<>\s*\{m\.open != null && [^]*?<Pushed\s/u);
    expect(phone).toMatch(/<PhoneConversation\s/u);
    expect(phone).toMatch(/back=\{phonePage === false \? null : messagesBack\}/u);
  });

  it('has ‹ and the bell heard in the frame’s language', () => {
    const frame = read('EventFrame.tsx');

    expect(frame).toMatch(
      /<I18nextProvider i18n=\{frameI18n\}>\s*<NameOrBack\s+key=[^]*?place=\{behind\.name\}/u,
    );
    expect(frame).toMatch(/const bell = \(\s*<I18nextProvider i18n=\{frameI18n\}>\s*<Bell\s/u);
  });

  it('lists the return from Events in English and French, and Today’s in French, among the story’s boards', () => {
    expect(MESSAGES_RETURN_BOARDS.map(({ href }) => href)).toEqual([
      '/demo/events/evt-wed-4?from=events&area=messages',
      '/demo/events/evt-wed-4?from=events&area=messages&lang=fr',
      '/demo/events/evt-wed-4?from=today&area=messages&lang=fr',
    ]);
    expect(TAB_ROOT_BOARDS).toEqual(expect.arrayContaining([...MESSAGES_RETURN_BOARDS]));
  });
});

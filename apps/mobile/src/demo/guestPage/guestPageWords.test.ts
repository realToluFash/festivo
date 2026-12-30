import { readFileSync } from 'node:fs';

import type { GuestDetails } from '@soirely/api-client';
import { formatWallDay } from '@soirely/domain';
import { describe, expect, it } from 'vitest';

import { LANGUAGES, type Language } from '../addingGuests/addingGuestsWords.ts';
import { named } from '../guestList/guestListSample.ts';
import { type Stands, agreed, linkSent, menuOf, recorded, relinked } from './guestPageRules.ts';
import {
  BISI,
  CAMILLE,
  CONVERSATIONS,
  EMEKA,
  FOLASADE,
  HOST,
  INES,
  LISTED,
  REPLY_BY,
  SOPHIE,
  TODAY,
  ZONE,
  detailsOf,
  repliedByPhone,
} from './guestPageSample.ts';
import { STARTS } from './guestPageStates.ts';
import {
  STORY_WORDS,
  contactRows,
  conversationWords,
  heldLine,
  invitationWords,
  linkKeptWords,
  linkReplacedWords,
  needsRows,
  replyRows,
  speechIn,
  standingWords,
  story,
  unmarkFailureWords,
  whoRows,
} from './guestPageWords.ts';

const NB = '\u00a0';
const guest = (name: string): GuestDetails => {
  const listed = named(name, LISTED);
  if (listed == null) throw new Error(`${name} is not on the list`);

  return detailsOf(listed);
};
const LIVE: Stands = {
  manages: true,
  messages: true,
  seats: true,
  phase: 'live',
  replyBy: REPLY_BY,
  closedOn: null,
};
const EN = speechIn('en');
const inEach = (say: (language: Language) => string) => LANGUAGES.map(say);
const read = (rows: readonly { label: string; value: string; help?: string }[]) =>
  rows.map((row) => [row.label, row.value, ...(row.help == null ? [] : [row.help])]);

describe('the words of the guest’s page', () => {
  it.each(LANGUAGES)('lets the sidebar beside a page in %s ask for its words in English', (at) => {
    const frame = speechIn(at).i18n.cloneInstance({ lng: 'en', initAsync: false });

    expect(frame.t('invitations.count', { count: 2 })).toBe('2 invitations');
    expect(frame.t('todayScreen.tab.settings')).toBe('Settings');
  });

  it('has every string in all four languages, with the same values to fill', () => {
    const slots = (words: string) => (words.match(/\{\{\w+\}\}/gu) ?? []).sort();

    for (const language of LANGUAGES) {
      expect(Object.keys(STORY_WORDS[language])).toEqual(Object.keys(STORY_WORDS.en));
      for (const [key, words] of Object.entries(STORY_WORDS[language]))
        expect(slots(words), `${language} ${key}`).toEqual(
          slots(STORY_WORDS.en[key as keyof typeof STORY_WORDS.en]),
        );
    }
  });

  it('has the headings, the invitation’s date and its source as sc-202234 settled them', () => {
    const settled = (language: Language) => {
      const speech = speechIn(language);
      const { t } = speech;
      const [invited] = invitationWords(speech, guest(INES), LIVE, ZONE).rows;

      return [
        story(t, 'contactHeading'),
        story(t, 'detailsHeading'),
        invited?.label,
        invited?.value.split(' · ')[1],
      ].join(' | ');
    };

    expect(inEach(settled)).toEqual([
      'Contact | Guest details | Invited | via a Soirely message',
      'Contacto | Datos personales | Fecha de invitación | por mensaje de Soirely',
      'Coordonnées | Profil | Date d’invitation | par message de Soirely',
      'Contactos | Dados do convidado | Data do convite | por mensagem da Soirely',
    ]);
  });

  it('has the API’s own line for the message that sends a new link', () => {
    for (const language of LANGUAGES) {
      const api = JSON.parse(
        readFileSync(
          new URL(
            `../../../../../services/api/translations/messages+intl-icu.${language}.json`,
            import.meta.url,
          ),
          'utf8',
        ),
      ) as Record<string, string>;

      expect(STORY_WORDS[language].newLink).toBe(
        api['change_notice.line.link']?.replace('{event}', '{{event}}'),
      );
    }
  });

  it('reads as the boards do for Inês Duarte', () => {
    const ines = guest(INES);

    expect(needsRows(EN.t, ines)).toEqual({
      allergies: ['Sesame'],
      rows: [{ key: 'diet', label: 'Diet', value: 'Vegetarian' }],
    });
    expect(read(contactRows(EN, ines, ZONE))).toEqual([
      ['Email address', 'ines.duarte@example.com'],
      ['Mobile number', '+44 20 7946 0456'],
      ['WhatsApp', 'Agreed to WhatsApp', 'On 12 Oct.'],
      ['Language', 'Português', 'They chose Português on their page, and that wins.'],
    ]);
    expect(read(whoRows(EN, ines, true, ZONE))).toEqual([
      ['Greet as', 'Inês'],
      ['Group', 'Work'],
      ['Added', '3 Oct by Folake Adeyemi'],
    ]);
    expect(read(invitationWords(EN, ines, LIVE, ZONE).rows)).toEqual([
      ['Invited', '10 Oct · via a Soirely message'],
    ]);
    expect(read(replyRows(EN, ines, LIVE, ZONE))).toEqual([
      ['Guest replied', '12 Oct · from the email link'],
      ['Reply confirmation email', 'Delivered · 12 Oct, 14:05'],
    ]);
    const conversation = CONVERSATIONS[INES];
    expect(conversation != null && conversationWords(EN.t, conversation)).toEqual({
      value: '2 messages',
      help: 'Is there parking at the venue? · WhatsApp · Waiting',
    });
  });

  it('says None, Not set and Full name where nothing is recorded', () => {
    const bisi = guest(BISI);

    expect(needsRows(EN.t, bisi)).toEqual({ allergies: [], rows: [] });
    expect(read(contactRows(EN, bisi, ZONE))).toEqual([
      ['Email address', 'None'],
      ['Mobile number', 'None'],
      [
        'Language',
        'Not set',
        'Their browser’s language, or English when Soirely does not offer it.',
      ],
    ]);
    expect(read(whoRows(EN, bisi, true, ZONE))).toEqual([
      ['Greet as', 'Full name'],
      ['Group', 'No group'],
      ['Added', '20 Oct by Folake Adeyemi'],
    ]);
    expect(read(invitationWords(EN, bisi, LIVE, ZONE).rows)).toEqual([
      [
        'Not yet invited',
        '',
        'Copying their link does not mark them. Mark them once you have sent it.',
      ],
    ]);
  });

  it('says how a guest agreed to WhatsApp, or has not', () => {
    const [, , asked] = contactRows(EN, guest(EMEKA), ZONE);
    const [, , inPerson] = contactRows(EN, guest(SOPHIE), ZONE);
    const [, , byPhone] = contactRows(EN, agreed(guest(EMEKA), 'byPhone', HOST, TODAY), ZONE);

    expect(asked?.value).toBe('Has not agreed to WhatsApp');
    expect([inPerson?.value, inPerson?.help]).toEqual([
      'Agreed to WhatsApp',
      'In person, recorded by Folake Adeyemi on 14 Oct.',
    ]);
    expect(byPhone?.help).toBe(
      'Agreed to WhatsApp by phone, recorded by Folake Adeyemi on 24 Oct.',
    );
  });

  it('says who has unsubscribed, once', () => {
    expect(contactRows(EN, guest(SOPHIE), ZONE)[0]?.help).toBe(
      'Unsubscribed from email on 16 Oct. Only the guest can change this.',
    );
  });

  it('says each reply its own way', () => {
    const first = (one: GuestDetails) => read(replyRows(EN, one, LIVE, ZONE))[0];
    const asked = guest(FOLASADE);

    expect(read(replyRows(EN, repliedByPhone(guest(INES)), LIVE, ZONE))).toEqual([
      ['Reply recorded', '12 Oct · by Folake Adeyemi, by phone'],
      ['Reply confirmation email', 'Delivered · 12 Oct, 16:20'],
    ]);
    expect(first(asked)).toEqual(['Asked to reply by', 'Wed 4 Nov']);
    expect(first({ ...asked, askAgain: { kind: 'will', on: '2026-11-01' } })).toEqual([
      'Next reply request',
      'Sun 1 Nov',
    ]);
    expect(first(guest(CAMILLE))).toEqual(['Guest replied', '11 Oct · from the WhatsApp button']);
    expect(first(guest(EMEKA))).toBeUndefined();
  });

  it('says a guest was asked again, or will not be, in the app’s words', () => {
    const first = (language: Language, askAgain: NonNullable<GuestDetails['askAgain']>) =>
      replyRows(speechIn(language), { ...guest(FOLASADE), askAgain }, LIVE, ZONE)[0]?.label;

    expect(first('en', { kind: 'asked', on: '2026-10-23' })).toBe('Asked again Fri 23 Oct');
    expect(inEach((language) => first(language, { kind: 'wont' }) ?? '')).toEqual([
      'Won’t be asked again',
      'No se le volverá a preguntar',
      'Pas de nouvelle demande',
      'Não voltará a receber a pergunta',
    ]);
  });

  it.each([
    { kind: 'will', on: '2026-11-01' },
    { kind: 'asked', on: '2026-10-23' },
    { kind: 'wont' },
  ] as const)(
    'says a WhatsApp Not sure yet is theirs, before when they are asked again: $kind',
    (askAgain) => {
      const told: GuestDetails = {
        ...guest(FOLASADE),
        whatsAppReplySource: 'whatsAppButton',
        askAgain,
      };

      expect(told.reply).toBe('maybe');
      expect(read(replyRows(EN, told, LIVE, ZONE))).toEqual([
        ['Guest replied', '12 Oct · from the WhatsApp button'],
      ]);
    },
  );

  it('says why a confirmation email was not delivered, under its state', () => {
    const { told } = STARTS['email-not-delivered'];
    const row = replyRows(EN, told(guest(INES)), LIVE, ZONE)[1];

    expect(row?.value).toBe('Bounced · 12 Oct, 14:05');
    expect(row?.help).toBe('The inbox is full (5.2.2)');
  });

  it('says a household answered as one, after the reply', () => {
    expect(read(replyRows(EN, guest(SOPHIE), LIVE, ZONE))).toEqual([
      ['Guest replied', '13 Oct · from the email link'],
      ['Answered as a household', ''],
    ]);
  });

  it('says a link was replaced, that the old one no longer works, and whether the new one was sent', () => {
    const replaced = relinked(guest(INES), TODAY);
    const row = (one: GuestDetails) => read(invitationWords(EN, one, LIVE, ZONE).rows)[1];

    expect(row(replaced)).toEqual([
      'Link replaced',
      '24 Oct',
      'The old link no longer works. Soirely has not sent the new link yet.',
    ]);
    expect(row(linkSent(replaced))?.[2]).toBe(
      `The old link no longer works. ${EN.t('guestList.linkReplacementNotice.pending')}`,
    );
  });

  it('says after Not now that nobody has the new link, for as long as that is so', () => {
    const { linkReplacement } = relinked(guest(INES), TODAY);
    const left = (language: Language) => linkReplacedWords(speechIn(language).t, linkReplacement);

    expect(left('en')).toEqual({
      title: 'Link replaced',
      line: 'Soirely has not sent the new link yet.',
    });
    expect(left('es')).toEqual({
      title: 'Enlace sustituido',
      line: 'Soirely aún no ha enviado el nuevo enlace.',
    });
    expect(left('fr')).toEqual({
      title: 'Lien remplacé',
      line: 'Soirely n’a pas encore envoyé le nouveau lien.',
    });
    expect(left('pt')).toEqual({
      title: 'Ligação substituída',
      line: 'A Soirely ainda não enviou a nova ligação.',
    });
    expect(linkReplacedWords(EN.t, linkSent(relinked(guest(INES), TODAY)).linkReplacement)).toEqual(
      { title: 'Link replaced' },
    );
  });

  it('says the old link still works, and where Replace link is while it can be pressed', () => {
    const kept = (way: Parameters<typeof linkKeptWords>[1]) =>
      LANGUAGES.map((language) => linkKeptWords(speechIn(language).t, way));
    const STATUS = [
      'Link not replaced. The old link still works.',
      'El enlace no se ha sustituido. El anterior sigue funcionando.',
      'Le lien n’a pas été remplacé. L’ancien fonctionne toujours.',
      'Não foi possível substituir a ligação. A anterior continua a funcionar.',
    ];
    const whole = (ways: readonly string[]) => ways.map((way, at) => `${STATUS[at]} ${way}`);
    const MENU = [
      'In ‘Actions for this guest’ (…), choose ‘Replace link…’.',
      'En «Acciones para esta persona invitada» (…), elija «Sustituir enlace…».',
      `Dans «${NB}Actions pour cette personne invitée${NB}» (…), choisissez «${NB}Remplacer le lien…${NB}».`,
      'Em «Ações para este convidado» (…), escolha «Substituir ligação…».',
    ];
    const PANE = [
      'In the guest’s ‘Actions’, choose ‘Replace link…’.',
      'En «Acciones» de su ficha, elija «Sustituir enlace…».',
      `Dans «${NB}Actions${NB}» sur sa fiche, choisissez «${NB}Remplacer le lien…${NB}».`,
      'Em «Ações» na ficha, escolha «Substituir ligação…».',
    ];

    expect(kept(null).map(({ title, aloud }) => [title, aloud])).toEqual(
      STATUS.map((words) => [words, words]),
    );
    expect(kept('menu').map(({ title }) => title)).toEqual(whole(MENU));
    expect(kept('menu').map(({ aloud }) => aloud)).toEqual(
      whole(MENU.map((words) => words.replace(' (…)', ''))),
    );
    expect(kept('pane').map(({ title }) => title)).toEqual(whole(PANE));
    expect(kept('pane').map(({ aloud }) => aloud)).toEqual(whole(PANE));
  });

  it('labels a note for one guest by name, and says where it is shown', () => {
    expect(
      LANGUAGES.map((language) => story(speechIn(language).t, 'noteFor', { name: INES })),
    ).toEqual([
      'Note for Inês Duarte',
      'Nota para Inês Duarte',
      'Mot pour Inês Duarte',
      'Nota para Inês Duarte',
    ]);
    expect(story(EN.t, 'noteHelp')).toBe(
      'Shown on their page, in Messages. Never sent by email, text or WhatsApp.',
    );
    expect(story(EN.t, 'ownLanguage')).toBe(
      'The guest receives this message in their own language.',
    );
    expect(story(EN.t, 'notReplacedOffline')).toBe(
      'Link not replaced. The old link still works. Replace it when you are back online.',
    );
  });

  it('says how a guest came to be invited', () => {
    const told = recorded(
      guest(BISI),
      { answer: 'maybe', how: 'inPerson', companions: new Set(), holder: true },
      HOST,
      TODAY,
    );

    expect(read(invitationWords(EN, guest(EMEKA), LIVE, ZONE).rows)[0]?.[1]).toBe(
      '9 Oct · by Folake Adeyemi, WhatsApp',
    );
    expect(read(invitationWords(EN, told, LIVE, ZONE).rows)[0]?.[1]).toBe(
      '24 Oct · when they replied',
    );
  });

  it('says why nobody can be invited here', () => {
    const note = (stands: Stands) => invitationWords(EN, guest(EMEKA), stands, ZONE).note;

    expect(note(LIVE)).toBeNull();
    expect(note({ ...LIVE, phase: 'paused' })).toBe(
      'Guests can’t be invited while this event is paused.',
    );
    expect(note({ ...LIVE, manages: false })).toContain('You can see names, replies');
  });

  it('says when replies closed, and what reopening them lets this guest do', () => {
    const day = formatWallDay(REPLY_BY, 'en-GB', true);
    const closed = (fix: 'reopenFirst' | 'reopenChange' | 'record' | null) =>
      standingWords(EN, { kind: 'closed', on: REPLY_BY, fix }, EMEKA, ZONE).title;

    expect(closed('reopenFirst')).toBe(
      `Replies closed on ${day}. Reopen replies to let this guest reply for the first time.`,
    );
    expect(closed('reopenChange')).toBe(
      `Replies closed on ${day}. Reopen replies to let this guest change their reply.`,
    );
    expect(closed(null)).toBe(`Replies closed on ${day}.`);
    expect(closed('record')).toBe(`Replies closed on ${day}.`);
    expect(
      standingWords(EN, { kind: 'reopened', by: HOST, at: '2026-11-05T09:41:00Z' }, EMEKA, ZONE)
        .title,
    ).toBe('Reply reopened by Folake Adeyemi, 5\u00a0Nov. They can answer until the event starts.');
  });

  it('names the menu’s own row in the way to try again', () => {
    const can = menuOf(guest(EMEKA), LIVE);

    expect(inEach((language) => unmarkFailureWords(speechIn(language).t, can))).toEqual([
      'The guest is still marked as invited. Select ‘Mark as not invited’ again.',
      'La persona sigue figurando como invitada. Vuelva a seleccionar «Anular registro».',
      `Cette personne figure toujours parmi les invités. Sélectionnez à nouveau «${NB}Annuler l’enregistrement${NB}».`,
      'O convite continua registado. Volte a selecionar «Anular registo».',
    ]);
    expect(unmarkFailureWords(EN.t, menuOf(guest(INES), LIVE))).toBe(
      'The guest is still marked as invited.',
    );
  });

  it('makes a sentence of what the app says after a dot', () => {
    expect(inEach((language) => heldLine(speechIn(language).t))).toEqual([
      'Comes only if their host accepts.',
      'Solo viene si se acepta la invitación.',
      'Ne vient que si l’invitation est acceptée.',
      'Só vem se o convite for aceite.',
    ]);
  });
});

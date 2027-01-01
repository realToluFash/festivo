import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { LANGUAGES, type Language } from '../writeToGuests/writeWords.ts';
import {
  channelsSaid,
  estimateWords,
  landedSaid,
  nextWords,
  noticeWords,
  previewSaid,
  questionTitle,
  reachWords,
  rulesWords,
  savedWords,
  sentWords,
  staysWords,
  summaryWords,
  switchSaid,
  timingWords,
  troubleWords,
  unsavedWords,
  waitingWords,
  warningWords,
  whenItGoes,
} from './automaticLines.ts';
import { warningsOf } from './automaticPaid.ts';
import { MESSAGES, type Timing } from './automaticRules.ts';
import { BASE } from './automaticSample.ts';
import { STARTS } from './automaticStates.ts';
import { STORY_WORDS, type Speech, speechIn, story } from './automaticWords.ts';

const NB = '\u00a0';
const inEach = (say: (speech: Speech) => string) => LANGUAGES.map((one) => say(speechIn(one)));
const TIMINGS: readonly Timing[] = [
  'replies7',
  'follow3',
  'replies1',
  'follow14',
  'meals7',
  'meals1',
  'requested',
  'dayBefore',
];
const DAY = '2026-11-01';

describe('the host’s words', () => {
  it.each(LANGUAGES)('lets the frame round a page in %s ask for its words in English', (at) => {
    const frame = speechIn(at).i18n.cloneInstance({ lng: 'en', initAsync: false });

    expect(frame.t('invitations.count', { count: 2 })).toBe('2 invitations');
    expect(frame.t('automatic.waiting', { count: 61 })).toBe('61 sends waiting');
  });

  it('has every string in all four languages', () => {
    const base = (language: Language) =>
      [
        ...new Set(Object.keys(STORY_WORDS[language]).map((key) => key.replace(/_\w+$/u, ''))),
      ].sort();

    for (const language of LANGUAGES) expect(base(language)).toEqual(base('en'));
  });

  it.each(LANGUAGES)('says every line in words in %s, never a key', (language) => {
    const speech = speechIn(language);
    const { t } = speech;
    const send = { day: DAY, count: 9 };
    const [warning] = warningsOf(STARTS['few-credits']().setup);
    const said = [
      ...TIMINGS.flatMap((one) => Object.values(timingWords(speech, one))),
      ...[0, 1, 61].map((count) => waitingWords(t, count)),
      ...(['next', 'requested', 'short'] as const).map((kind) =>
        summaryWords(speech, { kind, ...send }),
      ),
      summaryWords(speech, { kind: 'sent', day: DAY, reached: 65, total: 66 }),
      nextWords(speech, { ...send, count: 0 }),
      savedWords(speech, send),
      sentWords(speech, { day: DAY, reached: 65, total: 66 }),
      reachWords(t, { day: DAY, reached: 65, total: 66 }),
      ...(warning == null ? [] : Object.values(warningWords(speech, warning))),
      ...(['loading', 'unavailable'] as const).map((state) => estimateWords(t, { state })),
      estimateWords(t, { state: 'calculated', credits: 21 }),
      ...(['notSaved', 'notAllowed', 'eventState'] as const).map((one) => troubleWords(t, one)),
      ...MESSAGES.flatMap((one) => [
        questionTitle(t, one),
        staysWords(t, one),
        rulesWords(t, one),
        ...whenItGoes(speech, BASE, one),
        ...whenItGoes(speech, { ...BASE, replyBy: null }, one),
        previewSaid(t, one),
        channelsSaid(t, one, 63),
      ]),
    ];

    expect(said).not.toContain(null);
    for (const line of said) {
      expect(line).not.toMatch(/\{\{|undefined|\b(automatic|send|eventMessages|briefing)\./u);
      expect(line).not.toMatch(/\.\.(?!\.)/u);
    }
  });

  it('counts what waits, and says so at none', () => {
    expect([0, 1, 61].map((count) => waitingWords(speechIn('en').t, count))).toEqual([
      'No sends waiting',
      '1 send waiting',
      '61 sends waiting',
    ]);
    expect(waitingWords(speechIn('es').t, 1_000_000)).toMatch(/ de envíos pendientes$/u);
  });

  it('gives the day it was sent alone, and who it reached beside who it was for', () => {
    const reach = { day: '2026-11-04', reached: 65, total: 66 };

    expect(inEach((speech) => sentWords(speech, reach))).toEqual([
      'Sent on Wed 4 Nov',
      'Enviado el mié, 4 nov',
      'Envoyé le mer. 4 nov.',
      'Enviado em quarta, 4/11',
    ]);
    expect(sentWords(speechIn('en'), { ...reach, reached: 66 })).toBe('Sent on Wed 4 Nov');
    expect(summaryWords(speechIn('en'), { kind: 'sent', ...reach })).toBe('Sent on Wed 4 Nov');
    expect(reachWords(speechIn('en').t, reach)).toBe('Reached 65 of 66');
  });

  it('names a requested follow-up with its count and day', () => {
    const line = { kind: 'requested', day: DAY, count: 1 } as const;

    expect(inEach((speech) => summaryWords(speech, line).split(' · ')[0] ?? '')).toEqual([
      '1 requested follow-up',
      '1 recordatorio solicitado',
      '1 rappel demandé',
      '1 lembrete pedido',
    ]);
    expect(summaryWords(speechIn('en'), { ...line, count: 2 })).toBe(
      '2 requested follow-ups · Sun 1 Nov',
    );
    expect(savedWords(speechIn('en'), line)).toBe(
      'The reminder requested by 1 guest is still scheduled for Sun 1 Nov.',
    );
  });

  it('says the short line of a card and the banner’s own two', () => {
    const speech = speechIn('en');
    const [warning] = warningsOf(STARTS['few-credits']().setup);

    expect(summaryWords(speech, { kind: 'short', day: '2026-10-28' })).toBe(
      'Not enough credits for paid messages on Wed 28 Oct',
    );
    expect(warning == null ? null : warningWords(speech, warning)).toEqual({
      title: 'Not enough credits for Reminders to answer',
      text: 'It sends on Wed 28 Oct. This send needs about 9 credits. Email goes either way.',
    });
  });

  it('puts the times of a late confirmation in the reader’s own form', () => {
    for (const speech of LANGUAGES.map(speechIn))
      expect(whenItGoes(speech, BASE, 'before')[0]).toMatch(/10:00.*09:00.*20:00/su);
  });

  it('keeps a French colon and question mark with their word', () => {
    expect(story(speechIn('fr').t, 'offReminders')).toBe(`Désactiver les rappels de réponse${NB}?`);
  });

  it('says which paid option did not save, and what it is still set to, in the settled words', () => {
    expect(inEach(({ t }) => unsavedWords(t, 'beforeTexts', true, 'notSaved'))).toEqual([
      'Not saved. Also by SMS and WhatsApp is still on. Try again in Channels.',
      'No se ha guardado. La opción «Por SMS y WhatsApp» sigue activada. Vuelva a intentarlo en Canales.',
      `Non enregistré. L’option «${NB}Par SMS et WhatsApp${NB}» reste activée. Réessayez dans Canaux.`,
      'Não foi guardado. A opção «Por SMS e WhatsApp» continua ativada. Tente novamente em Canais.',
    ]);
    expect(inEach(({ t }) => unsavedWords(t, 'remindersWhatsApp', false, 'notSaved'))).toEqual([
      'Not saved. Also by WhatsApp is still off. Try again in Channels.',
      'No se ha guardado. La opción «También por WhatsApp» sigue desactivada. Vuelva a intentarlo en Canales.',
      `Non enregistré. L’option «${NB}Aussi par WhatsApp${NB}» reste désactivée. Réessayez dans Canaux.`,
      'Não foi guardado. A opção «Também por WhatsApp» continua desativada. Tente novamente em Canais.',
    ]);
  });

  it.each([
    [
      'remindersSms',
      false,
      [
        'SMS is still off. You need permission to turn it on.',
        'El envío por SMS sigue desactivado. Necesita permiso para activarlo.',
        'L’envoi par SMS reste désactivé. Vous n’avez pas l’autorisation de l’activer.',
        'O envio por SMS continua desativado. É necessária permissão para o ativar.',
      ],
    ],
    [
      'remindersSms',
      true,
      [
        'SMS is still on. You need permission to turn it off.',
        'El envío por SMS sigue activado. Necesita permiso para desactivarlo.',
        'L’envoi par SMS reste activé. Vous n’avez pas l’autorisation de le désactiver.',
        'O envio por SMS continua ativado. É necessária permissão para o desativar.',
      ],
    ],
    [
      'remindersWhatsApp',
      false,
      [
        'WhatsApp is still off. You need permission to turn it on.',
        'WhatsApp sigue desactivado. Necesita permiso para activarlo.',
        'WhatsApp reste désactivé. Vous n’avez pas l’autorisation de l’activer.',
        'O WhatsApp continua desativado. É necessária permissão para o ativar.',
      ],
    ],
    [
      'remindersWhatsApp',
      true,
      [
        'WhatsApp is still on. You need permission to turn it off.',
        'WhatsApp sigue activado. Necesita permiso para desactivarlo.',
        'WhatsApp reste activé. Vous n’avez pas l’autorisation de le désactiver.',
        'O WhatsApp continua ativado. É necessária permissão para o desativar.',
      ],
    ],
    [
      'beforeTexts',
      false,
      [
        'SMS and WhatsApp are still off. You need permission to turn them on.',
        'El envío por SMS y WhatsApp sigue desactivado. Necesita permiso para activarlo.',
        'L’envoi par SMS et WhatsApp reste désactivé. Vous n’avez pas l’autorisation de l’activer.',
        'O envio por SMS e WhatsApp continua desativado. É necessária permissão para o ativar.',
      ],
    ],
    [
      'beforeTexts',
      true,
      [
        'SMS and WhatsApp are still on. You need permission to turn them off.',
        'El envío por SMS y WhatsApp sigue activado. Necesita permiso para desactivarlo.',
        'L’envoi par SMS et WhatsApp reste activé. Vous n’avez pas l’autorisation de le désactiver.',
        'O envio por SMS e WhatsApp continua ativado. É necessária permissão para o desativar.',
      ],
    ],
  ] as const)(
    'says what a role needs to change %s, on: %s, in the settled words (AM-25)',
    (paid, on, words) => {
      expect(inEach(({ t }) => unsavedWords(t, paid, on, 'notAllowed'))).toEqual(words);
    },
  );

  it('names the message as well where its card is out of sight', () => {
    expect(inEach(({ t }) => noticeWords(t, 'beforeTexts', true))).toEqual([
      'Before you come: Also by SMS and WhatsApp is still on.',
      'Antes de ir: la opción «Por SMS y WhatsApp» sigue activada.',
      `Avant de venir${NB}: l’option «${NB}Par SMS et WhatsApp${NB}» reste activée.`,
      'Antes de ir: a opção «Por SMS e WhatsApp» continua ativada.',
    ]);
    expect(inEach(({ t }) => noticeWords(t, 'remindersSms', false))).toEqual([
      'Reminders to answer: Also by SMS is still off.',
      'Recordatorios de respuesta: la opción «También por SMS» sigue desactivada.',
      `Rappels de réponse${NB}: l’option «${NB}Aussi par SMS${NB}» reste désactivée.`,
      'Lembretes de resposta: a opção «Também por SMS» continua desativada.',
    ]);
  });

  it.each(LANGUAGES)('refuses in the API’s own words in %s', (language) => {
    const file = `../../../../../services/api/translations/errors.${language}.json`;
    const api = JSON.parse(readFileSync(join(import.meta.dirname, file), 'utf8')) as Record<
      string,
      string
    >;
    const { t } = speechIn(language);

    expect(troubleWords(t, 'notAllowed')).toBe(api.permission_required);
    expect(troubleWords(t, 'eventState')).toBe(api.event_state_invalid);
  });
});

describe('what a screen reader hears', () => {
  const { t } = speechIn('en');

  it('names the message an action is for, what waits last', () => {
    expect([previewSaid(t, 'reminders'), previewSaid(t, 'before')]).toEqual([
      'Preview, Reminders to answer',
      'Preview, Before you come',
    ]);
    expect([channelsSaid(t, 'reminders', 61), channelsSaid(t, 'before', 63)]).toEqual([
      'Channels, Reminders to answer, 61 sends waiting',
      'Channels, Before you come, 63 sends waiting',
    ]);
  });

  it('names Preview as its sheet does, in each language', () => {
    expect(inEach(({ t: say }) => previewSaid(say, 'before').split(', ')[0] ?? '')).toEqual(
      inEach(({ t: say }) => story(say, 'previewHeading')),
    );
  });

  it('starts with the words that are seen, and names its message, in each language', () => {
    expect(inEach(({ t: say }) => previewSaid(say, 'before'))).toEqual([
      'Preview, Before you come',
      'Vista previa, Antes de ir',
      'Aperçu, Avant de venir',
      'Pré-visualização, Antes de ir',
    ]);
    expect(inEach(({ t: say }) => channelsSaid(say, 'reminders', 0))).toEqual([
      'Channels, Reminders to answer, No sends waiting',
      'Canales, Recordatorios de respuesta, No hay envíos pendientes',
      'Canaux, Rappels de réponse, Aucun envoi en attente',
      'Canais, Lembretes de resposta, Não há envios pendentes',
    ]);
  });

  it('says what a save came to, and how the switch stands where it failed', () => {
    expect(landedSaid(t, 'reminders', false, null)).toBe('Reminders to answer is off.');
    expect(landedSaid(t, 'reminders', true, 'notSaved')).toBe(
      'Not saved. Try again. Reminders to answer is on.',
    );
  });

  it('says a failed save after its switch', () => {
    expect([switchSaid(t, 'remindersSms'), switchSaid(t, 'remindersSms', 'notSaved')]).toEqual([
      'Also by SMS',
      'Also by SMS, Not saved. Try again.',
    ]);
  });
});

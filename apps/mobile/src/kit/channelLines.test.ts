import type { GuestMessageCheck } from '@soirely/api-client';
import { createInstance } from 'i18next';
import { beforeAll, describe, expect, it } from 'vitest';

import en from '../i18n/locales/en.json';
import fr from '../i18n/locales/fr.json';
import { morningWait, smsReachWords, toldWords, whatsAppReachWords } from './channelLines.ts';

const i18n = createInstance();

beforeAll(async () => {
  await i18n.init({
    lng: 'en',
    resources: { en: { translation: en }, fr: { translation: fr } },
    interpolation: { escapeValue: false },
  });
});

const CHECK: GuestMessageCheck = {
  people: 142,
  toldByEmail: 120,
  toldByTexts: 36,
  textsWaiting: 0,
  textsHeld: 0,
  cantBeTold: [],
  cantBeToldByTexts: [],
  toldByWhatsApp: 12,
  insteadOfTexts: 3,
  cantBeToldByWhatsApp: [],
  whatsAppWaiting: 0,
  whatsAppHeld: 0,
  peopleWaiting: 0,
  credits: { used: 48, after: 452 },
} as unknown as GuestMessageCheck;

const untold = (reason: string, count: number) =>
  Array.from({ length: count }, (_, at) => ({ guestId: `${reason}-${at}`, name: 'A', reason }));

describe('Let them know by in the app (sc-126757)', () => {
  it('names the ticked channels in the chips’ order, and nobody when none is ticked', () => {
    const t = i18n.getFixedT('en');

    expect(toldWords(['whatsapp', 'email', 'sms'], t, 'en')).toBe(
      'Soirely tells them it is there by email, text and WhatsApp.',
    );
    expect(toldWords(['email'], t, 'en')).toBe('Soirely tells them it is there by email.');
    expect(toldWords([], t, 'en')).toBe(
      'Soirely tells nobody it is there. Guests see it only if they open their page.',
    );
  });

  it('counts whoever WhatsApp tells instead among the texts’ reach, and leaves out a part at 0', () => {
    const t = i18n.getFixedT('en');

    expect(smsReachWords(CHECK, t, 'en')).toBe('SMS reaches 39 of 142');
    expect(
      smsReachWords(
        {
          ...CHECK,
          cantBeToldByTexts: [...untold('no_address', 102), ...untold('opted_out', 1)],
        } as GuestMessageCheck,
        t,
        'en',
      ),
    ).toBe('SMS reaches 39 of 142 · 102 have no mobile number and 1 stopped texts');
  });

  it('says why WhatsApp reaches nobody else, each reason once', () => {
    const t = i18n.getFixedT('en');

    expect(
      whatsAppReachWords(
        {
          ...CHECK,
          cantBeToldByWhatsApp: [...untold('no_address', 98), ...untold('no_whatsapp_consent', 30)],
        } as GuestMessageCheck,
        t,
        'en',
      ),
    ).toBe(
      'WhatsApp reaches 12 of 142 · 98 have no mobile number and 30 haven’t agreed to WhatsApp',
    );
  });

  it('says who waits for the morning, each person once with both ticked, and nothing when none waits', () => {
    const t = i18n.getFixedT('en');
    const waits = { ...CHECK, textsWaiting: 4, whatsAppWaiting: 2, peopleWaiting: 5 };

    expect(morningWait(CHECK, ['email', 'sms'], t, 'en')).toBeNull();
    expect(morningWait(waits, ['sms'], t, 'en')).toBe(
      'Texts to 4 people wait until 09:00, their time.',
    );
    expect(morningWait(waits, ['sms', 'whatsapp'], t, 'en')).toBe(
      'Texts and WhatsApp messages to 5 people wait until 09:00, their time.',
    );
    expect(morningWait(waits, ['email'], t, 'en')).toBeNull();
  });

  it('takes its words from the language, French included', () => {
    expect(toldWords(['email', 'sms'], i18n.getFixedT('fr'), 'fr')).toBe(
      'Soirely les en informe par e-mail et SMS.',
    );
  });
});

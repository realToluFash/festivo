import { whatsAppTapReceipt } from '@soirely/domain';
import { createInstance } from 'i18next';
import { expect, it } from 'vitest';

import en from '../../i18n/locales/en.json';
import es from '../../i18n/locales/es.json';
import fr from '../../i18n/locales/fr.json';
import pt from '../../i18n/locales/pt.json';

it.each([
  { locale: 'en', translation: en, failed: 'Failed' },
  { locale: 'es', translation: es, failed: 'Fallido' },
  { locale: 'fr', translation: fr, failed: 'Échec' },
  { locale: 'pt', translation: pt, failed: 'Falhou' },
])('localises the failed WhatsApp receipt in $locale', async ({ locale, translation, failed }) => {
  const i18n = createInstance();
  await i18n.init({ lng: locale, resources: { [locale]: { translation } } });

  const receipt = whatsAppTapReceipt(
    {
      guestId: 'guest-1',
      name: null,
      channel: 'whatsapp',
      state: 'bounced',
      reason: null,
      code: null,
      at: null,
    },
    i18n.t,
  );

  expect(receipt).toEqual({
    sent: true,
    mark: 'bounced',
    word: `WhatsApp · ${failed}`,
  });
});

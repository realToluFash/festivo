import { describe, expect, it } from 'vitest';

import { type SampleEvent, sampleEvent } from './EventsSample.ts';
import { MAKE_LIVE_STATES, creditsOf, reachOf, seededEvent } from './MakeLive.ts';
import {
  offerLangOf,
  offerMissedOf,
  offerRemindersLine,
  offerRemindersOf,
  offerRemindersTick,
  offerWhatsAppMissedOf,
  offerWhatsAppRemindersOf,
  offerWhatsAppTick,
} from './MakeLiveReminders.ts';

type State = (typeof MAKE_LIVE_STATES)[number];

function eventIn(state: State, id = 'evt-draft-4'): SampleEvent {
  const event = sampleEvent(id);
  if (event == null) throw new Error(`The sample has ${id}.`);

  return seededEvent(event, state);
}

const lineIn = (state: State): string | null => {
  const event = eventIn(state);

  return offerRemindersLine(creditsOf(reachOf(state, event)), offerRemindersOf(state, event));
};

const LINE = (count: number) =>
  `Reminders to answer then go out too. Their texts use up to about ${count} credits if nobody answers.`;

describe('Make live’s offer says what Reminders to answer will then take (sc-5937), as the web’s', () => {
  it('counts both reminders before the reply-by for each texted guest, by text at its parts: 2 × (124 + 18 + 4)', () => {
    expect(offerRemindersOf('makeLiveOffer', eventIn('makeLiveOffer'))).toBe(292);
    expect(lineIn('makeLiveOffer')).toBe(LINE(292));
  });

  it('counts the US guest’s texts alone, as guests invited by WhatsApp are reminded by email: 2 × 4', () => {
    expect(offerRemindersOf('makeLiveOfferWhatsApp', eventIn('makeLiveOfferWhatsApp'))).toBe(8);
    expect(lineIn('makeLiveOfferWhatsApp')).toBe(LINE(8));
    expect(
      offerRemindersOf('makeLiveOfferWhatsAppOnly', eventIn('makeLiveOfferWhatsAppOnly')),
    ).toBe(0);
    expect(lineIn('makeLiveOfferWhatsAppOnly')).toBeNull();
  });

  it('stays under the wait lines when credits are short', () => {
    expect(lineIn('makeLiveOfferWaits')).toBe(LINE(292));
    expect(lineIn('makeLiveOfferPart')).toBe(LINE(292));
  });

  it('is left out with no credit lines, at 0, or with Reminders to answer off', () => {
    expect(lineIn('makeLiveOfferEmail')).toBeNull();
    expect(offerRemindersLine({ line: 'Texts use 146 credits.', waiting: 0 }, 0)).toBeNull();
    expect(
      offerRemindersLine({ line: 'Texts use 146 credits.', waiting: 0 }, 292, false),
    ).toBeNull();
    expect(offerRemindersLine({ line: null, waiting: 0 }, 292)).toBeNull();
    expect(offerRemindersLine({ line: 'Texts use 2 credits.', waiting: 0 }, 1)).toBe(
      'Reminders to answer then go out too. Their texts use up to about 1 credit if nobody answers.',
    );
  });

  it('has nothing for any other event', () => {
    expect(offerRemindersOf('makeLiveOffer', eventIn('makeLiveOffer', 'evt-wed-4'))).toBe(0);
  });
});

const tickIn = (state: State) => {
  const event = eventIn(state);

  return offerRemindersTick(
    creditsOf(reachOf(state, event)),
    offerRemindersOf(state, event),
    offerMissedOf(state, event),
  );
};

describe('Make live’s offer asks to send Reminders to answer by SMS, unticked (sc-163997)', () => {
  it('shows the checkbox with what the texts would take, and no line, for a send that texts', () => {
    expect(tickIn('makeLiveOffer')).toEqual({
      label: 'Also send Reminders to answer by SMS',
      cost: 'Up to about 292 credits if nobody answers.',
      missed: null,
    });
    expect(tickIn('makeLiveOfferWaits')?.cost).toBe('Up to about 292 credits if nobody answers.');
    expect(tickIn('makeLiveOfferPart')?.cost).toBe('Up to about 292 credits if nobody answers.');
    expect(tickIn('makeLiveOfferWhatsApp')?.cost).toBe('Up to about 8 credits if nobody answers.');
  });

  it('says who would miss them: SMS guests with no email address, never a WhatsApp guest', () => {
    expect(offerMissedOf('makeLiveOffer', eventIn('makeLiveOffer'))).toBe(0);
    expect(tickIn('makeLiveOfferNoEmail')?.missed).toBe(
      'Without SMS, 1 guest with no email address will miss these reminders.',
    );
    expect(offerMissedOf('makeLiveOfferWhatsAppOnly', eventIn('makeLiveOfferWhatsAppOnly'))).toBe(
      0,
    );
  });

  it('is left out for a send by email and WhatsApp alone, at 0, and with no credit lines', () => {
    expect(tickIn('makeLiveOfferEmail')).toBeNull();
    expect(tickIn('makeLiveOfferWhatsAppOnly')).toBeNull();
    expect(offerRemindersTick({ line: 'Texts use 146 credits.', waiting: 0 }, 0, 0)).toBeNull();
    expect(offerRemindersTick({ line: null, waiting: 0 }, 292, 0)).toBeNull();
  });

  it('never shows sc-5937’s line while the setting is off', () => {
    expect(
      offerRemindersLine({ line: 'Texts use 146 credits.', waiting: 0 }, 292, true, false),
    ).toBeNull();
  });
});

const whatsAppTickIn = (state: State) => {
  const event = eventIn(state);

  return offerWhatsAppTick(
    creditsOf(reachOf(state, event)),
    offerWhatsAppRemindersOf(state, event),
    offerWhatsAppMissedOf(state, event),
  );
};

describe('Make live’s offer asks to send Reminders to answer by WhatsApp, unticked, apart from SMS (sc-181859)', () => {
  it('counts one Utility message a day for each guest invited by WhatsApp: 2 × (NG 2 + GB 5), and US 1 more alone', () => {
    expect(
      offerWhatsAppRemindersOf('makeLiveOfferWhatsApp', eventIn('makeLiveOfferWhatsApp')),
    ).toBe(14);
    expect(
      offerWhatsAppRemindersOf('makeLiveOfferWhatsAppOnly', eventIn('makeLiveOfferWhatsAppOnly')),
    ).toBe(16);
    expect(offerWhatsAppRemindersOf('makeLiveOffer', eventIn('makeLiveOffer'))).toBe(0);
  });

  it('shows its own checkbox under SMS’s where guests go by WhatsApp, with no missed sentence while each has an email', () => {
    expect(whatsAppTickIn('makeLiveOfferWhatsApp')).toEqual({
      label: 'Also send Reminders to answer by WhatsApp',
      cost: 'Up to about 14 credits for WhatsApp reminders.',
      missed: null,
    });
    expect(tickIn('makeLiveOfferWhatsApp')?.cost).toBe('Up to about 8 credits if nobody answers.');
    expect(whatsAppTickIn('makeLiveOfferWhatsAppOnly')?.cost).toBe(
      'Up to about 16 credits for WhatsApp reminders.',
    );
    expect(tickIn('makeLiveOfferWhatsAppOnly')).toBeNull();
    expect(whatsAppTickIn('makeLiveOfferWhatsAppWaits')?.cost).toBe(
      'Up to about 14 credits for WhatsApp reminders.',
    );
  });

  it('says who would miss them: guests invited by WhatsApp with no email address, never an SMS guest', () => {
    expect(whatsAppTickIn('makeLiveOfferWhatsAppNoEmail')?.missed).toBe(
      'Without WhatsApp, 1 guest with no usable email address will miss these reminders.',
    );
    expect(tickIn('makeLiveOfferWhatsAppNoEmail')).toEqual({
      label: 'Also send Reminders to answer by SMS',
      cost: 'Up to about 8 credits if nobody answers.',
      missed: null,
    });
    expect(offerWhatsAppMissedOf('makeLiveOfferNoEmail', eventIn('makeLiveOfferNoEmail'))).toBe(0);
  });

  it('words the same checkbox in Spanish for its fit at phone width (#188642)', () => {
    expect(offerLangOf('makeLiveOfferWhatsAppNoEmailEs')).toBe('es');
    expect(offerLangOf('makeLiveOfferWhatsAppNoEmail')).toBeUndefined();
    expect(offerWhatsAppTick({ line: 'Texts use 146 credits.', waiting: 0 }, 14, 1, 'es')).toEqual({
      label: 'Enviar también recordatorios de respuesta por WhatsApp',
      cost: 'Hasta aproximadamente 14 créditos para los recordatorios por WhatsApp.',
      missed:
        'Sin WhatsApp, 1 invitado sin una dirección de correo válida para el envío se quedará sin estos recordatorios.',
    });
  });

  it('words the same checkbox in French and Portuguese for the same fit', () => {
    expect(offerLangOf('makeLiveOfferWhatsAppNoEmailFr')).toBe('fr');
    expect(offerLangOf('makeLiveOfferWhatsAppNoEmailPt')).toBe('pt');
    const credits = { line: 'Texts use 146 credits.', waiting: 0 };
    expect(offerWhatsAppTick(credits, 14, 1, 'fr')).toEqual({
      label: 'Envoyer aussi les rappels de réponse par WhatsApp',
      cost: 'Jusqu’à environ 14 crédits pour les rappels par WhatsApp.',
      missed: 'Sans WhatsApp, 1 invité sans adresse e-mail utilisable ne recevra pas ces rappels.',
    });
    expect(offerWhatsAppTick(credits, 14, 1, 'pt')).toEqual({
      label: 'Enviar também lembretes de resposta por WhatsApp',
      cost: 'Até cerca de 14 créditos para os lembretes por WhatsApp.',
      missed:
        'Sem WhatsApp, 1 convidado sem um endereço de e-mail utilizável ficará sem estes lembretes.',
    });
  });

  it('is left out with no guest by WhatsApp, at 0, with no credit lines, and never shows the on line', () => {
    expect(whatsAppTickIn('makeLiveOffer')).toBeNull();
    expect(whatsAppTickIn('makeLiveOfferEmail')).toBeNull();
    expect(offerWhatsAppTick({ line: 'Texts use 146 credits.', waiting: 0 }, 0, 1)).toBeNull();
    expect(offerWhatsAppTick({ line: null, waiting: 0 }, 14, 0)).toBeNull();
    expect(offerWhatsAppTick({ line: null, waiting: 0, whatsAppWaiting: 2 }, 14, 0)?.label).toBe(
      'Also send Reminders to answer by WhatsApp',
    );
  });

  it('has nothing for any other event', () => {
    expect(
      offerWhatsAppRemindersOf(
        'makeLiveOfferWhatsApp',
        eventIn('makeLiveOfferWhatsApp', 'evt-wed-4'),
      ),
    ).toBe(0);
  });
});

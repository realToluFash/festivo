import { describe, expect, it } from 'vitest';

import { startFlow } from './automaticFlow.ts';
import { inboxOf } from './automaticInbox.ts';
import { beforeSent } from './automaticPaid.ts';
import {
  audienceOf,
  canBeTold,
  foundBetween,
  heldIn,
  sentOf,
  withOutcome,
} from './automaticReceipt.ts';
import {
  chargeFit,
  chargeParts,
  formsOf,
  foundWords,
  guestLists,
  lineLeft,
  nobodyWords,
  resendWords,
} from './automaticResend.ts';
import type { Setup } from './automaticRules.ts';
import { STARTS, STATE_KEYS, type StateKey } from './automaticStates.ts';
import { type WhoPage, whoPageOf } from './automaticWho.ts';
import { type Language, speechIn, story } from './automaticWords.ts';

const plain = (words: string | null) => words?.replaceAll('\u00a0', ' ') ?? null;
const LANGUAGES: readonly Language[] = ['en', 'es', 'fr', 'pt'];
const WHO_STATES = STATE_KEYS.filter((key) => STARTS[key]().who != null);

function pageOf(key: StateKey, language: Language = 'en'): WhoPage {
  const { setup, who } = STARTS[key]();
  const page = whoPageOf(speechIn(language), setup, who?.receipt ?? 'before', who?.show ?? null);
  if (page == null) throw new Error(`${key} has nothing to show`);

  return page;
}

const headOf = ({ sentOn, reached, sum, parts, head }: WhoPage) => [
  sentOn,
  reached,
  sum,
  parts.map(({ words }) => words).join(', '),
  head.replaceAll('\u00a0', ' '),
];

/** The review a state opens on, once its last check has been. */
function checkedIn(key: StateKey) {
  const { says, found } = startFlow(STARTS[key]()).who?.resend ?? {};
  if (says == null || found == null) throw new Error(`${key} has found nothing`);

  return { says, found };
}

function reviewOf(setup: Setup, by: readonly ('email' | 'sms' | 'whatsapp')[]) {
  const sent = sentOf(setup, 'before');
  if (sent == null) throw new Error('nothing has gone');

  return audienceOf(setup, sent, by);
}

describe('who a message reached', () => {
  it.each([
    [
      'who',
      'Sent on Wed 4 Nov',
      'Reached 65 of 66',
      '1 guest had no email address or phone number',
      '65 Reached, 1 No email address',
      'Everyone · 66',
    ],
    ['who-all', 'Sent on Wed 4 Nov', 'Reached 66 of 66', '', '66 Reached', 'Everyone · 66'],
    [
      'who-rule',
      'Sent on Wed 4 Nov',
      'Reached 65 of 66',
      '1 guest had no email address or phone number',
      '65 Reached, 1 No email address',
      'Not reached · 1',
    ],
    [
      'who-written',
      null,
      'Reached 63 of 64',
      '1 bounced',
      '63 Reached, 1 Bounced',
      'Not reached · 1',
    ],
    [
      'who-sent-again',
      'Sent on Wed 4 Nov',
      'Reached 65 of 66 so far',
      '1 in progress',
      '65 Reached, 1 In progress',
      'Everyone · 66',
    ],
    [
      'who-several',
      'Sent on Wed 4 Nov',
      'Reached 62 of 66',
      '2 not confirmed · 2 guests had no email address or phone number',
      '62 Reached, 2 Not confirmed, 2 No email address',
      'Everyone · 66',
    ],
    ['who-told', 'Sent on Wed 4 Nov', 'Reached 66 of 66', '', '66 Reached', 'Everyone · 66'],
  ] as const)('says in %s what its board says', (key, ...says) => {
    expect(headOf(pageOf(key))).toEqual(says);
  });

  it('names the guests its boards name, with why and what can be done', () => {
    const first = (key: StateKey) => {
      const [group] = pageOf(key).groups;

      return group?.guests.map(({ name, lines, updated, told, actions }) => [
        name,
        [...lines, ...(told == null ? [] : [told])].map(({ word, more }) =>
          [word, more].filter(Boolean).join(' · '),
        ),
        updated.length,
        actions,
      ]);
    };
    const neither = ['No email address', 'No phone number'];

    expect(first('who')).toEqual([
      ['Abiodun Salako', neither, 0, ['addEmail', 'addPhone', 'markTold']],
    ]);
    expect(first('who-address-added')).toEqual([
      ['Abiodun Salako', neither, 1, ['addPhone', 'markTold']],
    ]);
    expect(first('who-written')).toEqual([
      [
        'Amaka Eze',
        ['Email · Bounced · This address doesn’t exist (5.1.1)'],
        0,
        ['fixEmail', 'markTold'],
      ],
    ]);
    expect(first('who-sent-again')).toEqual([
      ['Abiodun Salako', ['Email · Sent · 09:44', 'No phone number'], 0, []],
    ]);
    expect(first('who-several')).toEqual([
      ['Adaora Nnamdi', ['Email · Sent · 4 Nov'], 0, ['markTold']],
      ['Alhaji Musa Bello', ['SMS · Sent · 4 Nov'], 0, ['markTold']],
    ]);
    expect(first('who-told')).toEqual([
      ['Abiodun Salako', [...neither, 'Marked as told by Folake Adeyemi · 09:44'], 0, ['undoTold']],
    ]);
    expect(first('who-view-only')).toEqual([['Abiodun Salako', neither, 0, []]]);
  });

  const OFFERS: readonly StateKey[] = [
    'who-address-added',
    'who-not-now',
    'who-not-sent',
    'who-several',
    'who-long-name',
    'who-refuses',
  ];

  it('has a page for each state that offers a resend, and for the one only read', () => {
    expect(WHO_STATES).toEqual(expect.arrayContaining([...OFFERS, 'who-view-only']));
  });

  it.each(WHO_STATES)('offers a resend in %s only where somebody could be told', (key) => {
    const { foot } = pageOf(key);
    const reviewing = STARTS[key]().who?.resend != null;

    expect(!reviewing && foot === 'resend').toBe(OFFERS.includes(key));
    expect(foot === 'readOnly').toBe(key === 'who-view-only');
  });

  it.each(WHO_STATES)('counts %s as the timeline and the Messages tab do', (key) => {
    const { setup } = STARTS[key]();
    const { reached, total } = beforeSent(setup) ?? { reached: 0, total: 0 };
    const page = whoPageOf(speechIn('en'), setup, 'before', 'everyone');
    const written = whoPageOf(speechIn('en'), setup, 'written', 'everyone');
    const rows = inboxOf(setup)?.done ?? [];
    const all = (one: WhoPage | null) =>
      one?.groups.reduce((sum, { count }) => sum + Number(count.replaceAll(',', '')), 0);

    expect(page?.reached).toContain(`Reached ${reached} of ${total.toLocaleString('en')}`);
    expect(all(page)).toBe(total);
    expect(rows.find((row) => row.kind !== 'shuttle' && row.message === 'before')).toMatchObject({
      reach: { reached, total },
    });
    const shuttle = rows.find((row) => row.kind === 'shuttle');
    if (shuttle?.kind !== 'shuttle') throw new Error('no Shuttle times');
    expect(written?.reached).toBe(`Reached ${shuttle.reach.reached} of ${shuttle.reach.total}`);
    expect(all(written)).toBe(shuttle.reach.total);
  });

  it('keeps Shuttle times and its row at 63 of 64 wherever it was before', () => {
    for (const key of ['before-sent', 'off-at-once', 'before-sent-to-all'] as const)
      expect(inboxOf(STARTS[key]().setup)?.done).toContainEqual({
        kind: 'shuttle',
        reach: { reached: 63, total: 64 },
      });
  });
});

describe('the review of a resend', () => {
  const { setup } = STARTS.resend();

  it('says who gets it, who still cannot, and what it takes', () => {
    const says = (by: readonly ('email' | 'sms' | 'whatsapp')[]) => {
      const { title, free, unsure, left, cost, charge, send } = resendWords(
        speechIn('en'),
        reviewOf(setup, by),
        null,
        null,
      );

      return [title, plain(free), unsure, left?.head, left?.names, cost, charge, send];
    };

    expect(says(['email', 'sms'])).toEqual([
      'Sending to 2 people cannot be undone.',
      null,
      'Includes 2 guests whose delivery was not confirmed. They may already have this message.',
      'Still can’t be told · 2',
      ['Abiodun Salako · No email or phone', 'André Moreau · No email or phone'],
      { uses: 'Texts use 1 credit.', changed: false, rest: ['Credits after sending: 5.'] },
      'Text cost: 1 credit',
      'Send to 2 people',
    ]);
    expect(says(['email'])).toEqual([
      'Sending to 1 person cannot be undone.',
      'Email uses no credits.',
      'Includes one guest whose delivery was not confirmed. They may already have this message.',
      'Still can’t be told · 3',
      [
        'Alhaji Musa Bello · No email address',
        'Abiodun Salako · No email or phone',
        'André Moreau · No email or phone',
      ],
      { uses: null, changed: false, rest: [] },
      null,
      'Send to 1 person',
    ]);
    expect(reviewOf(setup, ['whatsapp'])).toMatchObject({
      people: [{ by: ['whatsapp'] }],
      uses: 1,
    });
  });

  it('finds who was added, who has gone and another cost, and nothing where nothing changed', () => {
    const shown = reviewOf(setup, ['email', 'sms']);
    const told = withOutcome(setup, 'before', () => ({
      told: { 'adaora-nnamdi': { by: 'Folake Adeyemi', at: setup.now } },
    }));
    const now = reviewOf(told, ['email', 'sms']);

    expect(foundBetween(shown, shown)).toBeNull();
    expect(foundBetween(shown, now)).toEqual({ added: [], removed: ['Adaora Nnamdi'], was: null });
    expect(foundBetween(shown, { ...shown, uses: 2, after: 4 })).toEqual({
      added: [],
      removed: [],
      was: 1,
    });
  });

  it.each(LANGUAGES)(
    'has the notices and the card’s new lines as they were settled, in %s',
    (one) => {
      const speech = speechIn(one);
      const now = { ...reviewOf(setup, ['email', 'sms']), uses: 2, after: 4 };
      const found = { added: ['Alhaji Musa Bello'], removed: ['Abiodun Salako'], was: 1 };
      const { people, cost } = resendWords(speech, now, found, null);

      expect([
        foundWords(speech.t, now, { ...found, was: null }),
        foundWords(speech.t, now, { added: [], removed: [], was: 1 }),
        foundWords(speech.t, now, found),
        ...people.map(plain),
        cost.uses,
      ]).toEqual(SETTLED[one]);
    },
  );

  it.each(LANGUAGES)('says that nobody is left as it was settled, in %s', (one) => {
    const speech = speechIn(one);
    const { says, found } = checkedIn('resend-nobody');
    const { title, guidance, leads, channels, left } = nobodyWords(speech, says);

    expect([
      foundWords(speech.t, says, found),
      foundWords(speech.t, says, { ...found, was: 1 }),
      title,
      `${guidance} ${leads}`,
      channels,
    ]).toEqual([NOBODY[one][0], ...NOBODY[one]]);
    expect(left?.names).toHaveLength(2);
  });

  it('names two and two at the most, the new ones marked', () => {
    const { says, found } = checkedIn('resend-two-each');
    const { people, counted, left, cost, send } = resendWords(speechIn('en'), says, found, null);

    expect([people.map(plain), counted, left, cost, send]).toEqual([
      [
        'To Abiodun Salako (new) and André Moreau (new)',
        'Adaora Nnamdi is no longer included.',
        'Alhaji Musa Bello is no longer included.',
      ],
      false,
      null,
      {
        uses: 'Texts use 2 credits (was 1).',
        changed: true,
        rest: ['Credits after sending: 4.'],
      },
      'Send to 2 people',
    ]);
  });

  it.each(LANGUAGES)('counts three groups where one has three, in %s', (one) => {
    const { says, found } = checkedIn('resend-counted');
    const { people, counted, left, cost } = resendWords(speechIn(one), says, found, null);

    expect([people, counted, left?.names.length]).toEqual([COUNTED[one], true, 1]);
    expect([cost.changed, cost.rest]).toEqual([true, [expect.stringContaining('5')]]);
  });

  it('counts where either group has three, and never where only the cost changed', () => {
    const { says, found } = checkedIn('resend-counted');
    const [someone] = says.people;
    if (someone == null) throw new Error('nobody is told');
    const isCounted = (to: number, added: number, removed: number) =>
      resendWords(
        speechIn('en'),
        { ...says, people: Array.from({ length: to }, () => someone) },
        { added: Array(added).fill('New'), removed: Array(removed).fill('Gone'), was: found.was },
        null,
      ).counted;

    expect([
      isCounted(2, 2, 2),
      isCounted(3, 1, 0),
      isCounted(1, 0, 3),
      isCounted(9, 0, 0),
    ]).toEqual([false, true, true, false]);
  });

  it('gives both groups in full on the sheet, under their counts, and no empty one', () => {
    const { t } = speechIn('en');
    const { says, found } = checkedIn('resend-lists');
    const read = (lists: ReturnType<typeof guestLists>) =>
      lists.map(({ head, names }) => [head, ...names.map(({ name, mark }) => `${name}${mark}`)]);

    expect(read(guestLists(t, says, found))).toEqual([
      ['1 recipient', 'Abiodun Salako (new)'],
      ['3 guests removed', 'Adaora Nnamdi', 'Alhaji Musa Bello', 'Amaka Eze'],
    ]);
    expect(guestLists(t, says, { ...found, removed: [] })).toHaveLength(1);
  });

  it.each([
    ['en', '0 guests added', '1,000,000 guests added'],
    ['es', '0 invitados añadidos', '1.000.000 de invitados añadidos'],
    ['fr', '0 invité ajouté', '1 000 000 d’invités ajoutés'],
    ['pt', '0 convidados acrescentados', '1 000 000 de convidados acrescentados'],
  ] as const)('counts none and a million as %s does', (one, none, million) => {
    const { t } = speechIn(one);
    const said = [0, 1_000_000].map((count) =>
      story(t, 'guestsAdded', { count }).replaceAll(/[\u00a0\u202f]/gu, ' '),
    );

    expect(said).toEqual([none, million]);
  });

  it.each(LANGUAGES)(
    'keeps room for a new guest who is unconfirmed, at another cost, in %s',
    (one) => {
      const speech = speechIn(one);
      const { setup: opened } = STARTS['resend-cost-changes']();
      const { was, now } = {
        was: reviewOf(opened, ['whatsapp']),
        now: reviewOf(
          {
            ...opened,
            guests: opened.guests.map((guest) =>
              guest.id === 'adaora-nnamdi' ? { ...guest, mobile: true } : guest,
            ),
          },
          ['whatsapp'],
        ),
      };
      const found = foundBetween(was, now);
      const { unsure, cost, people } = resendWords(speech, now, found, null);
      const kept = formsOf(speech, 'before', opened).filter(
        (form) =>
          form.unsure === unsure &&
          form.cost.uses === cost.uses &&
          form.people.length === people.length,
      );

      expect([found?.added, found?.was, now.people.filter((to) => to.unsure).length]).toEqual([
        ['Adaora Nnamdi'],
        1,
        2,
      ]);
      expect(kept).not.toEqual([]);
    },
  );

  it('marks nobody and gives no earlier cost before anything has changed', () => {
    const { people, cost } = resendWords(
      speechIn('en'),
      reviewOf(setup, ['email', 'sms']),
      null,
      null,
    );

    expect([people, cost.uses]).toEqual([[], 'Texts use 1 credit.']);
  });

  it('tells nobody by an address that bounced until it is changed', () => {
    const bounced = withOutcome(setup, 'before', () => ({
      missed: { 'amaka-eze': { email: { state: 'bounced', code: '5.1.1' } } },
    }));
    const changed = {
      ...bounced,
      guests: bounced.guests.map((guest) =>
        guest.id === 'amaka-eze' ? { ...guest, email: 'amaka@example.com' } : guest,
      ),
    };
    const had = withOutcome(changed, 'before', () => ({
      had: { 'amaka-eze': { email: 'old@example.com' } },
    }));
    const can = (one: Setup) => {
      const sent = sentOf(one, 'before');

      return sent == null ? [] : canBeTold(one, sent);
    };

    expect(can(bounced)).not.toContain('amaka-eze');
    expect(can(had)).toContain('amaka-eze');
  });
});

const SETTLED: Readonly<Record<Language, readonly string[]>> = {
  en: [
    'The recipient list has changed. Nothing was sent. Review the list, then send.',
    'The cost has changed. Nothing was sent. Review the cost, then send.',
    'The recipient list and the cost have changed. Nothing was sent. Review both, then send.',
    'To Adaora Nnamdi and Alhaji Musa Bello (new)',
    'Abiodun Salako is no longer included.',
    'Texts use 2 credits (was 1).',
  ],
  es: [
    'La lista de destinatarios ha cambiado. No se ha enviado nada. Revise la lista antes de enviar.',
    'El coste ha cambiado. No se ha enviado nada. Revise el coste antes de enviar.',
    'La lista de destinatarios y el coste han cambiado. No se ha enviado nada. Revise ambos antes de enviar.',
    'Para Adaora Nnamdi y Alhaji Musa Bello (se añade)',
    'Abiodun Salako ya no está en la lista.',
    'Los SMS usan 2 créditos (antes 1).',
  ],
  fr: [
    'La liste des destinataires a changé. Rien n’a été envoyé. Vérifiez la liste avant d’envoyer.',
    'Le coût a changé. Rien n’a été envoyé. Vérifiez le coût avant d’envoyer.',
    'La liste des destinataires et le coût ont changé. Rien n’a été envoyé. Vérifiez les deux avant d’envoyer.',
    'À Adaora Nnamdi et Alhaji Musa Bello (ajout)',
    'Abiodun Salako ne figure plus dans la liste.',
    'Les SMS utilisent 2 crédits (contre 1 auparavant).',
  ],
  pt: [
    'A lista de destinatários mudou. Nada foi enviado. Reveja a lista antes de enviar.',
    'O custo mudou. Nada foi enviado. Reveja o custo antes de enviar.',
    'A lista de destinatários e o custo mudaram. Nada foi enviado. Reveja ambos antes de enviar.',
    'Para Adaora Nnamdi e Alhaji Musa Bello (entra agora)',
    'Abiodun Salako já não está na lista.',
    'Os SMS usam 2 créditos (antes 1).',
  ],
};

/** The notice, then the card's heading, its guidance and the channels. */
const NOBODY: Readonly<Record<Language, readonly string[]>> = {
  en: [
    'Nothing was sent. No guests can receive this message.',
    'None of the 2 can be told yet',
    'Add an email address or a phone number first, or mark them as told in person. Use ‘Change it’ to return to ‘Who it reached’.',
    'Selected channels: Email and SMS',
  ],
  es: [
    'No se ha enviado nada. Ningún invitado puede recibir este mensaje.',
    'Aún no se puede avisar a nadie de este grupo (2)',
    'Añada primero una dirección de correo o un número de teléfono, o indique que ha avisado en persona. Pulse «Cambiarlo» para volver a «A quién ha llegado».',
    'Canales elegidos: Correo electrónico y SMS',
  ],
  fr: [
    'Rien n’a été envoyé. Aucun invité ne peut recevoir ce message.',
    'Impossible de prévenir qui que ce soit dans ce groupe (2)',
    'Ajoutez d’abord une adresse e-mail ou un numéro de téléphone, ou indiquez que vous avez prévenu la personne de vive voix. Appuyez sur «\u00a0Modifier\u00a0» pour revenir à «\u00a0Qui l’a reçu\u00a0».',
    'Canaux choisis\u00a0: E-mail et SMS',
  ],
  pt: [
    'Nada foi enviado. Nenhum convidado pode receber a mensagem.',
    'Ainda não é possível avisar ninguém deste grupo (2)',
    'Adicione primeiro um endereço de e-mail ou um número de telefone, ou indique que avisou pessoalmente. Toque em «Alterar» para voltar a «A quem chegou».',
    'Canais selecionados: E-mail e SMS',
  ],
};

const COUNTED: Readonly<Record<Language, readonly string[]>> = {
  en: ['1 recipient', '1 guest added', '3 guests removed'],
  es: ['1 destinatario', '1 invitado añadido', '3 invitados retirados'],
  fr: ['1 destinataire', '1 invité ajouté', '3 invités retirés'],
  pt: ['1 destinatário', '1 convidado acrescentado', '3 convidados retirados'],
};

describe('a channel that stays ticked', () => {
  const wordsOf = (key: StateKey, language: Language = 'en') => {
    const { setup, who } = STARTS[key]();
    const sent = sentOf(setup, 'before');
    if (sent == null) throw new Error('nothing has gone');
    const says = reviewOf(setup, who?.resend?.by ?? ['email', 'sms']);

    return resendWords(speechIn(language), says, null, heldIn(setup, sent, says));
  };

  it.each([
    ['resend', null],
    ['resend-one-guest', 'Keep SMS selected to reach this guest.'],
    ['resend-sms-alone', 'Keep SMS selected to reach this guest. To switch, select Email first.'],
    ['resend-email-alone', 'Keep Email selected to reach this guest. To switch, select SMS first.'],
    ['resend-email-two', 'Keep Email selected to reach these guests. To switch, select SMS first.'],
    ['resend-no-credits', 'Keep Email selected to reach these guests.'],
    [
      'resend-by-email',
      'Keep Email selected to reach this guest. To switch, select another channel first.',
    ],
  ] as const)('says why in %s', (key, said) => {
    expect(wordsOf(key).held?.said ?? null).toBe(said);
  });

  it.each([
    ['en', 'Keep Email selected to reach this guest. To switch, select SMS first.'],
    [
      'es',
      'Mantenga «Correo electrónico» para contactar con este invitado. Para cambiar, elija antes «SMS».',
    ],
    ['fr', 'Gardez « E-mail » pour joindre cet invité. Pour changer, choisissez d’abord « SMS ».'],
    [
      'pt',
      'Mantenha «E-mail» para contactar este convidado. Para mudar, selecione primeiro «SMS».',
    ],
  ] as const)('says it as it was settled, in %s', (language, said) => {
    expect(plain(wordsOf('resend-email-alone', language).held?.said ?? null)).toBe(said);
  });

  it('says what a send takes: a charge, none by email, and none by a text that tells nobody', () => {
    const says = (key: StateKey) => {
      const { free, charge, described } = wordsOf(key);

      return [plain(free), charge, plain(described)];
    };

    expect(says('resend-one-guest')).toEqual([
      null,
      'Text cost: 1 credit',
      'To Alhaji Musa Bello. Sending to 1 person cannot be undone. Text cost: 1 credit',
    ]);
    expect(says('resend-email-two')).toEqual([
      'Email uses no credits.',
      null,
      'Sending to 2 people cannot be undone',
    ]);
    expect(says('resend-no-credits')).toEqual([
      'No credits will be used.',
      null,
      'Sending to 2 people cannot be undone. No credits will be used',
    ]);
  });
});

describe('the charge at the largest text', () => {
  const chargeOf = (language: Language, count: number) =>
    chargeParts(story(speechIn(language).t, 'charge', { count }));

  it.each([
    ['en', 'Text cost:', '1,250', 'credits'],
    ['es', 'Coste SMS:', '1250', 'créditos'],
    ['fr', 'Coût SMS :', '1 250', 'crédits'],
    ['pt', 'Custo SMS:', '1250', 'créditos'],
  ] as const)(
    'comes apart into its label, its amount and its unit, in %s',
    (language, ...parts) => {
      const { label, amount, unit } = chargeOf(language, 1250);

      expect([label, amount, unit].map((one) => one.replaceAll(/[\u00a0\u202f]/gu, ' '))).toEqual(
        parts,
      );
    },
  );

  it.each([
    ['resend-1250', 'es', 1250, '1250'],
    ['resend-12500', 'es', 12_500, '12.500'],
  ] as const)('has %s charge what it says it sends', (key, language, count, amount) => {
    const { setup } = STARTS[key]();
    const sent = sentOf(setup, 'before');
    if (sent == null) throw new Error('nothing was sent');
    const says = audienceOf(setup, sent, ['email', 'sms']);
    const { charge } = resendWords(speechIn(language), says, null, null);

    expect([says.people.length, says.uses]).toEqual([count, count]);
    expect(chargeParts(charge ?? '').amount).toBe(amount);
    expect(pageOf(key).parts.find(({ group }) => group === 'notConfirmed')?.count).toBe(count);
  });

  it('keeps five digits whole, and a sentence that is no charge', () => {
    expect(chargeOf('es', 12_500)).toEqual({
      label: 'Coste SMS:',
      amount: '12.500',
      unit: 'créditos',
    });
    expect(chargeParts('WhatsApp uses 1 credit.')).toEqual({
      label: '',
      amount: '',
      unit: 'WhatsApp uses 1 credit.',
    });
  });

  it.each([
    [300, 'whole'],
    [304, 'closer'],
    [320, 'apart'],
  ] as const)('puts an amount and unit %i wide in a room of 300: %s', (wide, fit) => {
    expect(chargeFit({ wide, room: 300, size: 43, letters: 15 })).toBe(fit);
  });
});

describe('the one line of a message’s head, once a notice has taken the page up', () => {
  it.each([
    ['whole on a phone', 20, 72, 1, 24],
    ['in what an iPad has left on its side', 25, 46, 1, 21],
    ['in what an iPad has left upright', 29, 46, 1, 17],
    ['gone where its letters would be cut', 31, 46, 1, 0],
    ['gone sooner at larger text', 40, 60, 1.353, 0],
  ])('is %s', (_, past, tall, scale, left) => {
    expect(lineLeft(past, tall, scale)).toBe(left);
  });

  it('is not there while the head is whole', () => {
    expect(lineLeft(0, 46, 1)).toBeNull();
  });
});

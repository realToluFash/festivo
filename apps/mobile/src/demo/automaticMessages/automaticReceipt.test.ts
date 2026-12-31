import { describe, expect, it } from 'vitest';

import { inboxOf } from './automaticInbox.ts';
import { beforeSent } from './automaticPaid.ts';
import { audienceOf, canBeTold, foundBetween, sentOf, withOutcome } from './automaticReceipt.ts';
import { foundWords, lineLeft, resendWords } from './automaticResend.ts';
import type { Setup } from './automaticRules.ts';
import { STARTS, STATE_KEYS, type StateKey } from './automaticStates.ts';
import { type WhoPage, whoPageOf } from './automaticWho.ts';
import { type Language, speechIn } from './automaticWords.ts';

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

  it('offers a resend only where somebody could be told', () => {
    const offers = WHO_STATES.filter((key) => STARTS[key]().who?.resend == null).filter(
      (key) => pageOf(key).foot === 'resend',
    );

    expect(offers).toEqual([
      'who-address-added',
      'who-not-now',
      'who-not-sent',
      'who-several',
      'who-long-name',
      'who-refuses',
    ]);
    expect(WHO_STATES.filter((key) => pageOf(key).foot === 'readOnly')).toEqual(['who-view-only']);
  });

  it.each(WHO_STATES)('counts %s as the timeline and the Messages tab do', (key) => {
    const { setup } = STARTS[key]();
    const { reached, total } = beforeSent(setup) ?? { reached: 0, total: 0 };
    const page = whoPageOf(speechIn('en'), setup, 'before', 'everyone');
    const written = whoPageOf(speechIn('en'), setup, 'written', 'everyone');
    const rows = inboxOf(setup)?.done ?? [];
    const all = (one: WhoPage | null) =>
      one?.groups.reduce((sum, { guests }) => sum + guests.length, 0);

    expect(page?.reached).toContain(`Reached ${reached} of ${total}`);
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
      const { title, unsure, left, cost, send } = resendWords(
        speechIn('en'),
        reviewOf(setup, by),
        null,
      );

      return [title, unsure, left?.head, left?.names, cost, send];
    };

    expect(says(['email', 'sms'])).toEqual([
      'Sending to 2 people cannot be undone.',
      'Includes 2 guests whose delivery was not confirmed. They may already have this message.',
      'Still can’t be told · 2',
      ['Abiodun Salako · No email or phone', 'André Moreau · No email or phone'],
      ['Texts use 1 credit.', 'Credits after sending: 5.'],
      'Send to 2 people',
    ]);
    expect(says(['email'])).toEqual([
      'Sending to 1 person cannot be undone.',
      'Includes one guest whose delivery was not confirmed. They may already have this message.',
      'Still can’t be told · 3',
      [
        'Alhaji Musa Bello · No email address',
        'Abiodun Salako · No email or phone',
        'André Moreau · No email or phone',
      ],
      ['Email uses no credits.'],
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
      const { people, cost } = resendWords(speech, now, found);

      expect([
        foundWords(speech.t, { ...found, was: null }),
        foundWords(speech.t, { added: [], removed: [], was: 1 }),
        foundWords(speech.t, found),
        ...people,
        cost[0],
      ]).toEqual(SETTLED[one]);
    },
  );

  it('marks nobody and gives no earlier cost before anything has changed', () => {
    const { people, cost } = resendWords(speechIn('en'), reviewOf(setup, ['email', 'sms']), null);

    expect([people, cost[0]]).toEqual([[], 'Texts use 1 credit.']);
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

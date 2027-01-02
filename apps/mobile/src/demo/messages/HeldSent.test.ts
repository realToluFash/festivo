import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { countKept } from './CountKept.ts';
import { heldCounts, heldSentLines } from './Held.ts';
import {
  HELD_QUEUE_WORDS,
  HELD_SENT_STATES,
  type HeldSentState,
  eventQueueOf,
  heldReportOf,
  heldStepped,
  heldStepsOf,
  shortcutShown,
  stillHeldOf,
  toldByOf,
} from './HeldSent.ts';
import {
  MESSAGES_STATES,
  type Messages,
  draftChip,
  followChip,
  heldReportIn,
  reduce,
  resultOf,
  startOf,
} from './MessagesModel.ts';
import { reachedLine, reachViewOf } from './Reach.ts';

const linesOf = (state: HeldSentState) => heldSentLines(stillHeldOf(heldReportOf(state)));
const draftOf = (m: Messages) => {
  if (m.draft == null) throw new Error('no message');

  return m.draft;
};

describe('a sent message whose notices wait for credits (sc-203693)', () => {
  it('opens each state on the sent message, to 64 guests', () => {
    for (const state of HELD_SENT_STATES) {
      const m = startOf(state, false);

      expect(MESSAGES_STATES).toContain(state);
      expect(m.open).toEqual({ kind: 'draft' });
      expect(resultOf(draftOf(m)).count).toBe(64);
      expect(followChip(draftOf(m))).toBe(countKept('Coming', 64));
    }
  });

  it('names no channel while every text is held, and reaches nobody', () => {
    const m = startOf('sentHeldSms', false);

    expect(toldByOf(heldReportOf('sentHeldSms'))).toEqual([]);
    expect(resultOf(draftOf(m)).reached).toBe(0);
    expect(linesOf('sentHeldSms')).toEqual(['58 SMS messages are waiting for credits.']);
  });

  it('names Email alone while both paid channels wait, with one shortcut for the two lines', () => {
    expect(toldByOf(heldReportOf('sentHeldEmail'))).toEqual(['email']);
    expect(linesOf('sentHeldEmail')).toEqual([
      '40 SMS messages are waiting for credits.',
      '18 WhatsApp messages are waiting for credits. The emails were sent.',
    ]);
    expect(shortcutShown(heldReportOf('sentHeldEmail'))).toBe(true);
  });

  it('adds only the channel whose first notice went, in the header’s order', () => {
    const mixed = heldReportOf('sentHeldEmail');

    expect(toldByOf(heldStepped(mixed, 'firstText'))).toEqual(['email', 'sms']);
    expect(toldByOf(heldStepped(mixed, 'firstWhatsApp'))).toEqual(['email', 'wa']);
    expect(toldByOf(heldStepped(heldStepped(mixed, 'firstWhatsApp'), 'firstText'))).toEqual([
      'email',
      'sms',
      'wa',
    ]);
    expect(toldByOf(heldReportOf('sentHeldEmailPartial'))).toEqual(['email', 'sms']);
  });

  it('drops the count but names no channel when texts are released into quiet hours', () => {
    const quiet = heldStepped(heldReportOf('sentHeldSms'), 'quiet');

    expect(quiet).toEqual(heldReportOf('sentHeldQuiet'));
    expect(stillHeldOf(quiet).sms).toBe(18);
    expect(toldByOf(quiet)).toEqual([]);
  });

  it('takes the line and the shortcut away with the last hold, though the event still has others', () => {
    const cleared = heldReportOf('sentHeldCleared');

    expect(linesOf('sentHeldCleared')).toEqual([]);
    expect(shortcutShown(cleared)).toBe(false);
    expect(eventQueueOf(cleared)).toHaveLength(3);
    expect(toldByOf(cleared)).toEqual(['sms']);
    expect(heldStepsOf(cleared)).toEqual([]);
  });

  it('keeps the waiting line and offers no shortcut to a member who cannot open the queue', () => {
    expect(linesOf('sentHeldNoQueue')).toHaveLength(1);
    expect(shortcutShown(heldReportOf('sentHeldNoQueue'))).toBe(false);
  });

  it('lists both messages of the event in the order held', () => {
    const queue = eventQueueOf(heldReportOf('sentHeldQueue'));

    expect(heldCounts(queue)).toBe('SMS · 60, WhatsApp · 1');
    expect(new Set(queue.slice(0, 3).map((one) => one.message)).size).toBe(1);
    expect(queue[3]?.message).toBe('Parking and the dress code');
    expect(new Set(queue.map((one) => one.key)).size).toBe(queue.length);
  });

  it('opens on an empty queue when it clears during opening, and only then', () => {
    const clearing = heldStepped(heldReportOf('sentHeldClearing'), 'opening');

    expect(eventQueueOf(clearing)).toEqual([]);
    expect(shortcutShown(clearing)).toBe(false);
    expect(heldStepped(heldReportOf('sentHeldSms'), 'opening')).toBe(heldReportOf('sentHeldSms'));
  });

  it('has the linguist’s words, one string for the shortcut and the heading (#203772)', () => {
    expect(HELD_QUEUE_WORDS).toEqual({
      en: { title: 'Waiting for credits', empty: 'No messages are waiting for credits.' },
      es: {
        title: 'A la espera de créditos',
        empty: 'No hay mensajes a la espera de créditos.',
      },
      fr: { title: 'En attente de crédits', empty: 'Aucun message en attente de crédits.' },
      pt: { title: 'À espera de créditos', empty: 'Não há mensagens à espera de créditos.' },
    });
  });

  it('counts Who it reached as the message does', () => {
    const counts = (state: HeldSentState) => {
      const view = reachViewOf(startOf(state, false), 'draft');

      return Object.fromEntries(view.options.map(({ key, count }) => [key, count]));
    };

    expect(counts('sentHeldSms')).toMatchObject({ everyone: 64, reached: 0, held: 58, cant: 6 });
    expect(counts('sentHeldPartial')).toMatchObject({ reached: 14, inProgress: 6, held: 38 });
    expect(counts('sentHeldQuiet')).toMatchObject({ reached: 0, inProgress: 40, held: 18 });
    expect(counts('sentHeldEmail')).toMatchObject({ reached: 60, cant: 4 });
  });

  it('keeps the queue as the host leaves the message and writes another', () => {
    const left = reduce(reduce(startOf('sentHeldSms', false), { type: 'back' }), {
      type: 'newMessage',
    });

    expect(left.draft?.step).toBe('write');
    expect(heldReportIn(left)).toEqual(heldReportOf('sentHeldSms'));
  });

  it('follows up the same 64', () => {
    const next = reduce(startOf('sentHeldSms', false), { type: 'followUp', base: null });

    expect(followChip(draftOf(next))).toBe(countKept('Coming', 64));
    expect(resultOf(draftOf(next)).count).toBe(64);
  });

  describe('the line at the top of Who it reached (#203862)', () => {
    const lineIn = (m: Messages) => reachedLine(m, 'draft', 'en');
    const lineOf = (state: HeldSentState) => lineIn(startOf(state, false));
    const reading = (...rest: string[]) => ['To Coming', ...rest].join(' · ');
    const receipt = (state: HeldSentState) =>
      reduce(startOf(state, false), { type: 'open', open: { kind: 'reached', of: 'draft' } });
    const reachedIn = (m: Messages) => resultOf(draftOf(m)).reached;

    it('leaves the channels and their separator out while every text is held', () => {
      expect(lineOf('sentHeldSms')).toBe(reading('Tue, Nov 3, 09:41'));
    });

    it('has no guest count, on held and ordinary sent messages alike (#204261)', () => {
      for (const state of HELD_SENT_STATES) expect(lineOf(state)).not.toMatch(/\b64\b/u);
      expect(lineIn(startOf('sent', false))).toBe(reading('Email and SMS', 'Tue, Nov 3, 09:41'));
      expect(lineIn(startOf('followUpLong', false))).toMatch(
        /^To Guests who… Is coming · Has an email address · Has a mobile number · (?!\d+ ·)/u,
      );
    });

    it('names Email alone while both paid channels are held', () => {
      expect(lineOf('sentHeldEmail')).toBe(reading('Email', 'Tue, Nov 3, 09:41'));
    });

    it('names a paid channel once its first notice went', () => {
      expect(lineOf('sentHeldPartial')).toBe(reading('SMS', 'Tue, Nov 3, 09:41'));
      expect(lineOf('sentHeldEmailPartial')).toBe(reading('Email and SMS', 'Tue, Nov 3, 09:41'));
    });

    it('names no channel for texts released into quiet hours', () => {
      expect(lineOf('sentHeldQuiet')).toBe(reading('Tue, Nov 3, 09:41'));
    });

    it('changes while it is open, and a handoff alone leaves the reach total', () => {
      const open = receipt('sentHeldSms');
      const released = reduce(open, { type: 'heldStep', step: 'quiet' });
      const handed = reduce(released, { type: 'heldStep', step: 'firstText' });

      const countsIn = (m: Messages) =>
        Object.fromEntries(reachViewOf(m, 'draft').options.map(({ key, count }) => [key, count]));

      expect(countsIn(released)).toMatchObject({ inProgress: 40, held: 18 });
      expect(countsIn(handed)).toMatchObject({ inProgress: 40, held: 18 });
      expect(stillHeldOf(heldStepped(heldReportOf('sentHeldQuiet'), 'firstText')).sms).toBe(18);
      expect(lineIn(released)).toBe(reading('Tue, Nov 3, 09:41'));
      expect(lineIn(handed)).toBe(reading('SMS', 'Tue, Nov 3, 09:41'));
      expect(handed.open).toEqual({ kind: 'reached', of: 'draft' });
      expect(reachedIn(open)).toBe(0);
      expect(reachedIn(handed)).toBe(0);
      expect(reachViewOf(handed, 'draft').title).toBe(reachViewOf(released, 'draft').title);
    });

    it('adds each paid channel at its own first handoff', () => {
      const texted = reduce(receipt('sentHeldEmail'), { type: 'heldStep', step: 'firstText' });
      const wrote = reduce(receipt('sentHeldEmail'), { type: 'heldStep', step: 'firstWhatsApp' });

      expect(lineIn(texted)).toBe(reading('Email and SMS', 'Tue, Nov 3, 09:41'));
      expect(lineIn(wrote)).toBe(reading('Email and WhatsApp', 'Tue, Nov 3, 09:41'));
      expect(reachedIn(texted)).toBe(reachedIn(receipt('sentHeldEmail')));
    });
  });

  describe('as drawn on screen (no renderer here, so read from the source)', () => {
    const source = (name: string) => readFileSync(join('src', 'demo', 'messages', name), 'utf8');

    it('returns to the shortcut while it is there, else to the message’s heading', () => {
      expect(source('MessagesScreen.tsx')).toMatch(
        /heldFrom === 'list'\s*\? \(refs\.current\['row\.held'\] \?\? null\)\s*: \(refs\.current\.heldQueue \?\? headRef\.current\)/u,
      );
    });

    it('counts the 64 it went to in the header, not today’s list', () => {
      expect(draftChip(draftOf(startOf('sentHeldSms', false)))).toBe(countKept('Coming', 64));
    });

    it('is heard as Back on the way to the message, never "Back to Back"', () => {
      expect(source('MessagesScreen.tsx')).toContain(
        '{ label: W.back, onPress: closeHeld, plain: true }',
      );
    });

    it('draws the receipt’s line on a phone and in the iPad pane, with the steps beside it', () => {
      const screen = source('MessagesScreen.tsx');

      expect(screen.match(/\{reachedHow\(m\.open\.of\)\}/gu)).toHaveLength(2);
      expect(screen).toContain('<HeldSteps talk={talk} report={draft.heldReport} />');
    });

    it('leaves the shortcut’s name as its visible label', () => {
      const line = source('HeldPage.tsx').split('export function HeldSentLine')[1] ?? '';

      expect(line).toContain('label={shortcut.label}');
      expect(line).not.toContain('accessibilityLabel');
    });
  });
});

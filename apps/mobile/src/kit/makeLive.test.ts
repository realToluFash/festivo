import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { ApiError } from '@soirely/api-client';
import { describe, expect, it } from 'vitest';

import { EVENT_PHASES, type Translate } from '@soirely/domain';

import {
  PHASE_WORD,
  changedSinceOpening,
  draftRowOf,
  endRefusalOf,
  type LiveOffer,
  type LiveQuestion,
  liveAlertOf,
  pauseRefusalOf,
  refusalOf,
  toldOf,
} from './makeLive.ts';
import { LIVE, W, liveCounted, sayLive } from '../demo/events/EventsWords.ts';
import { W as MW } from '../demo/messages/MessagesWords.ts';
import en from '../i18n/locales/en.json';

const STARTS = '2026-11-14T16:00:00+01:00';
const ENDS = '2026-11-15T02:00:00+01:00';
const BEFORE = new Date('2026-11-15T00:59:59Z');
const AFTER = new Date('2026-11-15T01:00:00Z');

function problem(code: string, extra: Record<string, unknown> = {}): ApiError {
  return new ApiError({
    type: `https://soirely.com/errors/${code}`,
    title: code,
    status: 409,
    ...extra,
  });
}

describe('draftRowOf', () => {
  it('offers Make live on a draft to somebody with events.manage', () => {
    expect(draftRowOf({ status: 'draft', startsAt: STARTS, endsAt: ENDS }, BEFORE, true)).toEqual({
      line: 'guestsBlocked',
      offersMakeLive: true,
    });
  });

  it('shows the line without Make live to somebody without it', () => {
    expect(draftRowOf({ status: 'draft', startsAt: STARTS, endsAt: ENDS }, BEFORE, false)).toEqual({
      line: 'guestsBlocked',
      offersMakeLive: false,
    });
  });

  it('says the end has passed, with no Make live, once it has', () => {
    expect(draftRowOf({ status: 'draft', startsAt: STARTS, endsAt: ENDS }, AFTER, true)).toEqual({
      line: 'endPassed',
      offersMakeLive: false,
    });
  });

  it('tells somebody without it who can change the dates, once the end has passed', () => {
    expect(draftRowOf({ status: 'draft', startsAt: STARTS, endsAt: ENDS }, AFTER, false)).toEqual({
      line: 'endPassedReader',
      offersMakeLive: false,
    });
  });

  it.each(['live', 'paused', 'ended'] as const)(
    'shows nothing on an event that is %s',
    (status) => {
      expect(draftRowOf({ status, startsAt: STARTS, endsAt: ENDS }, BEFORE, true)).toBeNull();
    },
  );
});

describe('changedSinceOpening', () => {
  const unhosted = { status: 'draft' as const, hosts: [] };
  const hosted = { status: 'draft' as const, hosts: ['Tayo'] };

  it('saves when the read on opening still has no host', () => {
    expect(changedSinceOpening(unhosted, unhosted)).toBe(false);
  });

  it('says what it found when somebody else named a host after the page loaded', () => {
    expect(changedSinceOpening(unhosted, hosted)).toBe(true);
  });

  it('says what it found when the event is no longer a Draft', () => {
    expect(changedSinceOpening(unhosted, { status: 'live', hosts: ['Tayo'] })).toBe(true);
  });

  it('only goes live on the retry after its own save went through and going live failed', () => {
    expect(changedSinceOpening(hosted, hosted)).toBe(false);
  });
});

describe('refusalOf', () => {
  it('reads a 409 event_concluded as concluded', () => {
    expect(refusalOf(problem('event_concluded'))).toEqual({ kind: 'concluded' });
  });

  it.each([new Error('offline'), problem('internal_error', { status: 500 })])(
    'reads anything else as failed',
    (error) => {
      expect(refusalOf(error)).toEqual({ kind: 'failed' });
    },
  );
});

describe('PHASE_WORD', () => {
  it('has a word for every declared phase, Happening now its own', () => {
    expect(Object.keys(PHASE_WORD).sort()).toEqual([...EVENT_PHASES].sort());
    expect(PHASE_WORD.happening_now).toBe('eventsScreen.happeningNow');
  });
});

describe('endRefusalOf', () => {
  it('reads a 409 event_state_invalid as changed elsewhere', () => {
    expect(endRefusalOf(problem('event_state_invalid'))).toEqual({ kind: 'changed' });
  });

  it('reads a 409 event_concluded as already over', () => {
    expect(endRefusalOf(problem('event_concluded'))).toEqual({ kind: 'concluded' });
  });

  it.each([new Error('offline'), problem('plan_limit_reached', { status: 403 })])(
    'reads anything else as failed',
    (error) => {
      expect(endRefusalOf(error)).toEqual({ kind: 'failed' });
    },
  );
});

describe('pauseRefusalOf', () => {
  it('reads a 409 event_state_invalid as changed elsewhere', () => {
    expect(pauseRefusalOf(problem('event_state_invalid'))).toEqual({ kind: 'changed' });
  });

  it.each([
    new Error('offline'),
    problem('event_concluded'),
    problem('internal_error', { status: 500 }),
  ])('reads anything else as failed', (error) => {
    expect(pauseRefusalOf(error)).toEqual({ kind: 'failed' });
  });
});

describe('Make live’s alert (sc-48601)', () => {
  const t: Translate = (key: string, values?: Record<string, string | number>) =>
    values == null ? key : `${key} ${JSON.stringify(values)}`;
  const event = { name: 'Ada at 40', hosts: ['Bisi Akindele', 'Kola Mensah'] };
  const question: LiveQuestion = {
    kind: 'confirm',
    askHost: false,
    typed: '',
    error: null,
    notice: null,
    pending: false,
    failed: false,
  };

  it('opens makeLiveEndPassed on event_concluded, with Change dates for somebody who can edit', () => {
    const told = toldOf(refusalOf(problem('event_concluded')), t);

    expect(liveAlertOf(told, event, t, true)).toMatchObject({
      title: 'eventLive.notMadeLive',
      line: 'eventLive.endPassed',
      confirm: { label: 'eventLive.changeDates' },
    });
    expect(liveAlertOf(told, event, t, false)?.confirm).toBeNull();
  });

  it('keeps a failure that is not a refusal in the question, as makeLiveNotMade', () => {
    expect(toldOf(refusalOf(new Error('offline')), t)).toBeNull();
    expect(liveAlertOf({ ...question, failed: true }, event, t, true)).toMatchObject({
      turn: 'question',
      failed: 'eventLive.failed',
      confirm: { label: 'eventLive.makeLive', busy: undefined },
    });
  });

  it('turns Make live and keeps Not yet waiting while it sends, as makeLiveMaking', () => {
    expect(liveAlertOf({ ...question, pending: true }, event, t, true)).toMatchObject({
      keep: { label: 'eventLive.notYet', off: true },
      confirm: { busy: 'eventLive.making' },
    });
  });

  it('asks for Host 1 with no host, and keeps what was typed when somebody else changed it', () => {
    expect(
      liveAlertOf({ ...question, askHost: true, notice: 'stillNoHost' }, event, t, true),
    ).toMatchObject({
      failed: 'eventEdit.changedElsewhere',
      host: { help: 'eventLive.hostExplainer', error: null },
      hostsNow: null,
    });
  });

  it('lists who hosts it now, one per line, once somebody else gave it a host', () => {
    expect(liveAlertOf({ ...question, notice: 'nowHosted' }, event, t, true)).toMatchObject({
      failed: 'eventLive.notSavedChanged',
      host: null,
      hostsNow: { line: 'eventLive.hostsNow', names: ['Bisi Akindele', 'Kola Mensah'] },
    });
  });
});

describe('Make live’s offer to send the invitations (sc-3971)', () => {
  const t: Translate = (key: string, values?: Record<string, string | number>) =>
    values == null ? key : `${key} ${JSON.stringify(values)}`;
  const event = { name: 'Ada at 40', hosts: ['Bisi Akindele'] };
  const offer: LiveOffer = {
    kind: 'offer',
    check: {} as LiveOffer['check'],
    count: 11,
    reached: 10,
    key: 'k1',
    sending: false,
    failed: false,
    ticked: false,
    whatsAppTicked: false,
  };

  it('asks for every guest Not yet invited, says the event is live and where later is', () => {
    expect(liveAlertOf(offer, event, t, true)).toMatchObject({
      turn: 'offer',
      title: 'eventLive.offerTitle {"count":11}',
      line: 'eventLive.isLive {"name":"Ada at 40"}',
      later: 'eventLive.later {"count":11}',
      failedLast: null,
      keep: { label: 'eventLive.notYet', off: false },
      confirm: { label: 'eventLive.sendThem {"count":11}', busy: undefined },
    });
  });

  it('reads Sending… and keeps Not yet waiting while it sends', () => {
    expect(liveAlertOf({ ...offer, sending: true }, event, t, true)).toMatchObject({
      keep: { off: true },
      confirm: { busy: 'eventLive.sending' },
    });
  });

  it('keeps the offer, with Not sent last, after a send that did not arrive', () => {
    expect(liveAlertOf({ ...offer, failed: true }, event, t, true)).toMatchObject({
      turn: 'offer',
      failedLast: 'eventLive.notSent',
      confirm: { label: 'eventLive.sendThem {"count":11}' },
    });
  });

  it('gives the reason with Close alone, and later, when nobody can be reached', () => {
    expect(liveAlertOf({ kind: 'stopped', why: 'nobody', count: 2 }, event, t, true)).toMatchObject(
      {
        title: 'eventLive.cannotTitle {"count":2}',
        reason: 'eventLive.nobody {"count":2}',
        later: 'eventLive.later {"count":2}',
        keep: { label: 'eventLive.close' },
        confirm: null,
      },
    );
  });

  it('says the role no longer sends after a 403, with no line about later', () => {
    expect(
      liveAlertOf({ kind: 'stopped', why: 'forbidden', count: 11 }, event, t, true),
    ).toMatchObject({ reason: 'eventLive.forbidden', later: null, confirm: null });
  });

  it.each([1, 11])(
    'says the event is not available after a 404, to %i, with Close alone and no line about later (sc-125680)',
    (count) => {
      expect(
        liveAlertOf({ kind: 'stopped', why: 'notAvailable', count }, event, t, true),
      ).toMatchObject({
        turn: 'stopped',
        title: `eventLive.cannotTitle {"count":${count}}`,
        line: 'eventLive.isLive {"name":"Ada at 40"}',
        reason: 'eventMessages.failDeleted',
        later: null,
        failedLast: null,
        keep: { label: 'eventLive.close' },
        confirm: null,
      });
      expect(en.eventMessages.failDeleted).toBe(MW.sendRefusedDeleted);
    },
  );

  it('words the offer as the demo has it', () => {
    expect(en.eventLive.offerTitle_other.replace(', number', '')).toBe(
      'Send invitations to {{count}} guests now?',
    );
    expect(liveCounted('offerTitle', 11)).toBe('Send invitations to 11 guests now?');
    expect(liveCounted('send', 1)).toBe(en.eventLive.sendThem_one);
    expect(liveCounted('send', 2)).toBe(en.eventLive.sendThem_other);
    expect(liveCounted('cannotTitle', 2)).toBe(en.eventLive.cannotTitle_other);
    expect(liveCounted('later', 2)).toBe(en.eventLive.later_other);
    expect(liveCounted('later', 1)).toBe(en.eventLive.later_one);
    expect(liveCounted('queued', 10)).toBe('Invitations queued. Sending to 10 guests now.');
    expect(en.eventLive.sending).toBe(LIVE.sending);
    expect(en.eventLive.notSent).toBe(LIVE.notSent);
    expect(en.eventLive.forbidden).toBe(LIVE.forbidden);
    expect(en.eventLive.isLive.replace('{{name}}', 'Ada')).toBe(sayLive.isLive('Ada'));
  });
});

describe('Make live’s words are the demo’s (sc-48601)', () => {
  const DEMO: Record<string, string> = {
    guestsBlocked: W.guestsBlocked,
    makeLive: LIVE.makeLive,
    endPassed: W.endPassed,
    changeDates: W.changeDates,
    confirmTitle: sayLive.confirmTitle('{{name}}'),
    confirmLine: LIVE.confirmLine,
    notYet: LIVE.notYet,
    madeLive: LIVE.madeLive,
    failed: LIVE.failed,
    changedElsewhere: LIVE.changedTitle,
    nowState_live: LIVE.nowLive,
    notMadeLive: LIVE.notMadeLive,
    close: LIVE.close,
    hostExplainer: LIVE.hostExplainer,
    notSavedChanged: LIVE.notSavedChanged,
    hostsNow: LIVE.hostsNow,
    making: LIVE.making,
  };

  it.each(Object.entries(DEMO))('eventLive.%s reads as the demo has it', (key, demo) => {
    expect(en.eventLive[key as keyof typeof en.eventLive]).toBe(demo);
  });

  it('writes every eventLive apostrophe curled, as the demo does', () => {
    const straight = Object.entries(en.eventLive).filter(([, words]) => words.includes("'"));

    expect(straight).toEqual([]);
  });
});

describe('the event page (sc-48601)', () => {
  it('keys EventScreen by the event’s id, so a link to another event starts its page afresh', () => {
    const page = readFileSync(join(__dirname, '../../app/events/[id]/index.tsx'), 'utf8');

    expect(page).toMatch(/<EventScreen\s+key=\{id\}\s+eventId=\{id\}/);
  });
});

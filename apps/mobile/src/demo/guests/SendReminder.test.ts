import { closedOf } from '@soirely/domain';
import { describe, expect, it } from 'vitest';

import { recordOffered } from '../../kit/replyBy.ts';
import {
  type Action,
  type Messages,
  blankDraft,
  draftChip,
  draftLine,
  reduce,
  startOf,
} from '../messages/MessagesModel.ts';
import { SCHEDULE_AT } from '../messages/MessagesSample.ts';
import { PICKABLE } from '../messages/ToSample.ts';
import { shownEvent } from '../events/EventsModel.ts';
import { sampleEvent } from '../events/EventsSample.ts';
import {
  type GuestsState,
  areaStart,
  clockOf,
  eventOf,
  guestOf,
  guestPageInvites,
  guestsAt,
  roleOf,
} from './GuestsModel.ts';
import { leavesTo, remindOffered, stillOpen, wayBackOf } from './SendReminder.ts';

const ENDS = '2026-11-07T15:00:00Z';
const event = (phase: string) => ({ phase, concludedAt: null, endsAt: ENDS });
const at = (iso: string) => new Date(iso);
const run = (m: Messages, ...actions: Action[]) => actions.reduce(reduce, m);

describe('Send reminder on a guest’s details (sc-155983)', () => {
  it('is offered for a guest with no reply, to a member with messages.manage', () => {
    expect(remindOffered('noreply', true, null)).toBe(true);
  });

  it('is not offered for a guest who replied each of the three ways, one not yet invited, a walk-in or a companion held behind their guest', () => {
    for (const kind of ['coming', 'maybe', 'notcoming', 'notyet', 'walkin', 'held'] as const)
      expect(remindOffered(kind, true, null)).toBe(false);
  });

  it('is not offered without messages.manage', () => {
    expect(remindOffered('noreply', false, null)).toBe(false);
  });

  it('is not offered on a Draft, nor on an event finished more than 30 days ago', () => {
    const now = at('2026-11-03T09:41:00Z');

    expect(remindOffered('noreply', true, closedOf(event('draft'), now))).toBe(false);
    expect(
      remindOffered('noreply', true, closedOf(event('finished'), at('2026-12-08T09:41:00Z'))),
    ).toBe(false);
  });

  it('is offered on a paused event, and on one finished up to 30 days ago', () => {
    expect(
      remindOffered('noreply', true, closedOf(event('paused'), at('2026-11-03T09:41:00Z'))),
    ).toBe(true);
    expect(
      remindOffered('noreply', true, closedOf(event('finished'), at('2026-12-06T15:00:00Z'))),
    ).toBe(true);
  });

  it('opens New message with that guest alone chosen, To reading Choose guests · 1, Subject and Message blank', () => {
    const m = run(startOf(null, false), { type: 'remind', name: 'Dr Emeka Nwosu' });
    const draft = m.draft ?? blankDraft();
    const emeka = PICKABLE.find((guest) => guest.name === 'Dr Emeka Nwosu');

    expect(m.open).toEqual({ kind: 'draft' });
    expect(draft.audience).toEqual({
      kind: 'who',
      conditions: [],
      pick: 'chosen',
      chosen: [emeka?.id],
    });
    expect(draftChip(draft)).toBe('Choose guests · 1');
    expect(draftLine(draft)).toBe('To Choose guests · 1 · not sent yet');
    expect(draftLine({ ...draft, at: SCHEDULE_AT })).toMatch(/^To Choose guests · 1 · /);
    expect(draft.subject).toBe('');
    expect(draft.body).toBe('');
  });

  it('starts a fresh message rather than writing over one half-written in Messages', () => {
    const half = run(
      startOf(null, false),
      { type: 'newMessage' },
      { type: 'body', text: 'Parking is on Bell Street' },
    );
    const m = run(half, { type: 'remind', name: 'Nadia Haddad' });

    expect(m.draft?.body).toBe('');
    expect(draftChip(m.draft ?? blankDraft())).toBe('Choose guests · 1');
  });

  it('is offered after the Reply by date, and sending it leaves their reply closed', () => {
    const sent = run(
      startOf(null, false),
      { type: 'remind', name: 'Dr Emeka Nwosu' },
      { type: 'subject', text: 'Saturday' },
      { type: 'body', text: 'Hoping you can make it' },
      { type: 'send' },
    );

    expect(guestOf('repliesClosed')).toBe('emeka');
    expect(sent.draft?.step).toBe('check');
    expect(areaStart('repliesClosed').replies).toBe('closed');
  });

  it('shows on the demo’s states as the boards caption them', () => {
    const offered = (state: GuestsState) => {
      const now = clockOf(state);
      const sample = sampleEvent(eventOf(state));
      const guest = guestsAt(state).find((g) => g.key === guestOf(state));
      if (sample == null || guest == null) throw new Error(`${state} opens nobody`);

      return remindOffered(
        guest.kind,
        roleOf(state) === 'owner',
        closedOf(shownEvent(sample, now), now),
      );
    };

    for (const state of ['guest', 'repliesClosed', 'remindPaused', 'remindFinished'] as const)
      expect(offered(state), state).toBe(true);
    for (const state of [
      'guestComing',
      'remindMaybe',
      'remindNotComing',
      'notYetInvited',
      'remindWalkIn',
      'guestViewer',
      'draftLink',
      'remindLongFinished',
    ] as const)
      expect(offered(state), state).toBe(false);
  });
});

describe('The way back from a reminder (sc-155983)', () => {
  const reminded = () => {
    const before = startOf(null, false);
    const m = reduce(before, { type: 'remind', name: 'Dr Emeka Nwosu' });

    return { m, way: wayBackOf('emeka', before, m) };
  };

  it('returns to the guest from their reminder, before and after it is sent', () => {
    const { m, way } = reminded();
    const sent = run(
      m,
      { type: 'subject', text: 'Saturday' },
      { type: 'body', text: 'Hoping you can make it' },
      { type: 'send' },
    );

    expect(leavesTo(way, m)).toBe('emeka');
    expect(leavesTo(way, sent)).toBe('emeka');
  });

  it('gives a New message opened after it the usual way back to Messages', () => {
    const { m, way } = reminded();
    let sent = run(
      m,
      { type: 'subject', text: 'Saturday' },
      { type: 'body', text: 'Hoping you can make it' },
      { type: 'send' },
      { type: 'confirm' },
    );
    for (let tick = 0; tick < 60 && sent.draft?.step !== 'sent'; tick += 1)
      sent = reduce(sent, { type: 'tick' });

    expect(sent.draft?.step).toBe('sent');
    expect(leavesTo(way, run(sent, { type: 'newMessage' }))).toBeNull();
  });

  it('keeps it when New reopens the reminder still being written, as New reopens any half-written message', () => {
    const { m, way } = reminded();

    expect(leavesTo(way, run(m, { type: 'open', open: null }, { type: 'newMessage' }))).toBe(
      'emeka',
    );
  });

  it('is not given to the Messages list, nor to a reminder for a guest Choose guests doesn’t list', () => {
    const { m, way } = reminded();
    const before = startOf(null, false);

    expect(leavesTo(way, run(m, { type: 'open', open: null }))).toBeNull();
    expect(leavesTo(null, m)).toBeNull();
    expect(wayBackOf('emeka', before, before)).toBeNull();
  });

  it('lasts while the guest’s details stay open, and ends once they close or another guest opens', () => {
    const { way } = reminded();

    expect(stillOpen(way, 'emeka')).toBe(way);
    expect(stillOpen(way, null)).toBeNull();
    expect(stillOpen(way, 'nadia')).toBeNull();
    expect(stillOpen(null, 'emeka')).toBeNull();
  });

  it('chooses Yusuf Ibrahim, once marked as invited, and nobody, with To at Choose guests, for a name Choose guests doesn’t list', () => {
    const yusuf = PICKABLE.find((guest) => guest.name === 'Yusuf Ibrahim');
    const audience = (name: string) =>
      reduce(startOf(null, false), { type: 'remind', name }).draft?.audience;
    const nobody = reduce(startOf(null, false), { type: 'remind', name: 'Nobody On The List' });

    expect(yusuf).toBeDefined();
    expect(audience('Yusuf Ibrahim')).toEqual({
      kind: 'who',
      conditions: [],
      pick: 'chosen',
      chosen: [yusuf?.id],
    });
    expect(nobody.draft?.audience).toEqual({
      kind: 'who',
      conditions: [],
      pick: 'chosen',
      chosen: [],
    });
    expect(draftChip(nobody.draft ?? blankDraft())).toBe('Choose guests');
  });
});

describe('Record a reply on a guest’s details while the event is paused (sc-203067)', () => {
  const phaseAt = (state: GuestsState) => {
    const sample = sampleEvent(eventOf(state));
    if (sample == null) throw new Error(`${state} opens no event`);

    return shownEvent(sample, clockOf(state)).phase;
  };

  it('is absent for a guest who has not replied, one not yet invited, one who replied and one whose reply was reopened', () => {
    for (const [state, kind] of [
      ['remindPaused', 'noreply'],
      ['pausedNotYet', 'notyet'],
      ['pausedLink', 'coming'],
      ['pausedReopened', 'noreply'],
    ] as const) {
      expect(guestsAt(state).find((g) => g.key === guestOf(state))?.kind, state).toBe(kind);
      expect(phaseAt(state), state).toBe('paused');
      expect(recordOffered(phaseAt(state), true), state).toBe(false);
    }
  });

  it('is offered on a Live event to a member who manages guests, and to nobody else', () => {
    expect(phaseAt('guest')).toBe('live');
    expect(recordOffered('live', true)).toBe(true);
    expect(recordOffered('live', false)).toBe(false);
  });

  it('offers copy and mark as invited only when the member can invite', () => {
    for (const [state, invites] of [
      ['pausedNotYet', false],
      ['notYetInvited', true],
    ] as const) {
      expect(guestsAt(state).find((g) => g.key === guestOf(state))?.kind, state).toBe('notyet');
      expect(guestPageInvites(phaseAt(state), roleOf(state)), state).toBe(invites);
    }

    expect(guestPageInvites('finished', 'owner')).toBe(false);
    expect(guestPageInvites('live', 'viewer')).toBe(false);
  });
});

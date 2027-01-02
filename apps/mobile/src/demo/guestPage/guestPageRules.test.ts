import type { GuestDetails } from '@soirely/api-client';
import { shownReply } from '@soirely/domain';
import { describe, expect, it } from 'vitest';

import { named } from '../guestList/guestListSample.ts';
import {
  type Stands,
  type Told,
  agreed,
  columnsOf,
  invited,
  linkSent,
  markedOf,
  menuOf,
  nextStep,
  notInvited,
  noticesOf,
  offers,
  recorded,
  relinked,
  reopened,
  seatHelp,
  seatSaidOf,
  sectionsOf,
  shortcutOf,
  sinceStart,
  unmarkFailure,
} from './guestPageRules.ts';
import {
  BISI,
  CAMILLE,
  EMEKA,
  FOLASADE,
  INES,
  JAMAL,
  LISTED,
  SOPHIE,
  detailsOf,
} from './guestPageSample.ts';
import { STARTS, standsOf } from './guestPageStates.ts';

const guest = (name: string, draft = false): GuestDetails => {
  const listed = named(name, LISTED);
  if (listed == null) throw new Error(`${name} is not on the list`);

  return detailsOf(listed, draft);
};
const MANAGER: Stands = {
  manages: true,
  messages: true,
  seats: true,
  phase: 'live',
  replyBy: '2026-11-04',
  closedOn: null,
};
const CLOSED: Stands = { ...MANAGER, closedOn: '2026-11-04' };
const PAUSED: Stands = { ...MANAGER, phase: 'paused' };
const DRAFT: Stands = { ...MANAGER, phase: 'draft' };
const MESSAGES: Stands = { ...MANAGER, manages: false, seats: false };
const VIEWER: Stands = { ...MESSAGES, messages: false };
const AT = '2026-11-05T09:41:00Z';
const HOST = 'Folake Adeyemi';
const TOLD: Told = { answer: 'coming', how: 'phone', companions: new Set(), holder: true };

describe('the one next step', () => {
  it('is what the guest is waiting on', () => {
    expect(nextStep(guest(EMEKA), MANAGER)).toBe('record');
    expect(nextStep(guest(BISI), MANAGER)).toBe('markInvited');
    for (const name of [INES, FOLASADE, CAMILLE])
      expect(nextStep(guest(name), MANAGER), name).toBeNull();
  });

  it('opens replies again once they have closed, and leaves that to the notice', () => {
    expect(nextStep(guest(EMEKA), CLOSED)).toBe('reopenFirst');
    expect(nextStep(guest(INES), CLOSED)).toBe('reopenChange');
    expect(nextStep(guest(FOLASADE), CLOSED)).toBe('reopenChange');
    expect(shortcutOf(guest(EMEKA), CLOSED)).toBeNull();
    expect(nextStep(guest(BISI), CLOSED)).toBe('markInvited');
  });

  it('is Record a reply on a reply reopened, answered or not', () => {
    for (const name of [EMEKA, INES])
      expect(shortcutOf(reopened(guest(name), HOST, AT), CLOSED), name).toBe('record');
  });

  it('is never Record a reply while the event is paused, and inviting waits too', () => {
    expect(nextStep(guest(EMEKA), PAUSED)).toBeNull();
    expect(nextStep(guest(BISI), PAUSED)).toBeNull();
  });

  it('is for a member who manages guests', () => {
    for (const stands of [MESSAGES, VIEWER])
      for (const name of [EMEKA, BISI, INES])
        for (const closedOn of [null, '2026-11-04'])
          expect(nextStep(guest(name), { ...stands, closedOn })).toBeNull();
  });
});

describe('the guest’s menu', () => {
  it('holds what each guest can have done to them, in the boards’ groups', () => {
    expect(menuOf(guest(INES), MANAGER)).toEqual([['edit'], ['record'], ['copy', 'replace']]);
    expect(menuOf(guest(EMEKA), MANAGER)).toEqual([
      ['edit'],
      ['record', 'remind'],
      ['copy', 'replace', 'unmark'],
      ['agree'],
    ]);
    expect(menuOf(guest(BISI), MANAGER)).toEqual([
      ['edit'],
      ['markInvited', 'record'],
      ['copy', 'replace'],
    ]);
  });

  it('has the reopening action in place of Record a reply once replies close', () => {
    expect(menuOf(guest(EMEKA), CLOSED)).toEqual([
      ['edit'],
      ['reopenFirst', 'remind'],
      ['copy', 'replace', 'unmark'],
      ['agree'],
    ]);
    expect(menuOf(guest(INES), CLOSED)[1]).toEqual(['reopenChange']);
    expect(menuOf(reopened(guest(EMEKA), HOST, AT), CLOSED)[1]).toEqual(['record', 'remind']);
  });

  it('has neither Record a reply nor the link to copy while paused, and still the reminder', () => {
    expect(menuOf(guest(EMEKA), PAUSED)).toEqual([
      ['edit'],
      ['remind'],
      ['replace', 'unmark'],
      ['agree'],
    ]);
  });

  it('is Edit and Replace link alone in a draft', () => {
    expect(menuOf(guest(INES, true), DRAFT)).toEqual([['edit'], ['replace']]);
  });

  it('always holds the next step', () => {
    for (const stands of [MANAGER, CLOSED, PAUSED, MESSAGES, VIEWER])
      for (const name of [INES, EMEKA, BISI, FOLASADE]) {
        const step = nextStep(guest(name), stands);

        if (step != null) expect(offers(menuOf(guest(name), stands), step)).toBe(true);
      }
  });

  it('is one row for a member with messages alone, after replies close and while paused too', () => {
    for (const stands of [
      MESSAGES,
      { ...MESSAGES, closedOn: '2026-11-04' },
      { ...MESSAGES, phase: 'paused' as const },
    ])
      expect(menuOf(guest(EMEKA), stands)).toEqual([['remind']]);
  });

  it('is empty where the member can do nothing', () => {
    expect(menuOf(guest(INES), MESSAGES)).toEqual([]);
    expect(menuOf(guest(BISI), MESSAGES)).toEqual([]);
    for (const name of [INES, EMEKA, BISI]) expect(menuOf(guest(name), VIEWER)).toEqual([]);
  });

  it('keeps Mark as not invited to a mark made by hand on a guest who has not replied', () => {
    const marked = invited(guest(BISI), 'email', HOST, AT);

    expect(offers(menuOf(marked, MANAGER), 'unmark')).toBe(true);
    expect(offers(menuOf(guest(INES), MANAGER), 'unmark')).toBe(false);
    expect(offers(menuOf(recorded(marked, TOLD, HOST, AT), MANAGER), 'unmark')).toBe(false);
  });
});

describe('the notices', () => {
  it('carries the reopening for a member who can, and only says so to one who cannot', () => {
    expect(noticesOf(guest(EMEKA), CLOSED, false)).toEqual([
      { kind: 'closed', on: '2026-11-04', fix: 'reopenFirst' },
    ]);
    expect(noticesOf(guest(INES), CLOSED, false)).toEqual([
      { kind: 'closed', on: '2026-11-04', fix: 'reopenChange' },
    ]);
    expect(noticesOf(guest(EMEKA), { ...VIEWER, closedOn: '2026-11-04' }, false)).toEqual([
      { kind: 'closed', on: '2026-11-04', fix: null },
    ]);
  });

  it('says who reopened, with nothing left to press', () => {
    expect(noticesOf(reopened(guest(EMEKA), HOST, AT), CLOSED, false)).toEqual([
      { kind: 'reopened', by: HOST, at: AT },
    ]);
  });

  it('says nothing of replies to a guest nobody has invited', () => {
    expect(noticesOf(guest(BISI), CLOSED, false)).toEqual([]);
  });

  it('tells of a reported link where it can be replaced', () => {
    expect(noticesOf(guest(INES), MANAGER, true)).toEqual([{ kind: 'reported' }]);
    expect(offers(menuOf(guest(INES), MANAGER), 'replace')).toBe(true);
    expect(noticesOf(guest(INES), VIEWER, true)).toEqual([]);
  });
});

describe('on the day (sc-190519)', () => {
  const LONDON = { startsAt: '2026-11-05T18:00:00Z', timeZone: 'Europe/London' };
  const LAGOS = { startsAt: '2026-11-05T23:30:00Z', timeZone: 'Africa/Lagos' };
  const STARTED: Stands = { ...CLOSED, onDay: true, startedOn: '2026-11-05' };
  const VIEWING: Stands = {
    ...VIEWER,
    closedOn: '2026-11-04',
    onDay: true,
    startedOn: '2026-11-05',
  };
  const noReply = guest(EMEKA);
  const coming = guest(INES);
  const SEAT = { table: 'Table 5', seat: 2, section: null };

  it('begins with the first day where the event is, and starts at its own hour', () => {
    expect(sinceStart(LONDON, '2026-11-04T23:59:59Z')).toEqual({});
    expect(sinceStart(LONDON, '2026-11-05T00:00:00Z')).toEqual({ onDay: true });
    expect(sinceStart(LONDON, '2026-11-05T17:59:59Z')).toEqual({ onDay: true });
    expect(sinceStart(LONDON, '2026-11-05T18:00:00Z')).toEqual({
      onDay: true,
      startedOn: '2026-11-05',
    });
  });

  it('takes the day from the event’s time zone, not from the reader’s', () => {
    expect(sinceStart(LAGOS, '2026-11-05T22:59:59Z')).toEqual({});
    expect(sinceStart(LAGOS, '2026-11-05T23:00:00Z')).toEqual({ onDay: true });
    expect(sinceStart(LAGOS, '2026-11-05T23:30:00Z')).toEqual({
      onDay: true,
      startedOn: '2026-11-06',
    });
    expect(sinceStart({ ...LAGOS, startsAt: null }, '2026-11-06T00:00:00Z')).toEqual({});
  });

  it('still reopens replies on the first day, until the event starts', () => {
    const morning: Stands = { ...CLOSED, onDay: true };

    expect(nextStep(noReply, morning)).toBe('reopenFirst');
    expect(offers(menuOf(coming, morning), 'reopenChange')).toBe(true);
  });

  it.each([
    ['nobody has answered', noReply],
    ['they are coming', coming],
    ['they are not coming', guest(CAMILLE)],
  ])('has the notice record a reply once it starts, and nothing else: %s', (_, who) => {
    expect(noticesOf(who, STARTED, false)).toEqual([
      { kind: 'closed', on: '2026-11-04', fix: 'record' },
    ]);
    expect(shortcutOf(who, STARTED)).toBeNull();
    expect(offers(menuOf(who, STARTED), 'record')).toBe(true);
    expect(offers(menuOf(who, STARTED), 'reopenFirst')).toBe(false);
    expect(offers(menuOf(who, STARTED), 'reopenChange')).toBe(false);
  });

  it('closes a reply that was reopened, and an event with no deadline, from the day it starts', () => {
    const again = reopened(noReply, HOST, AT);
    const undated: Stands = { ...MANAGER, onDay: true, startedOn: '2026-11-05' };
    const closed = [{ kind: 'closed', on: '2026-11-05', fix: 'record' }];

    expect(noticesOf(again, STARTED, false)).toEqual(closed);
    expect(noticesOf(noReply, undated, false)).toEqual(closed);
    expect(shortcutOf(again, STARTED)).toBeNull();
    expect(noticesOf(again, { ...CLOSED, onDay: true }, false)).toMatchObject([
      { kind: 'reopened' },
    ]);
  });

  it('only says so to a member who cannot record, and while the event is paused', () => {
    const closed = [{ kind: 'closed', on: '2026-11-04', fix: null }];

    expect(noticesOf(noReply, VIEWING, false)).toEqual(closed);
    expect(noticesOf(noReply, { ...STARTED, phase: 'paused' }, false)).toEqual(closed);
    expect(offers(menuOf(noReply, { ...STARTED, phase: 'paused' }), 'record')).toBe(false);
  });

  it('says of a guest’s seat only what is owed from the first day on', () => {
    expect(seatSaidOf(coming, CLOSED, null)).toBeNull();
    expect(seatSaidOf(coming, STARTED, null)).toBe('missing');
    expect(seatSaidOf(coming, STARTED, SEAT)).toBe('seated');
    expect(seatSaidOf(noReply, STARTED, null)).toBe('waiting');
    expect(seatSaidOf(guest(FOLASADE), STARTED, null)).toBe('waiting');
    expect(seatSaidOf(coming, { ...STARTED, unplanned: true }, null)).toBeNull();
  });

  it('says it to a member who can only look', () => {
    expect(seatSaidOf(coming, VIEWING, null)).toBe('missing');
  });

  it('takes the seat line and the Seat row away with a decline', () => {
    const declined = recorded(
      coming,
      { answer: 'notComing', how: 'phone', companions: new Set(), holder: true },
      HOST,
      AT,
    );

    expect(sectionsOf(coming, STARTED, { conversation: false })).toContain('seat');
    expect(seatSaidOf(declined, STARTED, SEAT)).toBeNull();
    expect(sectionsOf(declined, STARTED, { conversation: false })).not.toContain('seat');
  });

  it('owes no seat to a household’s holder who stays away while others come', () => {
    const household = guest(SOPHIE);
    const away = recorded(
      household,
      {
        answer: 'coming',
        how: 'phone',
        companions: new Set(household.companions.map(({ id }) => id)),
        holder: false,
      },
      HOST,
      AT,
    );

    expect(seatSaidOf(away, STARTED, null)).toBeNull();
    expect(sectionsOf(away, STARTED, { conversation: false })).not.toContain('seat');
  });
});

describe('a new link (sc-190519)', () => {
  it('is no longer unsent once it is on its way, and an old one is left alone', () => {
    const replaced = relinked(guest(INES), AT);

    expect(replaced.linkReplacement).toEqual({ at: AT, notice: 'unsent' });
    expect(linkSent(replaced).linkReplacement).toEqual({ at: AT, notice: 'pending' });
    expect(linkSent(guest(INES))).toEqual(guest(INES));
  });
});

describe('the sections', () => {
  const all = { conversation: true };
  const none = { conversation: false };

  it('come in the story’s order', () => {
    expect(sectionsOf(guest(INES), MANAGER, all)).toEqual([
      'needs',
      'companions',
      'seat',
      'conversation',
      'contact',
      'who',
      'invitation',
      'reply',
    ]);
  });

  it('leave out what the guest has none of', () => {
    expect(sectionsOf(guest(BISI), MANAGER, none)).toEqual([
      'needs',
      'seat',
      'contact',
      'who',
      'invitation',
    ]);
    expect(sectionsOf(guest(CAMILLE), MANAGER, none)).not.toContain('seat');
  });

  it('leave out what only a member who manages guests is sent', () => {
    expect(sectionsOf(guest(INES), VIEWER, all)).toEqual([
      'companions',
      'seat',
      'who',
      'invitation',
      'reply',
    ]);
  });

  it('turn to a second column at Contact', () => {
    expect(columnsOf(sectionsOf(guest(EMEKA), MANAGER, none))).toEqual([
      ['needs', 'companions', 'seat'],
      ['contact', 'who', 'invitation'],
    ]);
    expect(columnsOf(sectionsOf(guest(INES), VIEWER, none))[1][0]).toBe('who');
  });
});

describe('the seat’s help line', () => {
  const seat = { table: 'Table 3', seat: 5, section: 'Near the stage' };

  it('names the invitation holder where somebody comes with them, seated or not', () => {
    expect(seatHelp(guest(EMEKA), null, 'Round table')).toEqual([EMEKA]);
    expect(seatHelp(guest(SOPHIE), seat, 'Round table')).toEqual([
      SOPHIE,
      'Near the stage · Round table',
    ]);
  });

  it('names nobody for a guest on their own', () => {
    expect(seatHelp(guest(BISI), null, 'Round table')).toEqual([]);
    expect(seatHelp(guest(BISI), seat, 'Round table')).toEqual(['Near the stage · Round table']);
  });
});

describe('the marked companion', () => {
  const [layla, unnamed] = guest(JAMAL).companions.map((one) => one.id);

  it('is the one whose row was pressed, named or not, and nobody from the guest’s own row', () => {
    expect(markedOf(guest(JAMAL), layla ?? null)).toBe(layla);
    expect(markedOf(guest(JAMAL), unnamed ?? null)).toBe(unnamed);
    expect(markedOf(guest(JAMAL), null)).toBeNull();
    expect(markedOf(guest(INES), layla ?? null)).toBeNull();
  });

  it('stays through everything done on the page', () => {
    const [adanna] = guest(EMEKA).companions.map((one) => one.id);
    const told = agreed(
      relinked(reopened(recorded(guest(EMEKA), TOLD, HOST, AT), HOST, AT), AT),
      'byPhone',
      HOST,
      AT,
    );

    expect(markedOf(told, adanna ?? null)).toBe(adanna);
  });
});

describe('a change that did not go through', () => {
  it('names the menu’s row only while the menu has it', () => {
    expect(unmarkFailure(menuOf(guest(EMEKA), MANAGER))).toEqual(['stillInvited', 'selectAgain']);
    expect(unmarkFailure(menuOf(guest(EMEKA), PAUSED))).toEqual(['stillInvited', 'selectAgain']);
    expect(unmarkFailure(menuOf(guest(INES), MANAGER))).toEqual(['stillInvited']);
  });

  it('has a state where the guest is still invited and the menu’s row has gone', () => {
    const start = STARTS['not-saved-no-retry'];
    const sent = start.told(guest(start.guest));

    expect(shownReply(sent)).toBe('noReply');
    expect(unmarkFailure(menuOf(sent, standsOf(start)))).toEqual(['stillInvited']);
  });
});

describe('what each action leaves', () => {
  it('records a reply as the host’s, and brings only the companions ticked', () => {
    const [layla] = guest(JAMAL).companions.map((one) => one.id);
    const told = recorded(
      guest(JAMAL),
      { ...TOLD, companions: new Set(layla == null ? [] : [layla]) },
      HOST,
      AT,
    );

    expect(told.replyRecorded).toEqual({ by: HOST, how: 'phone' });
    expect(told.whatsAppReplySource).toBeUndefined();
    expect(told.companions.map((one) => one.state)).toEqual(['coming', 'notComing']);
  });

  it('holds companions while their guest is not coming, except in a household', () => {
    const away = { ...TOLD, answer: 'notComing' } as const;

    expect(recorded(guest(JAMAL), away, HOST, AT).companions.map((one) => one.state)).toEqual([
      'held',
      'held',
    ]);
    expect(recorded(guest(SOPHIE), away, HOST, AT).companions.map((one) => one.state)).toEqual([
      'notComing',
    ]);
  });

  it('counts a guest whose reply is recorded as invited', () => {
    const told = recorded(guest(BISI), TOLD, HOST, AT);

    expect(shownReply(told)).toBe('coming');
    expect(told.invitation).toEqual({ at: AT, how: 'reply', by: null });
  });

  it('takes a mark back to Not yet invited', () => {
    expect(shownReply(notInvited(guest(EMEKA)))).toBe('notYetInvited');
    expect(notInvited(guest(EMEKA)).companions[0]?.state).toBe('notYetInvited');
  });

  it('takes the agreement out of the menu once it is recorded', () => {
    expect(offers(menuOf(agreed(guest(EMEKA), 'inPerson', HOST, AT), MANAGER), 'agree')).toBe(
      false,
    );
  });
});

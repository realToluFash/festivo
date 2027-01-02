import type { OrganisationMember, OwnerClaimBanner, RecoveryRequest } from '@soirely/api-client';
import { formatDay } from '@soirely/domain';
import { init, t } from 'i18next';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import en from '../i18n/locales/en.json';

import { membersListOf } from '../test-members.ts';
import {
  membersCard,
  membersCounts,
  memberLine,
  memberTag,
  personInFront,
  whenDay,
} from './membersSummary.ts';

beforeAll(() =>
  init({
    lng: 'en',
    resources: { en: { translation: en } },
    interpolation: { escapeValue: false },
  }),
);

function member(
  id: string,
  name: string,
  status: OrganisationMember['status'] = 'active',
  more: Partial<OrganisationMember> = {},
): OrganisationMember {
  return {
    id,
    user: { id: `user_${id}`, name, email: `${id}@ire.events` },
    role: { id: 'role_member', seededAs: 'member', name: null },
    status,
    former: status === 'left_or_removed' ? 'left' : null,
    channel: 'domain',
    message: null,
    since: '2026-10-19T09:00:00Z',
    removesAt: null,
    invitedBy: null,
    invitedAt: null,
    self: false,
    history: [],
    suspension: null,
    alsoMemberOf: null,
    ...more,
  };
}

const people = [
  member('folake', 'Folake Adeyemi', 'active', { self: true }),
  member('priya', 'Priya Shah'),
  member('marta', 'Marta Silva', 'suspended'),
  member('lucia', 'Lucía Gómez', 'pending_approval'),
  member('daniel', 'Daniel Kim', 'left_or_removed'),
];

const card = ({
  members = people,
  ...over
}: Partial<Parameters<typeof membersCard>[0]> & { members?: OrganisationMember[] } = {}) =>
  membersCard({
    t,
    list: membersListOf(members),
    manages: true,
    organisation: 'Ire Events',
    said: null,
    claim: null,
    ...over,
  });

function asking(id: string, name: string, more: Partial<RecoveryRequest> = {}): RecoveryRequest {
  return {
    id,
    userId: `user_${id}`,
    name,
    email: `${id}@ire.events`,
    provedPhone: true,
    own: false,
    organisations: ['Ire Events'],
    organisationIds: ['org_ire'],
    askedAt: '2026-11-03T17:05:00+00:00',
    asked: 'Tuesday, Nov 3 at 18:05 WAT',
    expiresAt: '2026-11-10T17:05:00+00:00',
    expires: 'Tuesday, Nov 10 at 18:05 WAT',
    ...more,
  };
}

const kofi = asking('kofi', 'Kofi Mensah');
const priya = asking('priya', 'Priya Shah', { provedPhone: false });

describe("Members' card with requests to get back in (sc-30894)", () => {
  it('counts both kinds, says each on its line, and answers the oldest request to get back in first', () => {
    const shown = card({ recovery: [kofi, priya] });

    expect(shown.says).toBe('3 people · 3 waiting');
    expect(shown.line).toBe('2 to get back in · 1 to join');
    expect(shown.step).toEqual({
      label: 'Answer Kofi Mensah',
      does: { does: 'answerRecovery', request: 'kofi' },
    });
  });

  it('has no second line while only one kind waits', () => {
    const shown = card({
      members: people.filter((one) => one.status !== 'pending_approval'),
      recovery: [kofi],
    });

    expect(shown.says).toBe('3 people · 1 waiting');
    expect(shown.line).toBeNull();
  });

  it('says an approval, takes the focus with it, and moves the step to the next request', () => {
    const shown = card({
      said: { kind: 'recoveryApproved', name: 'Kofi Mensah' },
      recovery: [priya],
    });

    expect(shown.says).toBe('Kofi Mensah’s two-factor is off.');
    expect(shown.line).toBe('They’re emailed now, and every session they had has ended.');
    expect(shown.step?.label).toBe('Answer Priya Shah');
    expect(shown.takesFocus).toBe(true);
    expect(shown.readsOut).toBe(false);
  });

  it('says a turn-down, and goes back to the request to join once none is left', () => {
    const shown = card({ said: { kind: 'recoveryTurnedDown', name: 'Kofi Mensah' } });

    expect(shown.says).toBe('Kofi Mensah’s request is turned down.');
    expect(shown.line).toBe('Two-factor stays on for them, and they’re emailed.');
    expect(shown.step?.does).toEqual({ does: 'answer', member: 'lucia' });
  });

  it('after a removal, still answers the requests to get back in first', () => {
    const shown = card({ said: { kind: 'removed', name: 'Priya Shah' }, recovery: [kofi] });

    expect(shown.step?.label).toBe('Answer Kofi Mensah');
  });

  it('shows nothing of them to somebody who does not manage members', () => {
    const shown = card({ manages: false, recovery: [kofi] });

    expect(shown.says).toBe('3 people');
    expect(shown.step).toBeNull();
  });
});

describe("Members' card", () => {
  it('says how many people and how many wait, with answering the oldest as its step', () => {
    const shown = card();

    expect(shown.says).toBe('3 people · 1 waiting');
    expect(shown.step).toEqual({
      label: 'Answer Lucía Gómez',
      does: { does: 'answer', member: 'lucia' },
    });
    expect(shown.faces).toHaveLength(3);
  });

  it('has no step and counts nobody waiting for somebody who does not manage members', () => {
    const shown = card({ manages: false });

    expect(shown.says).toBe('3 people');
    expect(shown.step).toBeNull();
  });

  it('says who joined, and offers to see them', () => {
    const shown = card({
      said: { kind: 'approved', member: 'lucia', name: 'Lucía Gómez', role: 'Member' },
    });

    expect(shown.says).toBe('Lucía Gómez joined as Member');
    expect(shown.step?.does).toEqual({ does: 'seePerson', member: 'lucia' });
    expect(shown.readsOut).toBe(true);
  });

  it('says who was removed, and still offers the waiting request first', () => {
    const shown = card({ said: { kind: 'removed', name: 'Priya Shah' } });

    expect(shown.says).toBe('Priya Shah was removed');
    expect(shown.line).toContain('Their events stay with Ire Events.');
    expect(shown.step?.does).toEqual({ does: 'answer', member: 'lucia' });
  });

  it("says who leads a removed member's events now, by name or as you", () => {
    const toPriya = card({
      said: { kind: 'removed', name: 'Femi Ade', handed: { to: 'Priya Shah', count: 2 } },
    });
    const toYou = card({
      said: { kind: 'removed', name: 'Femi Ade', handed: { to: null, count: 1 } },
    });

    expect(toPriya.line).toBe(
      'Their 2 events are now led by Priya Shah, who is emailed the list. They are listed under Former, with everything they did kept.',
    );
    expect(toYou.line).toBe(
      'Their 1 event is now led by you. They are listed under Former, with everything they did kept.',
    );
  });

  it('says the organisation has no active owner, with Become the owner as its step', () => {
    const claim: OwnerClaimBanner = {
      state: 'no_owner',
      domain: 'ire.events',
      claim: null,
      stopped: null,
      lapsed: null,
    };
    const shown = card({ claim });

    expect(shown.says).toBe('Ire Events has no active owner');
    expect(shown.line).toBe(
      'Events, guests and your permissions keep working. Only Owner actions, such as billing, wait for an owner.',
    );
    expect(shown.step?.label).toBe('Become the owner');
  });

  const deadline = (written: string) => ({ at: '2026-11-13T08:41:00Z', written });
  const banner = (over: Partial<OwnerClaimBanner>): OwnerClaimBanner => ({
    state: 'open',
    domain: 'ire.events',
    claim: null,
    stopped: null,
    lapsed: null,
    ...over,
  });
  const claimBy = (mine: boolean, passes: string | null): OwnerClaimBanner['claim'] => ({
    id: 'claim_1',
    claimant: { id: 'user_ana', name: 'Ana Souza', email: 'ana.souza@ire.events' },
    mine,
    domain: 'ire.events',
    record: null,
    startedAt: deadline('8 November 2026 at 09:41 WAT'),
    lapsesAt: deadline('15 November 2026 at 16:20 WAT'),
    foundAt: passes == null ? null : deadline('10 November 2026 at 09:41 WAT'),
    passesAt: passes == null ? null : deadline(passes),
  });

  it('says a found claim of your own passes to you, with no step on the card', () => {
    const shown = card({
      claim: banner({ state: 'found', claim: claimBy(true, '13 November 2026 at 09:41 WAT') }),
    });

    expect(shown.says).toBe('Record found');
    expect(shown.line).toBe('Ownership passes to you on 13 November 2026 at 09:41 WAT.');
    expect(shown.step).toBeNull();
  });

  it("names the admin becoming the owner, with their record's state as the line", () => {
    const unfound = card({ claim: banner({ claim: claimBy(false, null) }) });
    const found = card({
      claim: banner({ state: 'found', claim: claimBy(false, '12 November 2026 at 16:20 WAT') }),
    });

    expect(unfound.says).toBe('Ana Souza is becoming the owner');
    expect(unfound.line).toBe(
      'Their DNS record has not been found yet. Without it, the claim lapses on 15 November 2026 at 16:20 WAT.',
    );
    expect(found.says).toBe('Ana Souza is becoming the owner');
    expect(found.line).toBe(
      'Their record is found. Ownership passes on 12 November 2026 at 16:20 WAT.',
    );
  });

  it('says you stopped the claim, and to anyone else that the organisation has no active owner', () => {
    const stopped = {
      by: 'user_folake',
      claimant: 'Ana Souza',
      mine: true,
      at: deadline('10 November 2026 at 10:00 WAT'),
    };
    const yours = card({ claim: banner({ state: 'closed', stopped }) });
    const closed = card({
      claim: banner({ state: 'closed', stopped: { ...stopped, mine: false } }),
    });

    expect(yours.says).toBe('You stopped Ana Souza’s claim');
    expect(yours.line).toBe(
      'Everybody who was told is emailed. Only Soirely support can restore an owner of Ire Events now.',
    );
    expect(yours.readsOut).toBe(true);
    expect(closed.readsOut).toBe(false);
    expect(closed.says).toBe('Ire Events has no active owner');
    expect(closed.line).toMatch(
      /^A claim was stopped, so only Soirely support can restore an owner\. Events, guests/,
    );
    expect(closed.step).toBeNull();
  });
});

describe("Members' rows", () => {
  it('tags only a state that is not the rule', () => {
    expect(memberTag(t, people[1] as OrganisationMember)).toBeNull();
    expect(memberTag(t, people[2] as OrganisationMember)).toEqual({
      kind: 'paused',
      word: 'Suspended',
    });
  });

  it('says the role, and you on your own row', () => {
    expect(memberLine(t, people[0] as OrganisationMember)).toBe('Member · you');
  });

  it('counts the filter menu as the web does: All is active and suspended', () => {
    expect(membersCounts(membersListOf(people))).toEqual({
      all: 3,
      active: 2,
      suspended: 1,
      former: 1,
    });
  });

  it('counts the whole organisation, however few rows are held (sc-49170)', () => {
    const list = {
      ...membersListOf(people, 'suspended'),
      counts: { all: 12345, active: 12000, waiting: 1, suspended: 345, former: 20 },
    };

    expect(membersCounts(list)).toEqual({ all: 12345, active: 12000, suspended: 345, former: 20 });
    expect(
      membersCard({ t, list, manages: false, organisation: 'Ire Events', said: null, claim: null })
        .says,
    ).toBe('12,345 people');
  });
});

describe('a person’s page with no title over its card (sc-37693)', () => {
  it('stands in front of the list on a phone and on an iPad upright, as the demo’s `priya` draws it', () => {
    expect(personInFront('phone', true)).toBe(true);
    expect(personInFront('tabletPortrait', true)).toBe(true);
  });

  it('sits beside the list on its side, under the frame’s own title', () => {
    expect(personInFront('tabletLandscape', true)).toBe(false);
  });

  it('leaves the list titled while nobody is open', () => {
    expect(personInFront('phone', false)).toBe(false);
    expect(personInFront('tabletPortrait', false)).toBe(false);
  });
});

describe("the date on a person's page (sc-221451)", () => {
  const joined = '2025-02-10T12:00:00Z';

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it.each([
    ['en-GB', '10 Feb 2025'],
    ['en-US', 'Feb 10, 2025'],
    ['es', '10 feb 2025'],
    ['fr', '10 févr. 2025'],
    ['pt', '10 de fev. de 2025'],
  ])('writes Member since with its year and no weekday, in %s', (locale, date) => {
    expect(whenDay(member('priya', 'Priya Shah', 'active', { since: joined }), locale)).toBe(date);
  });

  it('writes the day it was on the device: just after midnight UTC, read from Los Angeles', () => {
    vi.stubEnv('TZ', 'America/Los_Angeles');
    const since = '2025-02-11T02:00:00Z';

    expect(whenDay(member('priya', 'Priya Shah', 'active', { since }), 'en-GB')).toBe(
      '10 Feb 2025',
    );
  });

  it('writes the year of somebody who joined this year', () => {
    const now = new Date();
    const since = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12).toISOString();

    expect(whenDay(member('tom', 'Tom Becker', 'active', { since }), 'en-GB')).toContain(
      String(now.getFullYear()),
    );
  });

  it.each(['pending_approval', 'suspended', 'left_or_removed'] as const)(
    'keeps the date of somebody %s as it was',
    (status) => {
      expect(whenDay(member('marta', 'Marta Silva', status, { since: joined }), 'en-GB')).toBe(
        formatDay(joined, 'en-GB'),
      );
    },
  );

  it('has nothing where no date is recorded', () => {
    expect(whenDay(member('priya', 'Priya Shah', 'active', { since: null }), 'en-GB')).toBe('');
  });
});

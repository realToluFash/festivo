import type {
  MembersList,
  OrganisationMember,
  OwnerClaimBanner,
  RecoveryRequest,
} from '@soirely/api-client';
import {
  formatDay,
  formatEventShortDay,
  initials,
  type MemberFilter,
  memberHeldNoRole,
  memberIsShown,
  memberStatusWord,
  membersNextAnswer,
  ownerClaimView,
  readerZoneOf,
  roleName,
} from '@soirely/domain';
import type { TFunction } from 'i18next';

import type { MarkKind } from '../components/StatusMark.tsx';
import type { LayoutKind } from '../layout/classify.ts';
import { toneOf } from './personFace.ts';

/** The app lists memberships and does not invite, so it has no Invited and no Waiting filter. */
export type MembersFilter = Extract<MemberFilter, 'all' | 'active' | 'suspended' | 'former'>;

export const MEMBERS_FILTERS: readonly MembersFilter[] = ['all', 'active', 'suspended', 'former'];

export function membersShown(
  members: readonly OrganisationMember[],
  filter: MembersFilter,
): OrganisationMember[] {
  return members.filter((member) => memberIsShown(member.status, filter));
}

/** The counts under Show, always of the whole organisation (sc-49170). */
export function membersCounts({ counts }: MembersList): Record<MembersFilter, number> {
  return {
    all: counts.all,
    active: counts.active,
    suspended: counts.suspended,
    former: counts.former,
  };
}

/** A person's page stands alone in front of the list, its card naming it, so the frame draws no title over it (sc-37693). */
export function personInFront(kind: LayoutKind, open: boolean): boolean {
  return open && kind !== 'tabletLandscape';
}

/** Someone on Members by id, among the rows, Waiting and the card's faces held. */
export function memberIn(list: MembersList, id: string): OrganisationMember | null {
  return [...list.members, ...list.waiting, ...list.faces].find((one) => one.id === id) ?? null;
}

export function waitingToJoin(list: MembersList): OrganisationMember[] {
  return list.waiting;
}

export interface MemberFace {
  initials: string;
  tone: number;
}

export function faceOf(member: OrganisationMember): MemberFace {
  return faceFor(member.user.name, member.user.id);
}

export function faceFor(name: string, userId: string): MemberFace {
  return { initials: initials(name), tone: toneOf(userId) };
}

export function memberRole(t: TFunction, member: OrganisationMember): string {
  return memberHeldNoRole(member) ? t('membersScreen.noRoleYet') : roleName(t, member.role);
}

const MARKS: Record<OrganisationMember['status'], MarkKind> = {
  active: 'yes',
  pending_approval: 'waiting',
  suspended: 'paused',
  left_or_removed: 'ended',
};

export function memberMark(member: OrganisationMember): MarkKind {
  return MARKS[member.status];
}

/** A tag only where a state is not the rule: an active member has none. */
export function memberTag(
  t: TFunction,
  member: OrganisationMember,
): { kind: MarkKind; word: string } | null {
  return member.status === 'active'
    ? null
    : { kind: memberMark(member), word: memberStatusWord(t, member) };
}

export function memberLine(t: TFunction, member: OrganisationMember): string {
  return [memberRole(t, member), ...(member.self ? [t('membersScreen.you')] : [])].join(' · ');
}

export function waitingLine(
  t: TFunction,
  member: OrganisationMember,
  day: (at: string) => string,
): string {
  return t('membersScreen.waitingLine', {
    email: member.user.email ?? '',
    date: member.since == null ? '' : day(member.since),
  });
}

/** What a row's date means on a person's page: when they joined, asked, were suspended or left. */
export function whenKey(member: OrganisationMember): string {
  switch (member.status) {
    case 'active':
      return 'membersScreen.whenWord.since';
    case 'pending_approval':
      return 'membersScreen.whenWord.asked';
    case 'suspended':
      return 'membersScreen.whenWord.suspended';
    case 'left_or_removed':
      return `membersScreen.whenWord.${member.former ?? 'removed'}`;
  }
}

/** The date `whenKey` names, or nothing where none is recorded. */
export function whenDay(
  member: Pick<OrganisationMember, 'status' | 'since'>,
  locale: string,
): string {
  if (member.since == null) return '';

  return member.status === 'active'
    ? formatEventShortDay(member.since, readerZoneOf(null), locale, true)
    : formatDay(member.since, locale);
}

/** What the page did last, kept on the card until the person moves on. */
export type MembersSaid =
  | { kind: 'approved'; member: string; name: string; role: string }
  | { kind: 'turnedDown'; name: string }
  | { kind: 'removed'; name: string; handed?: { to: string | null; count: number } | null }
  | { kind: 'withdrew'; told: boolean }
  | { kind: 'recoveryApproved'; name: string }
  | { kind: 'recoveryTurnedDown'; name: string };

export type MembersStep =
  | { does: 'answer'; member: string }
  | { does: 'answerRecovery'; request: string }
  | { does: 'seePerson'; member: string }
  | { does: 'seeFormer' }
  | { does: 'becomeOwner' }
  | { does: 'checkRecord' };

export interface MembersCard {
  says: string;
  line: string | null;
  step: { label: string; does: MembersStep } | null;
  faces: MemberFace[];
  more: number;
  /** Said as it changes: an answer, a removal or a withdrawn claim, never the plain count. */
  readsOut: boolean;
  /** An answer to a request to get back in takes the focus, so it is heard as one, sentence and line, and not read out again. */
  takesFocus: boolean;
}

/** The card's one step at rest, in the order both clients take (`membersNextAnswer`). */
function answerStep(
  t: TFunction,
  back: readonly RecoveryRequest[],
  waiting: readonly OrganisationMember[],
): MembersCard['step'] {
  const next = membersNextAnswer(back, waiting);

  switch (next?.kind) {
    case 'recovery':
      return {
        label: t('membersScreen.card.answer', { name: next.request.name }),
        does: { does: 'answerRecovery', request: next.request.id },
      };
    case 'join':
      return {
        label: t('membersScreen.card.answer', { name: next.member.user.name }),
        does: { does: 'answer', member: next.member.id },
      };
    case undefined:
      return null;
  }
}

/** The card's second line, only while both kinds wait. */
function waitingKinds(t: TFunction, back: number, join: number): string | null {
  return back > 0 && join > 0
    ? t('membersScreen.card.waitingKinds', {
        back: t('membersScreen.card.toGetBackIn', { count: back }),
        join: t('membersScreen.card.toJoin', { count: join }),
      })
    : null;
}

/** The card while no owner is active, in the words of the demo's claim states (sc-37693). */
function claimCard(
  t: TFunction,
  banner: OwnerClaimBanner,
  organisation: string,
  become: MembersCard['step'],
): Pick<MembersCard, 'says' | 'line' | 'step' | 'readsOut'> {
  const { claim, stopped, lapsed } = banner;
  const keepsWorking = t('ownerClaim.keepsWorking');

  if (banner.state === 'closed')
    return stopped?.mine === true
      ? {
          says: t('ownerClaim.stoppedTitle', { claimant: stopped.claimant }),
          line: t('ownerClaim.stoppedLine', { organisation }),
          step: null,
          readsOut: true,
        }
      : {
          says: t('ownerClaim.noOwner', { organisation }),
          line: `${t('ownerClaim.closedLine')} ${keepsWorking}`,
          step: null,
          readsOut: false,
        };

  if (claim == null) {
    const why =
      lapsed == null
        ? []
        : [
            lapsed.outcome === 'record_removed'
              ? t('ownerClaim.recordRemoved')
              : t('ownerClaim.lapsed', { when: lapsed.at.written }),
          ];

    return {
      says: t('ownerClaim.noOwner', { organisation }),
      line: [...why, keepsWorking].join(' '),
      step: become,
      readsOut: false,
    };
  }

  const claimant = claim.claimant.name;
  if (!claim.mine)
    return {
      says: t('ownerClaim.becomingTitle', { claimant }),
      line:
        claim.passesAt == null
          ? t('ownerClaim.theirsUnfound', { when: claim.lapsesAt.written })
          : t('ownerClaim.theirsFound', { when: claim.passesAt.written }),
      step: null,
      readsOut: false,
    };

  return claim.passesAt == null
    ? {
        says: t('ownerClaim.claimOpen'),
        line: t('ownerClaim.checkEvery', { when: claim.lapsesAt.written }),
        step: { label: t('ownerClaim.check'), does: { does: 'checkRecord' } },
        readsOut: false,
      }
    : {
        says: t('ownerClaim.found'),
        line: t('ownerClaim.passesToYou', { when: claim.passesAt.written }),
        step: null,
        readsOut: false,
      };
}

/** How Members stands, summary first (sc-29710): an answer or a removal just made, an owner claim, or the headcount. */
export function membersCard({
  t,
  list,
  manages,
  organisation,
  said,
  claim,
  recovery = [],
}: {
  t: TFunction;
  list: MembersList;
  manages: boolean;
  organisation: string;
  said: MembersSaid | null;
  claim: OwnerClaimBanner | null;
  /** The requests to get back in this viewer can answer, oldest first: never their own. */
  recovery?: readonly RecoveryRequest[];
}): MembersCard {
  const quiet = { line: null, faces: [], more: 0, readsOut: true, takesFocus: false };
  const waiting = manages ? waitingToJoin(list) : [];
  const back = manages ? recovery : [];
  const answer = answerStep(t, back, waiting);
  const seeFormer = {
    label: t('membersScreen.awaiting.turnedDownNext'),
    does: { does: 'seeFormer' },
  } as const;
  const become = {
    label: t('ownerClaim.become'),
    does: { does: 'becomeOwner' },
  } as const;

  if (said?.kind === 'approved')
    return {
      ...quiet,
      says: t('membersScreen.card.joined', { name: said.name, role: said.role }),
      step: {
        label: t('membersScreen.awaiting.approvedNext', { name: said.name }),
        does: { does: 'seePerson', member: said.member },
      },
    };
  if (said?.kind === 'turnedDown')
    return {
      ...quiet,
      says: t('membersScreen.card.turnedDown', { name: said.name }),
      line: t('membersScreen.card.turnedDownLine'),
      step: seeFormer,
    };
  if (said?.kind === 'recoveryApproved' || said?.kind === 'recoveryTurnedDown')
    return {
      ...quiet,
      ...(said.kind === 'recoveryApproved'
        ? {
            says: t('recoveryRequests.approved', { name: said.name }),
            line: t('recoveryRequests.approvedNext'),
          }
        : {
            says: t('recoveryRequests.turnedDown', { name: said.name }),
            line: t('recoveryRequests.turnedDownNext'),
          }),
      step: answer,
      readsOut: false,
      takesFocus: true,
    };
  if (said?.kind === 'removed')
    return {
      ...quiet,
      says: t('membersScreen.card.removed', { name: said.name }),
      line:
        said.handed == null
          ? t('membersScreen.card.removedLine', { organisation })
          : said.handed.to == null
            ? t('handover.removedLedByYou', { count: said.handed.count })
            : t('handover.removedLedBy', { count: said.handed.count, name: said.handed.to }),
      step: answer ?? seeFormer,
    };
  if (said?.kind === 'withdrew')
    return {
      ...quiet,
      says: t('ownerClaim.withdrewCard'),
      line: said.told ? t('ownerClaim.everybodyEmailed') : null,
      step: claim != null && ownerClaimView(claim, organisation).become ? become : null,
    };

  if (claim != null) return { ...quiet, ...claimCard(t, claim, organisation, become) };

  const all = list.counts.all;
  const faces = list.faces.slice(0, 5).map(faceOf);
  const headcount = t('membersScreen.card.people', { count: all });
  const count = back.length + waiting.length;

  return {
    says:
      count > 0
        ? t('membersScreen.card.peopleWaiting', {
            people: headcount,
            waiting: t('membersScreen.card.waiting', { count }),
          })
        : headcount,
    line: waitingKinds(t, back.length, waiting.length),
    step: answer,
    faces,
    more: all - faces.length,
    readsOut: false,
    takesFocus: false,
  };
}

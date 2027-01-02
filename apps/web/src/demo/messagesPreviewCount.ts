import type { CountPlan } from './messagesCount.ts';

export const INVITE_COUNT_GROUP = 'Send invitations while its guests are counted (sc-204243)';
export const EDIT_COUNT_GROUP = 'Edit a Scheduled message while its guests are counted (sc-204243)';

export const INVITE_COUNT_STATES = [
  { key: 'inviteCountPending', name: 'Not yet invited, still being counted, then 14 guests' },
  { key: 'inviteCountPendingNobody', name: 'Not yet invited, still being counted, then nobody' },
  { key: 'inviteCountNobody', name: 'Not yet invited, counted: nobody' },
  {
    key: 'inviteCountSwitch',
    name: 'Choose Hasn’t replied in To: still being counted, then 25 guests',
  },
  {
    key: 'inviteCountSwitchNobody',
    name: 'Choose Hasn’t replied, then Coming: the first count comes back late, with nobody',
  },
  {
    key: 'inviteCountSwitchFailed',
    name: 'Choose Hasn’t replied, then Coming: the first count fails late',
  },
  { key: 'inviteCountFailed', name: 'The count failed; Try again finds 14 guests' },
  { key: 'inviteCountFailedNobody', name: 'The count failed; Try again finds nobody' },
  {
    key: 'inviteCountFailedAgain',
    name: 'The count failed; Try again fails too, then finds 14 guests',
  },
  {
    key: 'inviteCountTimedOut',
    name: 'The count times out after 10 seconds; Try again finds 14 guests',
  },
  {
    key: 'inviteCountTimedOutAgain',
    name: 'The count times out; Try again times out too, then finds 14 guests',
  },
] as const;

export const EDIT_COUNT_STATES = [
  { key: 'editCountPending', name: 'Press Edit: Coming, still being counted, then 96 guests' },
  { key: 'editCountPendingNobody', name: 'Press Edit: Coming, still being counted, then nobody' },
  { key: 'editCountNobody', name: 'Press Edit: Coming, counted: nobody' },
  { key: 'editCountFailed', name: 'Press Edit: the count fails; Try again finds 96 guests' },
  { key: 'editCountFailedNobody', name: 'Press Edit: the count fails; Try again finds nobody' },
  {
    key: 'editCountFailedAgain',
    name: 'Press Edit: the count fails; Try again fails too, then finds 96 guests',
  },
  {
    key: 'editCountTimedOut',
    name: 'Press Edit: the count times out after 10 seconds; Try again finds 96 guests',
  },
  {
    key: 'editCountTimedOutAgain',
    name: 'Press Edit: the count times out; Try again times out too, then finds 96 guests',
  },
] as const;

export type InviteCountState = (typeof INVITE_COUNT_STATES)[number]['key'];
export type EditCountState = (typeof EDIT_COUNT_STATES)[number]['key'];

const PLANS: Record<InviteCountState | EditCountState, CountPlan | null> = {
  inviteCountPending: { kind: 'held', of: 'notInvited' },
  inviteCountPendingNobody: { kind: 'held', of: 'notInvited' },
  inviteCountNobody: null,
  inviteCountSwitch: { kind: 'held', of: 'notReplied' },
  inviteCountSwitchNobody: { kind: 'held', of: 'notReplied' },
  inviteCountSwitchFailed: { kind: 'held', of: 'notReplied', fails: true },
  inviteCountFailed: { kind: 'fails', times: 1, of: 'notInvited' },
  inviteCountFailedNobody: { kind: 'fails', times: 1, of: 'notInvited' },
  inviteCountFailedAgain: { kind: 'fails', times: 2, of: 'notInvited' },
  inviteCountTimedOut: { kind: 'timesOut', times: 1, of: 'notInvited' },
  inviteCountTimedOutAgain: { kind: 'timesOut', times: 2, of: 'notInvited' },
  editCountPending: { kind: 'held', of: 'coming' },
  editCountPendingNobody: { kind: 'held', of: 'coming' },
  editCountNobody: null,
  editCountFailed: { kind: 'fails', times: 1, of: 'coming' },
  editCountFailedNobody: { kind: 'fails', times: 1, of: 'coming' },
  editCountFailedAgain: { kind: 'fails', times: 2, of: 'coming' },
  editCountTimedOut: { kind: 'timesOut', times: 1, of: 'coming' },
  editCountTimedOutAgain: { kind: 'timesOut', times: 2, of: 'coming' },
};

export function isInviteCountState(state: string | null): state is InviteCountState {
  return INVITE_COUNT_STATES.some((one) => one.key === state);
}

export function isEditCountState(state: string | null): state is EditCountState {
  return EDIT_COUNT_STATES.some((one) => one.key === state);
}

export function previewCountPlanOf(state: string | null): CountPlan | null {
  return isInviteCountState(state) || isEditCountState(state) ? PLANS[state] : null;
}

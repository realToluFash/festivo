import type { RecoveryState } from './recoveryRules.ts';

const BOARDS: readonly [RecoveryState, string, string][] = [
  ['hours', 'From Hours', 'Correct times, Save, lose the reply, then check it'],
  ['unconfirmed', 'Not confirmed', 'The submitted times to read, Save off, Check saved times'],
  ['checking', 'Checking', 'The notice stays; choose what the check finds'],
  ['unavailable', 'The check fails', 'Still not confirmed, and it can be checked again'],
  ['saved', 'It saved', 'The confirmed times and Done'],
  ['refused', 'It was refused', 'The entered times back to edit, Save on'],
  ['savedChanged', 'It saved, and the shift changed', 'Two statements, then Show the latest'],
  ['refusedChanged', 'It was refused, and the shift changed', 'Save off until the latest is read'],
  ['latestLoading', 'Loading the latest', 'Both statements stay; choose how the load ends'],
  ['latestFailed', 'The latest does not load', 'The submitted times stay; Show the latest again'],
  ['latestAfterSaved', 'Latest times, after a save', 'Beside the submitted; Save once one changes'],
  ['latestAfterRefused', 'Latest times, after a refusal', 'Beside the submitted, to start again'],
  ['unknownChanged', 'Not confirmed, and the shift changed', 'Check, or read the latest'],
  ['latestWhileUnknown', 'Latest times, still not confirmed', 'Both sets to read, Save still off'],
  ['clockOut', 'A clock-out was recorded meanwhile', 'Chidi Okoro, submitted with none'],
  [
    'clockOutLatest',
    'Latest times with that clock-out',
    '21:28 from the shift, kept unless changed',
  ],
  ['staffLost', 'No longer manages staff', 'The refusal and the times they entered, nothing else'],
  ['eventLost', 'No longer on the event', 'The unavailable refusal, and the times they entered'],
  ['otherManager', 'Another manager’s submission', 'The same refusal, with no times at all'],
  ['leave', 'Leave this correction?', 'Stay keeps it all; Leave sends nothing'],
  ['leaveUnavailable', 'Leaving after a failed check', 'The same question'],
];

/** sc-203599, each on a phone upright and an iPad either way; the last three in the longest settled words. */
export const HOURS_RECOVERY_BOARDS = [
  ...BOARDS.map(([state, title, what]) => ({
    title: `Correct times · ${title}`,
    what,
    href: `/demo/hours-recovery?state=${state}`,
  })),
  ...(['unavailable', 'latestLoading', 'leave'] as const).map((state) => ({
    title: `Correct times · in French · ${state}`,
    what: 'For wrapping at larger text; &lang= also takes es and pt',
    href: `/demo/hours-recovery?state=${state}&lang=fr`,
  })),
];

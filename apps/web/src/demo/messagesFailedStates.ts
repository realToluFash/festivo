/** sc-3976 (#179022): a request that did not go, on Send under an answer and on each way a conversation is sorted. */
export const FAILED_STATES = [
  { key: 'answerOffline', name: 'An answer not sent: no connection, the words kept' },
  { key: 'answerRefused', name: 'An answer not sent: the server failed, the words kept' },
  { key: 'answerRole', name: 'An answer not sent: the permission was taken away' },
  { key: 'answerUnconfirmed', name: 'An answer not confirmed: Send again, nobody is told twice' },
  { key: 'markDoneFailed', name: 'Mark as done not saved: no connection' },
  { key: 'markWaitingFailed', name: 'Mark as waiting not saved: the server failed' },
  { key: 'chooseGuestFailed', name: 'Choose the guest not saved: the permission was taken away' },
  { key: 'changeGuestFailed', name: 'Change guest not confirmed' },
] as const;

export type FailedState = (typeof FAILED_STATES)[number]['key'];

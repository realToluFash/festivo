export const RECEIPTS_GROUP = 'A receipt under each message sent (sc-205047)';

export const RECEIPT_STATES = [
  { key: 'twoReceipts', name: 'A message and its follow-up, each with its own receipt' },
  { key: 'twoReceiptsFirst', name: 'Who it reached, opened from the first message' },
  { key: 'twoReceiptsFollowUp', name: 'Who it reached, opened from the follow-up' },
] as const;

export type ReceiptState = (typeof RECEIPT_STATES)[number]['key'];

export function isReceiptState(state: string | null): state is ReceiptState {
  return RECEIPT_STATES.some((one) => one.key === state);
}

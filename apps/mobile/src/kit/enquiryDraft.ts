import type { EnquiryTyped } from '@soirely/domain';

type DraftText = Pick<
  EnquiryTyped,
  'clientName' | 'phone' | 'email' | 'mind' | 'guests' | 'where' | 'amount'
>;

export function asksBeforeLeaving(typed: DraftText, editing: boolean): boolean {
  return (
    !editing &&
    [
      typed.clientName,
      typed.phone,
      typed.email,
      typed.mind,
      typed.guests,
      typed.where,
      typed.amount,
    ].some((value) => value.trim() !== '')
  );
}

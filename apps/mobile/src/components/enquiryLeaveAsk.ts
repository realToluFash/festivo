import { ASK_WIDTH, type AskProps } from './Summary.tsx';

export type EnquiryLeaveWords = { title: string; line: string; keep: string; confirm: string };

export function enquiryLeaveAsk(
  words: EnquiryLeaveWords,
  onKeep: () => void,
  onConfirm: () => void,
): AskProps {
  return {
    title: words.title,
    line: words.line,
    keep: { label: words.keep, testID: 'enquiry.form.leave.keep' },
    confirm: { label: words.confirm, testID: 'enquiry.form.leave.go', removes: true },
    onKeep,
    onConfirm,
    width: ASK_WIDTH,
  };
}

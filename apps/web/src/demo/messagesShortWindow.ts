export const SHORT_WINDOW_GROUP = 'A resend check in a short desktop window (sc-207881)';

export const SHORT_WINDOW_STATES = [
  { key: 'shortResend', name: 'One guest not reached, and Email can reach them' },
  { key: 'shortResendWho', name: 'Who it reached, with Resend to the 1 not reached' },
  { key: 'shortResendCheck', name: 'The resend check, open' },
  { key: 'shortResendEdge', name: 'Send to 1 person 2 px inside the edge, one Tab away' },
  { key: 'shortResendEdgeBack', name: 'Add credits 2 px inside the edge, one Shift+Tab away' },
] as const;

export type ShortWindowState = (typeof SHORT_WINDOW_STATES)[number]['key'];

export function isShortWindowState(state: string | null): state is ShortWindowState {
  return SHORT_WINDOW_STATES.some((one) => one.key === state);
}

/** Which way the next press goes: Tab on to Send, or Shift+Tab back to the control before it. */
export type ShortWindowEdge = 'forward' | 'back';

export const EDGE_PX = 2;

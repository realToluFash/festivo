import type { LimitStateName } from './limitRules.ts';

export interface LimitBoard {
  title: string;
  what: string;
  href: string;
}

const at = (state: LimitStateName, title: string, what: string): LimitBoard => ({
  title,
  what,
  href: `/demo/limit-reached?state=${state}`,
});

/** The app does not invite (Members), so it has no refusal here; Duplicate is web only. Pick from contacts and Paste a list meet the wall in their review, on Guests' pages (`overLimit`, `pastedOverLimit`). */
export const LIMIT_BOARDS: readonly LimitBoard[] = [
  at(
    'liveManage',
    'Live events · billing.manage',
    'Solo allows 10, the plan cannot be changed in the app',
  ),
  at('liveOther', 'Live events · anyone else', 'Ask an owner: sending, then sent'),
  at(
    'liveSending',
    'Live events · Ask an owner, sending',
    'Same label, a second press sends nothing',
  ),
  at('liveSentOne', 'Live events · sent to the one owner', 'The tick and the one-owner line'),
  at('liveSentSeveral', 'Live events · sent to the owners', 'The tick and the several-owners line'),
  at('liveNotSent', 'Live events · not sent', 'The button stays, Not sent read out'),
  at(
    'liveLimited',
    'Live events · past the hourly limit',
    'Not sent. Try again at the minute, read out',
  ),
  at('guestManage', 'A guest added · billing.manage', 'The form kept, Remove a guest, Solo named'),
  at('guestOther', 'A guest added · anyone else', 'The form kept, Ask an owner'),
  at('accept', 'An invitation accepted', 'No figure, Ask an owner and Not now'),
  at('acceptSent', 'An invitation accepted · sent', 'The owners sent the link'),
  at('ceilingGuest', 'The ceiling · a guest added', 'Remove a guest only, any role'),
  at(
    'liveRaised',
    'Live events · raised by Soirely support',
    'Raised to 4 until Friday 18 Dec, the Free plan’s 2 after',
  ),
  at(
    'liveRaisedOutlasts',
    'Live events · raised, the first to end outlasts it',
    'Winter ball ends 20 Dec, after the raise: no go-live line',
  ),
  at(
    'liveRaiseEnded',
    'Live events · the raise has ended over the plan',
    '4 of 2 live, Ask an owner, no go-live line',
  ),
  at('liveSolo', 'Solo at 10 live events · billing.manage', 'Agency allows 30, nothing bought'),
  at('liveSoloOther', 'Solo at 10 live events · anyone else', 'Agency named, Ask an owner'),
  at('liveAgency', 'Agency at 30 live events · billing.manage', 'Enterprise has no limit'),
  at(
    'guestRaised',
    'A guest added · raised by Soirely support',
    'Raised to 150, Ask an owner as before',
  ),
];

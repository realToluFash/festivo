import { type Href, router } from 'expo-router';

import type { InvitationId } from './model.ts';

export type GuestScreen =
  | 'list'
  | 'find'
  | 'invitation'
  | 'card'
  | 'codes'
  | 'no-code'
  | 'withdrawn'
  | 'gone'
  | 'changed'
  | 'answer'
  | 'who'
  | 'kitchen'
  | 'check'
  | 'sent'
  | 'web'
  | 'save'
  | 'save-contact'
  | 'save-code'
  | 'save-refused'
  | 'saved'
  | 'alerts-offer'
  | 'alerts-on'
  | 'notifications'
  | 'lock-screen'
  | 'signed-out'
  | 'welcome'
  | 'privacy'
  | 'passkey'
  | 'recovery-code'
  | 'open-profile'
  | 'recover'
  | 'recover-passkey'
  | 'recovered'
  | 'no-way-in'
  | 'profile'
  | 'contacts'
  | 'contact-add'
  | 'contact-code'
  | 'data'
  | 'delete'
  | 'delete-failed'
  | 'deleted';

export type GuestParams = Partial<{
  of: InvitationId;
  tab: InvitationTab;
  /** The invitation the list has beside it, on a tablet on its side. */
  chosen: InvitationId;
  web: '1';
  value: string;
  fresh: '1';
  then: GuestScreen;
  done: string;
}>;

export type InvitationTab = 'invitation' | 'code' | 'messages';

export function guestHref(screen: GuestScreen, params: GuestParams = {}): Href {
  const query = new URLSearchParams(params).toString();

  return `/${screen}${query === '' ? '' : `?${query}`}` as Href;
}

export const go = (screen: GuestScreen, params?: GuestParams): void =>
  router.push(guestHref(screen, params));

export const swap = (screen: GuestScreen, params?: GuestParams): void =>
  router.replace(guestHref(screen, params));

/** Back to a screen already open under this one, or to it in this one's place, with every step under this one kept. */
export const backTo = (screen: GuestScreen, params?: GuestParams): void =>
  router.dismissTo(guestHref(screen, params));

/** The one screen open, so Back finds nothing of what came before it. */
export function startAt(screen: GuestScreen, params?: GuestParams): void {
  if (router.canDismiss()) router.dismissAll();
  swap(screen, params);
}

/** Into an open profile: the invitation waiting to be saved, or what the guest came for with the list under it. */
export function enter(waiting: boolean, then: GuestScreen = 'list'): void {
  if (waiting) {
    startAt('save');
    return;
  }
  startAt('list');
  if (then !== 'list') go(then);
}

/** `beside`: the list draws the invitation next to it, so it is no screen of its own. `open`: it is under this screen. */
export function backToInvitation(
  of: InvitationId,
  { beside, open, tab }: { beside: boolean; open: boolean; tab?: InvitationTab | undefined },
): void {
  const at = tab == null ? {} : { tab };
  if (beside) {
    backTo('list', { chosen: of, ...at });
  } else if (open) {
    backTo('invitation', { of, ...at });
  } else {
    backTo('list');
    go('invitation', { of, ...at });
  }
}

/** The list goes under the invitation, so its Back opens the list and not the steps that saved it. */
export function openFromList(of: InvitationId, { beside }: { beside: boolean }): void {
  if (beside) {
    startAt('list', { chosen: of });
  } else {
    startAt('list');
    go('invitation', { of });
  }
}

/** The answer steps come off first: once it is sent they hold nothing, and would say there is no reply. */
export function openSent(of: InvitationId, at: { beside: boolean; open: boolean }): void {
  backToInvitation(of, at);
  go('sent', { of });
}

/** In the address, so asking for the same tab twice opens it twice. */
export const keepTab = (tab: InvitationTab): void => router.setParams({ tab });

export function back(otherwise: GuestScreen = 'list', params?: GuestParams): void {
  if (router.canGoBack()) router.back();
  else swap(otherwise, params);
}

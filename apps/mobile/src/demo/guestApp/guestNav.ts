import { type Href, router } from 'expo-router';

import type { InvitationId } from './guestAppModel.ts';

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
  | 'deleted'
  | 'planner-reach'
  | 'planner-cost'
  | 'planner-sent';

export type GuestParams = Partial<{
  of: InvitationId;
  tab: InvitationTab;
  web: '1';
  value: string;
  fresh: '1';
  then: GuestScreen;
  all: '1';
  done: string;
}>;

export type InvitationTab = 'invitation' | 'code' | 'messages';

export function guestHref(screen: GuestScreen, params: GuestParams = {}): Href {
  const query = new URLSearchParams(params).toString();

  return `/demo/guest-app/${screen}${query === '' ? '' : `?${query}`}` as Href;
}

export const go = (screen: GuestScreen, params?: GuestParams): void =>
  router.push(guestHref(screen, params));

export const swap = (screen: GuestScreen, params?: GuestParams): void =>
  router.replace(guestHref(screen, params));

/** Back to a screen already open under this one, or to it in this one's place. */
export const backTo = (screen: GuestScreen, params?: GuestParams): void =>
  router.dismissTo(guestHref(screen, params));

export function back(otherwise: GuestScreen = 'list', params?: GuestParams): void {
  if (router.canGoBack()) router.back();
  else swap(otherwise, params);
}

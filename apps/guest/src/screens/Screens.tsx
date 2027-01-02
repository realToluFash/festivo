import type { ReactElement } from 'react';

import { AlertsOfferScreen, AlertsOnScreen, LockScreen, NotificationsScreen } from './Alerts.tsx';
import { AnswerScreen, CheckScreen, KitchenScreen, SentScreen, WhoScreen } from './Answer.tsx';
import { ContactAddScreen, ContactCodeScreen, ContactsScreen } from './Contacts.tsx';
import { INVITATIONS, type InvitationId, IRETI_SENT_TO } from '../state/model.ts';
import { type GuestParams, type GuestScreen, keepTab } from '../state/nav.ts';
import { ChangedScreen, InvitationCardScreen, InvitationPane } from './InvitationPage.tsx';
import {
  FindScreen,
  GoneScreen,
  InvitationsScreen,
  NoCodeScreen,
  SavedCodesScreen,
  WithdrawnScreen,
} from './Invitations.tsx';
import {
  DataScreen,
  DeletedScreen,
  DeleteFailedScreen,
  DeleteScreen,
  NoWayInScreen,
  OpenProfileScreen,
  PasskeyScreen,
  PrivacyScreen,
  ProfileScreen,
  RecoveredScreen,
  RecoverPasskeyScreen,
  RecoverScreen,
  RecoveryCodeScreen,
  SignedOutScreen,
  WelcomeScreen,
} from './Profile.tsx';
import {
  SaveCodeScreen,
  SaveContactScreen,
  SavedScreen,
  SaveRefusedScreen,
  SaveScreen,
  WebScreen,
} from './Saving.tsx';

interface Shown {
  id: InvitationId;
  chosen: InvitationId | null;
  web: boolean;
  value: string;
  fresh: boolean;
  tab: GuestParams['tab'];
  done: string;
  then: GuestScreen;
}

const SCREENS: Readonly<Record<GuestScreen, (shown: Shown) => ReactElement>> = {
  list: ({ chosen, tab }) => (
    <InvitationsScreen key={`${chosen ?? ''}.${tab ?? ''}`} beside={chosen} tab={tab} />
  ),
  find: () => <FindScreen />,
  invitation: ({ id, tab }) => <InvitationPane id={id} at={tab} onTab={keepTab} />,
  card: ({ id }) => <InvitationCardScreen id={id} />,
  codes: () => <SavedCodesScreen />,
  'no-code': () => <NoCodeScreen />,
  withdrawn: () => <WithdrawnScreen />,
  gone: () => <GoneScreen />,
  changed: () => <ChangedScreen />,
  answer: ({ id, web }) => <AnswerScreen id={id} web={web} />,
  who: ({ id, web }) => <WhoScreen id={id} web={web} />,
  kitchen: ({ id, web }) => <KitchenScreen id={id} web={web} />,
  check: ({ id, web }) => <CheckScreen id={id} web={web} />,
  sent: ({ id }) => <SentScreen id={id} />,
  web: ({ id }) => <WebScreen id={id} />,
  save: () => <SaveScreen />,
  'save-contact': ({ fresh }) => <SaveContactScreen again={fresh} />,
  'save-code': ({ value }) => <SaveCodeScreen value={value === '' ? IRETI_SENT_TO : value} />,
  'save-refused': () => <SaveRefusedScreen />,
  saved: () => <SavedScreen />,
  'alerts-offer': () => <AlertsOfferScreen />,
  'alerts-on': () => <AlertsOnScreen />,
  notifications: () => <NotificationsScreen />,
  'lock-screen': ({ fresh }) => <LockScreen signedOut={fresh} />,
  'signed-out': () => <SignedOutScreen />,
  welcome: () => <WelcomeScreen />,
  privacy: ({ fresh }) => <PrivacyScreen ticked={fresh} />,
  passkey: () => <PasskeyScreen />,
  'recovery-code': ({ fresh }) => <RecoveryCodeScreen asking={fresh} />,
  'open-profile': () => <OpenProfileScreen />,
  recover: ({ value, then }) => <RecoverScreen typed={value} then={then} />,
  'recover-passkey': ({ then }) => <RecoverPasskeyScreen then={then} />,
  recovered: ({ then }) => <RecoveredScreen then={then} />,
  'no-way-in': () => <NoWayInScreen />,
  profile: ({ fresh }) => <ProfileScreen asking={fresh} />,
  contacts: ({ done, value }) => <ContactsScreen key={done} done={done} removing={value} />,
  'contact-add': ({ value }) => <ContactAddScreen typed={value} />,
  'contact-code': ({ value, fresh }) => <ContactCodeScreen value={value} refused={fresh} />,
  data: () => <DataScreen />,
  delete: ({ fresh }) => <DeleteScreen asking={fresh} />,
  'delete-failed': () => <DeleteFailedScreen />,
  deleted: () => <DeletedScreen />,
};

const isInvitation = (id: string | undefined): id is InvitationId =>
  id != null && id in INVITATIONS;

export const isGuestScreen = (name: string | undefined): name is GuestScreen =>
  name != null && name in SCREENS;

export function GuestAppScreen({ screen, params }: { screen: GuestScreen; params: GuestParams }) {
  return SCREENS[screen]({
    id: isInvitation(params.of) ? params.of : 'ireti',
    chosen: isInvitation(params.chosen) ? params.chosen : null,
    web: params.web === '1',
    value: params.value ?? '',
    fresh: params.fresh === '1',
    tab: params.tab,
    done: params.done ?? '',
    then: isGuestScreen(params.then) ? params.then : 'list',
  });
}

import type { ReactElement } from 'react';

import { AlertsOfferScreen, AlertsOnScreen, LockScreen, NotificationsScreen } from './Alerts.tsx';
import { AnswerScreen, CheckScreen, KitchenScreen, SentScreen, WhoScreen } from './Answer.tsx';
import { ContactAddScreen, ContactCodeScreen, ContactsScreen } from './Contacts.tsx';
import { INVITATIONS, type InvitationId, IRETI_SENT_TO } from './guestAppModel.ts';
import type { GuestParams, GuestScreen } from './guestNav.ts';
import { ChangedScreen, InvitationCardScreen, InvitationPane } from './InvitationPage.tsx';
import {
  FindScreen,
  GoneScreen,
  InvitationsScreen,
  NoCodeScreen,
  SavedCodesScreen,
  WithdrawnScreen,
} from './Invitations.tsx';
import { PlannerCostScreen, PlannerReachScreen, PlannerSentScreen } from './Planner.tsx';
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
  web: boolean;
  value: string;
  fresh: boolean;
  tab: GuestParams['tab'];
  done: string;
  all: boolean;
}

const SCREENS: Readonly<Record<GuestScreen, (shown: Shown) => ReactElement>> = {
  list: () => <InvitationsScreen />,
  find: () => <FindScreen />,
  invitation: ({ id, tab }) => <InvitationPane key={tab} id={id} from={tab} />,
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
  sent: ({ id, web }) => <SentScreen id={id} web={web} />,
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
  recover: ({ value }) => <RecoverScreen typed={value} />,
  'recover-passkey': () => <RecoverPasskeyScreen />,
  recovered: () => <RecoveredScreen />,
  'no-way-in': () => <NoWayInScreen />,
  profile: ({ fresh }) => <ProfileScreen asking={fresh} />,
  contacts: ({ done, value }) => <ContactsScreen key={done} done={done} removing={value} />,
  'contact-add': ({ value }) => <ContactAddScreen typed={value} />,
  'contact-code': ({ value, fresh }) => <ContactCodeScreen value={value} refused={fresh} />,
  data: () => <DataScreen />,
  delete: ({ fresh }) => <DeleteScreen asking={fresh} />,
  'delete-failed': () => <DeleteFailedScreen />,
  deleted: () => <DeletedScreen />,
  'planner-reach': ({ all }) => <PlannerReachScreen all={all} />,
  'planner-cost': () => <PlannerCostScreen />,
  'planner-sent': () => <PlannerSentScreen />,
};

const isInvitation = (id: string | undefined): id is InvitationId =>
  id != null && id in INVITATIONS;

export const isGuestScreen = (name: string | undefined): name is GuestScreen =>
  name != null && name in SCREENS;

export function GuestAppScreen({ screen, params }: { screen: GuestScreen; params: GuestParams }) {
  return SCREENS[screen]({
    id: isInvitation(params.of) ? params.of : 'ireti',
    web: params.web === '1',
    value: params.value ?? '',
    fresh: params.fresh === '1',
    tab: params.tab,
    done: params.done ?? '',
    all: params.all === '1',
  });
}

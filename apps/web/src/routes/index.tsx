import { Navigate, type RouteObject, createBrowserRouter } from 'react-router';

import { PageArrival } from '../components/PageArrival.tsx';
import { DemoRoute } from '../demo/DemoEntry.tsx';

import { Account } from './app/account/Account.tsx';
import { Security } from './app/account/Security.tsx';
import { NotificationSettings } from './app/account/NotificationSettings.tsx';
import { Personalisation } from './app/account/Personalisation.tsx';
import { AppLayout } from './app/AppLayout.tsx';
import { Calendar } from './app/calendar/Calendar.tsx';
import { MenuLibrary } from './app/menu/MenuLibrary.tsx';
import { EditRedirect } from './app/events/EditRedirect.tsx';
import {
  EventAreaPage,
  EventBudget,
  EventGuestImport,
  EventGuests,
  EventDates,
  EventPeoplePage,
  EventJobsShifts,
  EventRoster,
  EventRosterPaste,
  EventSeatFromList,
  EventRun,
  EventScheduleStart,
  EventStaff,
  EventStations,
  EventHoursWorked,
  EventService,
  EventHowServiceWent,
  EventKitchenSheet,
  EventMessages,
  EventMenuCosts,
  EventMenuPicks,
  EventView,
} from './app/events/EventView.tsx';
import { Events } from './app/events/Events.tsx';
import { Enquiries, EnquiriesArea } from './app/enquiries/Enquiries.tsx';
import { EditEnquiry, EnquiryPage, NewEnquiry } from './app/enquiries/EnquiryPage.tsx';
import { NewEvent } from './app/events/NewEvent.tsx';
import { AuditLog } from './app/settings/AuditLog.tsx';
import { DataAndControl } from './app/settings/DataAndControl.tsx';
import { DeleteGuestData } from './app/settings/DeleteGuestData.tsx';
import { EmailDomains } from './app/settings/EmailDomains.tsx';
import { ExportAllData } from './app/settings/ExportAllData.tsx';
import { General } from './app/settings/General.tsx';
import { GuestRequest } from './app/settings/GuestRequest.tsx';
import { Members } from './app/settings/Members.tsx';
import { PaymentReminders } from './app/settings/PaymentReminders.tsx';
import { PlanAndBilling } from './app/settings/PlanAndBilling.tsx';
import { CreditEntries } from './app/settings/CreditEntries.tsx';
import { SignInRules } from './app/settings/SignInRules.tsx';
import { SingleSignOn } from './app/settings/SingleSignOn.tsx';
import { Vendors } from './app/settings/Vendors.tsx';
import { SettingsDesk } from './app/SettingsDesk.tsx';
import { DueNowPage } from './app/events/DueNow.tsx';
import { SignedInHome } from './app/Today.tsx';
import { GuestLayout } from './guest/GuestLayout.tsx';
import { Invitation } from './guest/Invitation.tsx';
import {
  YourMessagesFromEmail,
  YourMessagesFromPage,
  YourMessagesFromStaffText,
  YourMessagesFromText,
} from './guest/YourMessages.tsx';
import { MealPreview } from './guest/MealPreview.tsx';
import { StaffContract } from './support/StaffContract.tsx';
import { SupportBilling } from './support/SupportBilling.tsx';
import { RoomScreenPage } from './screen/RoomScreen.tsx';
import { CrewPageRoute } from './crew/CrewPage.tsx';
import { CuePageRoute } from './cue/CuePage.tsx';
import { SharedBudgetPage } from './share/SharedBudgetPage.tsx';
import { CrewPreview } from './app/events/CrewPreview.tsx';
import { CuePreview } from './app/events/CuePreview.tsx';
import { DoorCheckInPage } from './public/DoorCheckIn.tsx';
import { RedeemPage } from './public/Redeem.tsx';
import { FloorPage } from './public/Floor.tsx';
import { ShiftNightPage } from './public/ShiftNight.tsx';
import { StaffLinkPage } from './public/StaffLink.tsx';
import { ChangePhone } from './public/ChangePhone.tsx';
import { CompleteProfile } from './public/CompleteProfile.tsx';
import { DeleteAccountPage } from './public/DeleteAccountPage.tsx';
import { ForgotPassword } from './public/ForgotPassword.tsx';
import { Home } from './public/Home.tsx';
import { Join } from './public/Join.tsx';
import { Legal } from './public/Legal.tsx';
import { LostTwoFactor } from './public/LostTwoFactor.tsx';
import { NotFound } from './public/NotFound.tsx';
import { OAuthCallback } from './public/OAuthCallback.tsx';
import { Pricing } from './public/Pricing.tsx';
import { RecoveryNotMe } from './public/RecoveryNotMe.tsx';
import { Register } from './public/Register.tsx';
import { ResetPassword } from './public/ResetPassword.tsx';
import { SignIn } from './public/SignIn.tsx';
import { SingleSignOnReturn } from './public/SingleSignOnReturn.tsx';
import { TwoFactorAgain } from './public/TwoFactorAgain.tsx';
import { TwoFactorSignIn } from './public/TwoFactorSignIn.tsx';
import { VerifyEmail } from './public/VerifyEmail.tsx';
import { VerifyPhone } from './public/VerifyPhone.tsx';
import { GuestReplyEmails } from './public/GuestReplyEmails.tsx';
import { Status } from './public/Status.tsx';

const appPages: RouteObject[] = [
  { index: true, element: <SignedInHome /> },
  { path: 'events', element: <Events /> },
  { path: 'events/new', element: <NewEvent /> },
  { path: 'events/:eventId', element: <EventView /> },
  { path: 'events/:eventId/edit', element: <EditRedirect /> },
  { path: 'events/:eventId/guests', element: <EventGuests /> },
  { path: 'events/:eventId/guests/import', element: <EventGuestImport /> },
  { path: 'events/:eventId/dates', element: <EventDates /> },
  { path: 'events/:eventId/people', element: <EventPeoplePage /> },
  { path: 'events/:eventId/staff', element: <EventStaff /> },
  { path: 'events/:eventId/staff/roster', element: <EventRoster /> },
  { path: 'events/:eventId/staff/roster/paste', element: <EventRosterPaste /> },
  { path: 'events/:eventId/staff/jobs', element: <EventJobsShifts /> },
  { path: 'events/:eventId/staff/stations', element: <EventStations /> },
  { path: 'events/:eventId/staff/hours', element: <EventHoursWorked /> },
  { path: 'events/:eventId/run', element: <EventRun /> },
  { path: 'events/:eventId/schedule/start-from', element: <EventScheduleStart /> },
  { path: 'events/:eventId/seating/list', element: <EventSeatFromList /> },
  { path: 'events/:eventId/menu/picks', element: <EventMenuPicks /> },
  { path: 'events/:eventId/menu/kitchen', element: <EventKitchenSheet /> },
  { path: 'events/:eventId/menu/costs', element: <EventMenuCosts /> },
  { path: 'events/:eventId/messages', element: <EventMessages /> },
  { path: 'events/:eventId/messages/automatic', element: <EventMessages /> },
  { path: 'events/:eventId/service', element: <EventService /> },
  { path: 'events/:eventId/how-service-went', element: <EventHowServiceWent /> },
  { path: 'events/:eventId/budget/*', element: <EventBudget /> },
  { path: 'events/:eventId/:area', element: <EventAreaPage /> },
  { path: 'due/:reminderId', element: <DueNowPage /> },
  {
    path: 'enquiries',
    element: <EnquiriesArea />,
    children: [
      { index: true, element: <Enquiries /> },
      { path: 'new', element: <NewEnquiry /> },
      { path: ':enquiryId', element: <EnquiryPage /> },
      { path: ':enquiryId/edit', element: <EditEnquiry /> },
    ],
  },
  { path: 'calendar', element: <Calendar /> },
  { path: 'menu-library', element: <MenuLibrary /> },
  { path: 'guests', element: <Navigate to="/app" replace /> },
  {
    element: <SettingsDesk />,
    children: [
      { path: 'account', element: <Account /> },
      { path: 'account/security', element: <Security /> },
      { path: 'account/notifications', element: <NotificationSettings /> },
      { path: 'account/personalisation', element: <Personalisation /> },
      { path: 'settings', element: <General /> },
      { path: 'settings/members', element: <Members /> },
      { path: 'settings/sign-in-rules', element: <SignInRules /> },
      { path: 'settings/plan-and-billing', element: <PlanAndBilling /> },
      { path: 'settings/plan-and-billing/credits', element: <CreditEntries /> },
      { path: 'settings/sign-in-rules/single-sign-on', element: <SingleSignOn /> },
      { path: 'settings/vendors', element: <Vendors /> },
      { path: 'settings/vendors/payment-reminders', element: <PaymentReminders /> },
      { path: 'settings/data-and-control', element: <DataAndControl /> },
      { path: 'settings/data-and-control/export', element: <ExportAllData /> },
      { path: 'settings/data-and-control/email-domains', element: <EmailDomains /> },
      { path: 'settings/data-and-control/audit-log', element: <AuditLog /> },
      { path: 'settings/data-and-control/guest-request', element: <GuestRequest /> },
      { path: 'settings/data-and-control/delete-guest-data', element: <DeleteGuestData /> },
    ],
  },
];

/**
 * Three audiences, separated in the tree rather than by a flag.
 *
 *   /        public — anybody, no account, no authentication
 *   /app     the product — signed in, scoped to an organisation
 *   /i/:tok  a guest — reached by an invitation, will never install anything
 *   /s/:tok  a room screen — a TV or projector, shown what guests see (sc-3897)
 *   /b/:tok  a budget shared with somebody who has no account (sc-94)
 *   /door/:id, /night/:id  the night in a staff account's browser: check-in and the shift page (sc-28230)
 *
 * Separated structurally because the alternative is one tree with conditions in
 * it, and a condition is something that can be forgotten on a new route. A
 * guest route under `/app` would inherit a shell built for an organisation
 * member and would look authenticated.
 *
 * `/app/guests` opens Today until the Guests epic gives the web a page of its
 * own (sc-39509): an old link still lands somewhere.
 */
export const routes = [
  {
    element: <PageArrival />,
    children: [
      { path: '/', element: <Home /> },
      { path: '/sign-in', element: <SignIn /> },
      { path: '/sign-in/code', element: <TwoFactorSignIn /> },
      { path: '/sign-in/sso', element: <SingleSignOnReturn /> },
      { path: '/two-factor/recovery', element: <LostTwoFactor /> },
      { path: '/two-factor/again', element: <TwoFactorAgain /> },
      { path: '/two-factor/not-me', element: <RecoveryNotMe /> },
      { path: '/register', element: <Register /> },
      { path: '/delete-account', element: <DeleteAccountPage /> },
      { path: '/forgot-password', element: <ForgotPassword /> },
      { path: '/reset-password', element: <ResetPassword /> },
      { path: '/oauth/google', element: <OAuthCallback provider="google" /> },
      { path: '/oauth/apple', element: <OAuthCallback provider="apple" /> },
      { path: '/verify-email', element: <VerifyEmail /> },
      { path: '/verify-phone', element: <VerifyPhone /> },
      { path: '/phone', element: <ChangePhone /> },
      { path: '/complete-profile', element: <CompleteProfile /> },
      { path: '/status', element: <Status /> },
      { path: '/pricing', element: <Pricing /> },
      { path: '/terms', element: <Legal doc="terms" /> },
      { path: '/privacy', element: <Legal doc="privacy" /> },
      { path: '/refund-policy', element: <Legal doc="refund" /> },
      { path: '/join/:token', element: <Join /> },
      { path: '/unsubscribe/guest-replies', element: <GuestReplyEmails /> },
      { path: '/your-messages', element: <YourMessagesFromEmail /> },
      { path: '/your-messages/texts', element: <YourMessagesFromText /> },
      { path: '/your-messages/staff', element: <YourMessagesFromStaffText /> },
      {
        path: '/app',
        element: <AppLayout pages={appPages} />,
        children: appPages,
      },
      {
        path: '/app/events/:eventId/schedule/cues/:owner',
        element: <AppLayout bare />,
        children: [{ index: true, element: <CuePreview /> }],
      },
      {
        path: '/app/events/:eventId/schedule/crew',
        element: <AppLayout bare />,
        children: [{ index: true, element: <CrewPreview /> }],
      },
      {
        path: '/preview',
        element: <AppLayout bare />,
        children: [{ path: 'events/:eventId/meals', element: <MealPreview /> }],
      },
      {
        path: '/support',
        element: <AppLayout bare />,
        children: [
          { path: 'organisations/:organisationId/contract', element: <StaffContract /> },
          { path: 'organisations/:organisationId/billing', element: <SupportBilling /> },
        ],
      },
      {
        path: '/i/:token',
        element: <GuestLayout />,
        children: [
          { index: true, element: <Invitation /> },
          { path: 'messages', element: <YourMessagesFromPage /> },
        ],
      },
      {
        path: '/i/whatsapp/:token',
        element: <GuestLayout />,
        children: [{ index: true, element: <Invitation fromWhatsApp="invitation" /> }],
      },
      {
        path: '/i/whatsapp/reminder/:token',
        element: <GuestLayout />,
        children: [{ index: true, element: <Invitation fromWhatsApp="reminder" /> }],
      },
      { path: '/s/:token', element: <RoomScreenPage /> },
      { path: '/b/:token', element: <SharedBudgetPage /> },
      { path: '/c/:token', element: <CuePageRoute /> },
      { path: '/crew/:token', element: <CrewPageRoute /> },
      { path: '/w/:token', element: <StaffLinkPage /> },
      { path: '/floor/:eventId', element: <FloorPage /> },
      { path: '/d', element: <RedeemPage /> },
      { path: '/d/:code', element: <RedeemPage /> },
      { path: '/d/in/:eventId', element: <RedeemPage /> },
      { path: '/door/:eventId', element: <DoorCheckInPage /> },
      { path: '/night/:eventId', element: <ShiftNightPage /> },
      { path: '/demo/*', element: <DemoRoute /> },
      { path: '*', element: <NotFound /> },
    ],
  },
];

export const router = createBrowserRouter(routes);

import {
  type FormEvent,
  type ReactNode,
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import {
  Link,
  Navigate,
  Route,
  Routes,
  useLocation,
  useNavigate,
  useSearchParams,
} from 'react-router';

import i18next, { type TFunction } from 'i18next';

import { Glyph } from '../components/Glyph.tsx';
import { NotFound } from '../routes/public/NotFound.tsx';
import { offButton } from '../offButton.ts';
import { offField } from '../offField.ts';
import { ALL_DATES_PAGES } from './allDates.ts';
import { BoardPage, NewHere, OrLine, Providers } from './BoardPage.tsx';
import { Billing } from './Billing.tsx';
import { BILLING_PAGES, COMPARE_PAGES } from './billing.ts';
import { BA_PAGES } from './billingAccount.ts';
import { PURCHASE_PAGES } from './outstandingPurchase.ts';
import { A_PAGES } from './planBillingA.ts';
import { RATES_PAGES } from './messageRates.ts';
import { TI_PAGES } from './taxInvoices.ts';
import { DeleteAccountPage } from './DeleteAccountPage.tsx';
import { DELETE_PAGES, GONE_BY } from './deleteAccount.ts';
import { ContractBilling } from './ContractBilling.tsx';
import { ContractEmail } from './ContractEmail.tsx';
import { CONTRACT_PAGES } from './contract.ts';
import { AllCredits } from './Credits.tsx';
import { CREDITS_PAGES } from './credits.ts';
import { StaffContract } from './StaffContract.tsx';
import { SupportBilling } from './SupportBilling.tsx';
import { UsageWarning } from './UsageWarning.tsx';
import { USAGE_WARNING_PAGES } from './usageWarning.ts';
import { CoverChoice } from './CoverChoice.tsx';
import { COVER_STATES, coverHref } from './coverChoice.ts';
import { LimitReached } from './LimitReached.tsx';
import { ReadOnly } from './ReadOnly.tsx';
import { LIMIT_PAGES } from './limitReached.ts';
import { PlanLock } from './PlanLock.tsx';
import { PLAN_LOCK_PAGES } from './planLock.ts';
import { READ_ONLY_PAGES } from './readOnly.ts';
import { kept } from './readOnlyRecovery.ts';
import { Calendar } from './Calendar.tsx';
import { Consultations } from './Consultations.tsx';
import { CONSULTATION_PAGES } from './consultations.ts';
import { TellClient } from './TellClient.tsx';
import { TELL_PAGES } from './tellClient.ts';
import { CALENDAR_PAGES } from './calendar.ts';
import { CREATE_PAGES } from './createOrg.ts';
import { TERMS_AT_FOUNDING_PAGES, TERMS_REFUSED_PAGES } from './termsAtFounding.ts';
import { DOOR_PAGES } from './doorCode.ts';
import { NO_ORG_PAGE } from './noOrg.ts';
import { OUTSIDE_MEMBER_PAGE, OUTSIDE_PAGE, OUTSIDE_SERVICE_PAGE } from './outsideEvents.ts';
import { AREA_LINK_PAGE, LINK_PAGE } from './eventLink.ts';
import { EVENT_LOAD_PAGE } from './messagesEventLoad.ts';
import { EventPage } from './EventPage.tsx';
import { Events } from './Events.tsx';
import { NewEventTop } from './NewEventTop.tsx';
import { EVENTS_PAGES } from './events.ts';
import { ENQUIRIES_PAGES } from './enquiries.ts';
import { ENQUIRY_EVENT_PAGES } from './enquiryToEvent.ts';
import { ASSIST_PAGES } from './assistantDraft.ts';
import { ASSISTANT_PAGES, AssistantAreas } from './AssistantAreas.tsx';
import { OVERVIEW_PAGES } from './overviewAnswers.ts';
import { FLOOR_PAGES } from './floorPlanSeed.ts';
import { SEAT_PAGES } from './seatAssistSeed.ts';
import { BUDGET_ASSIST_PAGES, BudgetAssistant } from './BudgetAssistant.tsx';
import { RUNNING_ORDER_PAGES } from './runningOrder.ts';
import { ERASE_PAGES } from './enquiryErase.ts';
import { EnquiriesArea, EnquiriesList } from './Enquiries.tsx';
import { EditEnquiry, NewEnquiry } from './EnquiryForm.tsx';
import { EnquiryPage } from './EnquiryPage.tsx';
import { ACCOUNT_PAGES } from './account.ts';
import { DATA_CONTROL_PAGES } from './dataControlPages.ts';
import { GENERAL_PAGES } from './general.ts';
import { MESSAGES_PAGES } from './messages.ts';
import { SeatFromListPage } from './SeatFromList.tsx';
import { SeatingPage } from './Seating.tsx';
import { LIST_PAGES } from './seatListSample.ts';
import { SEATING_PAGES } from './seating.ts';
import { SchedulePage } from './Schedule.tsx';
import { SCHEDULE_PAGES } from './schedule.ts';
import { StartSchedulePage } from './StartSchedule.tsx';
import { START_PAGES } from './startSchedule.ts';
import { GetBackInBoard } from './GetBackIn.tsx';
import { GuestPage } from './Guest.tsx';
import { WalletPassPage } from './Wallet.tsx';
import { WALLET_PAGES } from './wallet.ts';
import { MealStepPage } from './MealStep.tsx';
import { HandoffPage } from './Handoff.tsx';
import { HANDOFF_PAGES, forgetAnyway } from './handoff.ts';
import { PHONE_FIT_PAGES } from './longName.ts';
import { DESK_FIT_PAGES } from './deskFit.ts';
import { NOW_STATE_NAMES, NOW_STATES } from './todayRun.ts';
import { READS_STATE_NAMES, READS_STATES } from './NowReads.tsx';
import { GUEST_PAGES } from './guest.ts';
import { LINK_CARD_PAGES } from './linkCard.ts';
import { GUEST_KITCHEN_PAGES } from './guestKitchen.ts';
import { GUEST_PARTY_PAGES } from './guestCompanions.ts';
import { GUEST_HOUSEHOLD_PAGES } from './guestHouseholdAnswer.ts';
import { GUEST_ASK_PAGES } from './guestAskStates.ts';
import { GUEST_CARD_PAGES } from './guestCard.ts';
import { GUEST_COVER_PAGES } from './guestCover.ts';
import { GUEST_DAY_PAGES } from './guestDay.ts';
import { GUEST_PROGRAMME_PAGES } from './guestProgramme.ts';
import { GUEST_TABLE_PAGES } from './guestTable.ts';
import { GUEST_NOTE_PAGES } from './guestNote.ts';
import { GUEST_DATES_PAGES } from './guestDates.ts';
import { GUEST_LINK_PAGES } from './guestLink.ts';
import { GUEST_CHANGE_PAGES } from './guestChange.ts';
import { GUEST_DATES_ASK_PAGES } from './guestDatesAsk.ts';
import { Guests } from './Guests.tsx';
import { GuestImport } from './GuestImport.tsx';
import { IMPORT_PAGES } from './guestImport.ts';
import { GUESTS_PAGES } from './guests.ts';
import { GuestsMark } from './GuestsMark.tsx';
import { MARK_PAGES } from './guestsMark.ts';
import { GuestsMany } from './GuestsMany.tsx';
import { GuestsSeating } from './GuestsSeating.tsx';
import { MANY_PAGES } from './guestsMany.ts';
import { SEATING_PAGES as GUEST_SEATING_PAGES } from './guestsSeating.ts';
import { KitchenPage } from './Kitchen.tsx';
import { KitchenSheetPage } from './KitchenSheet.tsx';
import { SHEET_PAGES, STATION_PAGES } from './kitchenSheet.ts';
import { MenuPage } from './MenuServed.tsx';
import { MENU_PAGES } from './menuServed.ts';
import { COURSES_PAGES } from './menuCourses.ts';
import { MENU_COSTS_PAGES } from './menuCosts.ts';
import { CostsPage } from './MenuCosts.tsx';
import { PICKS_PAGES } from './seePicks.ts';
import { PARTY_PAGES } from './mealParty.ts';
import { MEAL_PAGES } from './mealStep.ts';
import { MenuLibraryPage } from './MenuLibrary.tsx';
import { LIBRARY_PAGES } from './menuLibrary.ts';
import { CHANGES_PAGES, KITCHEN_PAGES, SHEET_A_PAGES } from './kitchen.ts';
import { LegalPage } from './Legal.tsx';
import { LEGAL_PAGES, type LegalLang, REFUND_PAGES } from './legal.ts';
import { FrontPage } from './FrontPage.tsx';
import { FrontPricing } from './FrontPricing.tsx';
import { FRONT_PAGES } from './frontPage.ts';
import { PreviewReset, PreviewSignIn } from './PreviewSignIn.tsx';
import { PREVIEW_SIGN_IN_PAGES } from './previewSignIn.ts';
import { SignUpClosed } from './SignUpClosed.tsx';
import { CLOSED_PAGES } from './signUpClosed.ts';
import { PricingPage } from './Pricing.tsx';
import { PRICING_PAGES } from './pricing.ts';
import { NewAccountBoard } from './NewAccount.tsx';
import { NOTIFICATIONS_PAGES } from './notifications.ts';
import { PassPage } from './Pass.tsx';
import { PASS_PAGES } from './pass.ts';
import { QueuePage } from './Queue.tsx';
import { HowItsGoingPage } from './HowItsGoing.tsx';
import { SERVICE_STATES, SERVICE_STATE_WHAT } from './howItsGoing.ts';
import { ServiceRoomPage } from './ServiceRoom.tsx';
import { ROOM_STATES, ROOM_STATE_WHAT } from './serviceRoom.ts';
import { ServiceFirePage } from './ServiceFire.tsx';
import { ServiceInEventPage } from './ServiceInEvent.tsx';
import { SERVICE_CRUMB_PAGES } from './serviceInEvent.ts';
import { AutomaticMessagesPage } from './AutomaticMessages.tsx';
import { AUTO_STATES, AUTO_STATE_WHAT } from './automaticMessages.ts';
import { BeforeYouCome } from './BeforeYouCome.tsx';
import { GuestAppWeb } from './GuestAppWeb.tsx';
import { ReplyReceipt } from './ReplyReceipt.tsx';
import { RR_AT, RR_STATES, RR_STATE_WHAT } from './replyReceipt.ts';
import { GAW_AT, GAW_STATES, GAW_STATE_WHAT } from './guestAppWeb.ts';
import { BYC_AT, BYC_PREVIEWS, BYC_PREVIEW_WHAT } from './beforeYouCome.ts';
import { FIRE_STATES, FIRE_STATE_WHAT } from './serviceFire.ts';
import { HowServiceWentPage } from './HowServiceWent.tsx';
import { HSW_STATES, HSW_STATE_WHAT } from './howServiceWent.ts';
import { QUEUE_STATES, type QueueStateName } from './queue.ts';
import { JobsShiftsPage } from './JobsShifts.tsx';
import { StaffHoursPage } from './StaffHours.tsx';
import { HOURS_PAGES } from './hours.ts';
import { ShiftClockPage } from './ShiftClock.tsx';
import { SHIFT_CLOCK_PAGES } from './shiftClock.ts';
import { BRIEFING_PAGES, NOTICE_PAGES } from './briefing.ts';
import { RosterPage } from './Roster.tsx';
import { ROSTER_PAGES } from './roster.ts';
import { RosterPastePage } from './RosterPaste.tsx';
import { ROSTER_PASTE_PAGES } from './rosterPaste.ts';
import { JOBS_PAGES } from './shifts.ts';
import { RunViewPage } from './RunView.tsx';
import { RoomScreenPage } from './RoomScreen.tsx';
import { SCREEN_PAGES } from './roomScreen.ts';
import { CuePageRoute, CuePreviewRoute } from './CuePage.tsx';
import { CREW_PAGES } from './crewLinks.ts';
import { CrewPageRoute, CrewPreviewRoute } from './CrewPage.tsx';
import { CUE_PAGES } from './cueLinks.ts';
import { TEXT_ME_PAGES } from './textMe.ts';
import { RUN_PAGES } from './runView.ts';
import { NightPage } from './Night.tsx';
import { NIGHT_KEPT_PAGES, NIGHT_PAGES } from './night.ts';
import { StationsPage } from './Stations.tsx';
import { STAFF_TAB_PAGES } from './staffTabs.ts';
import { SUPPORT_BILLING_PAGES } from './supportBilling.ts';
import { SUPPORT_CREDITS_PAGES } from './supportCredits.ts';
import { SUPPORT_OVERRIDE_PAGES } from './supportOverride.ts';
import { SUPPORT_VERSION_PAGES } from './supportPlansVersion.ts';
import { SUPPORT_CANCELLATION_PAGES } from './supportCancellation.ts';
import { SUPPORT_REFUND_PAGES } from './supportRefund.ts';
import { SUPPORT_SWITCH_PAGES } from './supportSwitch.ts';
import { SUPPORT_TRIAL_PAGES } from './supportTrial.ts';
import { STATIONS_PAGES } from './stations.ts';
import { TeamPage } from './Team.tsx';
import { TEAM_STATES, type TeamStateName } from './team.ts';
import { leave } from './chosenScheme.ts';
import { PERSONALISATION_PAGES } from './personalisation.ts';
import { SECURITY_PAGES } from './security.ts';
import { Notice } from './parts.tsx';
import { People } from './People.tsx';
import { PEOPLE_PAGES } from './people.ts';
import { Redeem } from './Redeem.tsx';
import { DoorCheckIn, ShiftPage } from './DoorCheckIn.tsx';
import { CHECK_IN_PAGES } from './doorCheckIn.ts';
import { FloorSendBack } from './FloorSendBack.tsx';
import { FLOOR_SEND_BACK_PAGES } from './floorSendBack.ts';
import { MyNight, MyNightFloor } from './MyNight.tsx';
import { MY_NIGHT_PAGES } from './myNight.ts';
import { CantMakeIt } from './CantMakeIt.tsx';
import { CANT_PAGES } from './cantMakeIt.ts';
import { REDEEM_PAGES } from './redeem.ts';
import { StaffSignIn } from './StaffSignIn.tsx';
import { STAFF_SIGN_IN_PAGES } from './staffSignIn.ts';
import { PRIVACY_LINK_PAGES } from './privacyLink.ts';
import { Settings } from './Settings.tsx';
import { SETTINGS_PAGES } from './settings.ts';
import { SIGN_IN_RULES_PAGES } from './signInRules.ts';
import {
  BREAK_GLASS_PATH,
  SIGN_IN_SSO,
  SIGN_IN_SSO_PAGES,
  SSO_PAGES,
  passwordOutcome,
  refusedUnderRequired,
  ssoDomainOf,
  ssoSignInOf,
} from './singleSignOn.ts';
import { BreakGlass } from './BreakGlass.tsx';
import { BreakGlassControl, SsoHandoff, SsoRefusedStep } from './SignInSso.tsx';
import { SWITCHER_PAGES } from './switcher.ts';
import { QUOTES_PAGES, forgetBudget } from './quotes.ts';
import { BUDGET_PAGES } from './budgetPages.ts';
import { DECIDE_PAGES } from './decide.ts';
import { LONG_PAGES, TABLE_PAGES } from './longAmounts.ts';
import { PAYERS_PAGES } from './payers.ts';
import { PAYMENTS_PAGES } from './payments.ts';
import { PLAN_PAGES } from './plan.ts';
import { COSTS_PAGES } from './whatItCosts.ts';
import { SHARE_PAGES } from './share.ts';
import { ShareRecipient } from './ShareRecipient.tsx';
import { STAFF_RATES_PAGES } from './staffRates.ts';
import { TEMPLATE_LIST_PAGES } from './templateList.ts';
import { TEMPLATES_PAGES } from './templates.ts';
import { Today } from './Today.tsx';
import { SEARCH_PAGES, searchStart, searchStateOf } from './search.ts';
import { TwoFactorBoard } from './TwoFactor.tsx';
import { LinkCard } from './LinkCard.tsx';
import { Unsubscribe } from './Unsubscribe.tsx';
import { UNSUBSCRIBE_PAGES } from './unsubscribe.ts';
import { StartFailed } from './StartFailed.tsx';
import { START_FAILED_PAGES } from './startFailed.ts';
import { VendorsMoved } from './Vendors.tsx';
import { VENDORS_PAGES } from './vendors.ts';
import { WaysInBoard } from './WaysIn.tsx';
import {
  backIn,
  emailProblemOnLeave,
  GET_BACK_IN_PAGES,
  LOCK_MS,
  NEW_ACCOUNT_PAGES,
  problemAfterTyping,
  refuse,
  SAMPLE,
  type SignInProblems,
  signInProblems,
  timeOfDay,
  TWO_FACTOR_PAGES,
  twoFactorAt,
  WAYS_IN_PAGES,
} from './rules.ts';
import './demo.css';

const BUSY_MS = 900;

/** `lang` is set where the words have no catalogue key and stay English. */
type SignInNotice = { title: string; body: string; lang?: 'en' };

/** The states the board draws, each opened from the demo's home. */
const TODAY_MOMENTS: { key: string; name: string }[] = [
  { key: 'plan', name: 'A planning day' },
  { key: 'plan&invites=none', name: 'A planning day, invitations not sent' },
  { key: 'plan&starts=later', name: 'A planning day, the event starts later today' },
  { key: 'plan&week=rows', name: 'A planning day, events sharing days in rows' },
  { key: 'plan&needs=one', name: 'A planning day, one thing needs you' },
  { key: 'plan&needs=overdue', name: 'A planning day, overdue rows first' },
  { key: 'plan&needs=none', name: 'A planning day, nothing needs you' },
  {
    key: 'plan&needs=overdue&name=long',
    name: 'A planning day, an overdue row for an event name of 120 characters',
  },
  { key: 'planNow', name: 'A planning day, built now' },
  { key: 'day', name: 'The event day, Now as the run of show' },
  ...NOW_STATES.filter((state) => state !== 'on').map((state) => ({
    key: `day&now=${state}`,
    name: `The event day, ${NOW_STATE_NAMES[state]}`,
  })),
  ...READS_STATES.map((state) => ({
    key: `day&reads=${state}`,
    name: `The event day, Now's reads stop landing (sc-62416): ${READS_STATE_NAMES[state]}`,
  })),
  { key: 'day&now=over&reads=asOfDay', name: 'The event day, past its end, the line with its day' },
  {
    key: 'dayNow',
    name: 'The event day, built now (also after a refused read, or a first read failing)',
  },
  { key: 'quiet', name: 'A quiet week' },
  { key: 'first', name: 'A first run' },
  { key: 'firstAsk', name: 'A first run, without Create events' },
];

/** `fillsEmail`: the sign-in knew whose it was, so Email arrives filled. */
const SIGN_IN_STATES: {
  key: string;
  name: string;
  notice?: (t: TFunction, language: LegalLang) => SignInNotice;
  fillsEmail?: true;
}[] = [
  { key: 'first-visit', name: 'Signed out, first visit' },
  {
    key: 'signed-out',
    name: 'You were signed out',
    notice: (t) => ({ title: t('signIn.endedTitle'), body: t('signIn.endedBody') }),
  },
  {
    key: 'being-deleted',
    name: 'Signing in to an account being deleted (sc-206806)',
    notice: () => ({
      title: 'This account is being deleted.',
      body: `It will be gone by ${GONE_BY}.`,
      lang: 'en',
    }),
  },
  {
    key: 'code-timed-out',
    name: 'That sign-in timed out',
    notice: (t) => ({ title: t('signIn.codeTimedOutTitle'), body: t('signIn.endedBody') }),
    fillsEmail: true,
  },
  {
    key: 'rule',
    name: 'Signed out by Ire Events’s rule',
    notice: (t) => ({
      title: t('signIn.timedOutTitle', { organisation: SAMPLE.organisation }),
      body: t('signIn.timedOutBody', { organisation: SAMPLE.organisation, count: 30 }),
    }),
    fillsEmail: true,
  },
  {
    key: 'google-failed',
    name: 'Google sign-in did not work',
    notice: (t) => ({
      title: t('signIn.providerFailedTitle', { provider: 'Google' }),
      body: t('signIn.providerFailedBody', { provider: 'Google' }),
    }),
  },
  {
    key: 'failed',
    name: 'Signing in did not work',
    notice: (t) => ({ title: t('signIn.failedTitle'), body: t('signIn.failedBody') }),
  },
  { key: 'locked', name: 'Too many tries' },
  {
    key: 'provider-only',
    name: 'Ire Events signs in with Google or Apple only',
    notice: (t, language) => ({
      title: t('signIn.providerOnlyTitle', { organisation: SAMPLE.organisation }),
      body: t('signIn.providerOnlyBody', {
        organisation: SAMPLE.organisation,
        providers: new Intl.ListFormat(language, { type: 'disjunction' }).format([
          'Google',
          'Apple',
        ]),
      }),
    }),
    fillsEmail: true,
  },
];

export default function Demo() {
  const { state } = useLocation() as { state: { from?: string } | null };
  const [from] = useState(() => state?.from ?? '/sign-in');
  const [drawn, setDrawn] = useState<ReadonlySet<PageId>>(() => new Set());
  const [left, setLeft] = useState<PageId | null>(null);

  useEffect(() => leave, []);
  useEffect(() => {
    // On Back the browser would put the window where it was after DemoPage scrolls its page to the top.
    const restoration = history.scrollRestoration;
    history.scrollRestoration = 'manual';
    return () => {
      history.scrollRestoration = restoration;
    };
  }, []);

  return (
    <Routes>
      <Route
        index
        element={<DemoHome from={from} home={{ drawn, left, draw: setDrawn, leave: setLeft }} />}
      />
      <Route path="sign-in" element={<SignInBoard />} />
      <Route path="create-account" element={<NewAccountBoard />} />
      <Route path="delete-account" element={<DeleteAccountPage />} />
      <Route path="get-back-in" element={<GetBackInBoard />} />
      <Route path="two-factor" element={<TwoFactorBoard />} />
      <Route path="ways-in" element={<WaysInBoard />} />
      <Route path={BREAK_GLASS_PATH.replace('/demo/', '')} element={<BreakGlass />} />
      <Route path="terms" element={<LegalPage doc="terms" />} />
      <Route path="privacy" element={<LegalPage doc="privacy" />} />
      <Route path="refund-policy" element={<LegalPage doc="refund-policy" />} />
      <Route path="pricing" element={<PricingPage />} />
      <Route path="front-pricing" element={<FrontPricing />} />
      <Route path="front-page" element={<FrontPage />} />
      <Route path="sign-up-closed" element={<SignUpClosed />} />
      <Route path="preview-sign-in" element={<PreviewSignIn />} />
      <Route path="preview-reset" element={<PreviewReset />} />
      {/* Kept so a link to /demo/signed-in opens Today rather than the not-found page. */}
      <Route path="signed-in" element={<Navigate to="/demo/today" replace />} />
      <Route path="today" element={<Today />} />
      <Route path="search" element={<SearchBoard />} />
      <Route path="events" element={<Events />} />
      <Route path="enquiries" element={<EnquiriesArea />}>
        <Route index element={<EnquiriesList />} />
        <Route path="new" element={<NewEnquiry />} />
        <Route path=":id" element={<EnquiryPage />} />
        <Route path=":id/edit" element={<EditEnquiry />} />
      </Route>
      <Route path="events/new" element={<NewEventTop />} />
      <Route path="events/:id" element={<EventPage />} />
      <Route path="events/:id/dates" element={<EventPage dates />} />
      <Route path="events/:id/messages" element={<EventPage messages />} />
      <Route path="events/:id/messages/automatic" element={<EventPage messages automatic />} />
      <Route path="events/:id/seating" element={<SeatingPage />} />
      <Route path="events/:id/seating/list" element={<SeatFromListPage />} />
      <Route path="events/:id/kitchen" element={<KitchenPage />} />
      <Route path="events/:id/kitchen/sheet" element={<KitchenSheetPage />} />
      <Route path="events/:id/menu" element={<MenuPage />} />
      <Route path="events/:id/menu/costs" element={<CostsPage />} />
      <Route path="events/:id/staff" element={<Navigate to="roster" replace />} />
      <Route path="events/:id/staff/stations" element={<StationsPage />} />
      <Route path="events/:id/staff/roster" element={<RosterPage />} />
      <Route path="events/:id/staff/roster/paste" element={<RosterPastePage />} />
      <Route path="events/:id/staff/jobs" element={<JobsShiftsPage />} />
      <Route path="events/:id/staff/hours" element={<StaffHoursPage />} />
      <Route path="events/:id/service" element={<ServiceInEventPage />} />
      <Route path="events/:id/schedule" element={<SchedulePage />} />
      <Route path="events/:id/schedule/start-from" element={<StartSchedulePage />} />
      <Route path="events/:id/schedule/cues/:who" element={<CuePreviewRoute />} />
      <Route path="events/:id/schedule/crew" element={<CrewPreviewRoute />} />
      <Route path="events/:id/run" element={<RunViewPage />} />
      <Route path="events/:id/night" element={<NightPage />} />
      <Route path="events/:id/assistant" element={<AssistantAreas />} />
      <Route path="events/:id/assistant/budget" element={<BudgetAssistant />} />
      <Route path="screen/:place" element={<RoomScreenPage />} />
      <Route path="cue/:who" element={<CuePageRoute />} />
      <Route path="crew" element={<CrewPageRoute />} />
      <Route path="handoff" element={<HandoffPage />} />
      <Route path="calendar" element={<Calendar />} />
      <Route path="consultations" element={<Consultations />} />
      <Route path="tell-client" element={<TellClient />} />
      <Route path="menu-library" element={<MenuLibraryPage />} />
      <Route path="settings" element={<Settings />} />
      <Route path="settings/members" element={<Settings />} />
      <Route path="settings/account" element={<Settings open="account" />} />
      <Route path="settings/security" element={<Settings open="security" />} />
      <Route path="settings/notifications" element={<Settings open="notifications" />} />
      <Route path="settings/personalisation" element={<Settings open="personalisation" />} />
      <Route path="settings/general" element={<Settings open="general" />} />
      <Route path="settings/sign-in-rules" element={<Settings open="signInRules" />} />
      <Route
        path="settings/sign-in-rules/single-sign-on"
        element={<Settings open="signInRules" sso />}
      />
      <Route
        path="settings/data"
        element={<KeepQuery to="settings/data-and-control/delete-guest-data" />}
      />
      <Route path="settings/data-and-control" element={<Settings open="data" />} />
      <Route
        path="settings/data-and-control/email-domains"
        element={<Settings open="data" page="emailDomains" />}
      />
      <Route
        path="settings/data-and-control/audit-log"
        element={<Settings open="data" page="auditLog" />}
      />
      <Route
        path="settings/data-and-control/export"
        element={<Settings open="data" page="export" />}
      />
      <Route
        path="settings/data-and-control/delete-guest-data"
        element={<Settings open="data" page="deleteGuestData" />}
      />
      <Route
        path="settings/data-and-control/guest-request"
        element={<Settings open="data" page="guestRequest" />}
      />
      <Route path="settings/vendors" element={<Settings open="vendors" />} />
      <Route path="settings/plan-and-billing" element={<Billing />} />
      <Route path="settings/plan-and-billing/credits" element={<AllCredits />} />
      <Route path="settings/plan-and-billing/contract" element={<ContractBilling />} />
      <Route path="support/contract" element={<StaffContract />} />
      <Route path="support/billing" element={<SupportBilling />} />
      <Route path="contract-email" element={<ContractEmail />} />
      <Route path="usage-warning" element={<UsageWarning />} />
      <Route path="limit-reached" element={<LimitReached />} />
      <Route path="cover-choice" element={<CoverChoice />} />
      <Route path="plan-lock" element={<PlanLock />} />
      <Route path="read-only" element={<ReadOnly />} />
      <Route path="settings/payment-reminders" element={<Settings open="vendors" reminders />} />
      <Route path="people" element={<People />} />
      <Route path="redeem" element={<Redeem />} />
      <Route path="shift-clock" element={<ShiftClockPage />} />
      <Route path="floor" element={<FloorSendBack />} />
      <Route path="check-in" element={<DoorCheckIn />} />
      <Route path="check-in/shift" element={<ShiftPage />} />
      <Route path="staff-sign-in" element={<StaffSignIn />} />
      <Route path="my-night" element={<MyNight />} />
      <Route path="my-night/floor" element={<MyNightFloor />} />
      <Route path="staff-link/cant-make-it" element={<CantMakeIt />} />
      <Route path="vendors" element={<VendorsMoved />} />
      <Route path="share/:scope" element={<ShareRecipient />} />
      <Route path="unsubscribe" element={<Unsubscribe />} />
      <Route path="start-failed" element={<StartFailed />} />
      <Route path="link-card" element={<LinkCard />} />
      <Route path="guest" element={<GuestPage />} />
      <Route path="wallet-pass" element={<WalletPassPage />} />
      <Route path="guest/meal" element={<MealStepPage />} />
      <Route path="guests" element={<Guests />} />
      <Route path="guests/select" element={<GuestsMark />} />
      <Route path="guests/many" element={<GuestsMany />} />
      <Route path="guests/seating" element={<GuestsSeating />} />
      <Route path="guests/import" element={<GuestImport />} />
      <Route path="pass" element={<PassPage />} />
      <Route path="queue" element={<QueuePage />} />
      <Route path="team" element={<TeamPage />} />
      <Route path="how-its-going" element={<HowItsGoingPage />} />
      <Route path="service-fire" element={<ServiceFirePage />} />
      <Route path="how-service-went" element={<HowServiceWentPage />} />
      <Route path="automatic-messages" element={<AutomaticMessagesPage />} />
      <Route path="before-you-come" element={<BeforeYouCome />} />
      <Route path="guest-app-web" element={<GuestAppWeb />} />
      <Route path="reply-receipt" element={<ReplyReceipt />} />
      <Route path="service-room" element={<ServiceRoomPage />} />
      <Route path="later" element={<Later />} />
      <Route path="*" element={<NotFound />} />
    </Routes>
  );
}

const PAGE_IDS = [
  '26',
  '31221',
  '29',
  '30',
  '32',
  '32-library',
  '32-sheet',
  '32-kitchen',
  '33',
  '34',
  '35',
  '81',
  '81-quotes',
  '81-budget',
  '36',
  '31',
  '28',
  '38',
  '37',
  '27',
  '41',
  '190493',
] as const;

type PageId = (typeof PAGE_IDS)[number];

/** Held by Demo rather than the home, so a board's way back and the browser's Back find the same pages drawn (sc-124967). */
interface Home {
  drawn: ReadonlySet<PageId>;
  left: PageId | null;
  draw: (drawn: ReadonlySet<PageId>) => void;
  leave: (page: PageId) => void;
}

const HomeContext = createContext<Home | null>(null);
const LeaveContext = createContext<() => void>(() => undefined);

function DemoHome({ from, home }: { from: string; home: Home }) {
  const navigate = useNavigate();
  const every = PAGE_IDS.every((id) => home.drawn.has(id));

  useEffect(() => {
    forgetBudget();
    forgetAnyway();
    kept.forget();
  }, []);

  return (
    <main id="content" className="demo-home">
      <header className="demo-home-header">
        <h1>Design demo</h1>
        <div className="demo-home-actions">
          <button
            className="link-button"
            type="button"
            onClick={() => home.draw(new Set(every ? [] : PAGE_IDS))}
          >
            {every ? 'Hide every board' : 'Show every board'}
          </button>
          <button className="button" type="button" onClick={() => void navigate(from)}>
            Close
          </button>
        </div>
      </header>
      <HomeContext value={home}>
        <p className="demo-home-line">
          The designs, working on sample data. Nothing is sent. Sign in with{' '}
          <strong>{SAMPLE.email}</strong> and <strong>{SAMPLE.password}</strong>. The code from the
          email or the phone is <strong>{SAMPLE.code}</strong>. The authenticator’s code is{' '}
          <strong>{SAMPLE.authenticator}</strong>, a recovery code{' '}
          <strong>{SAMPLE.recovery}</strong>, and <strong>{SAMPLE.usedRecovery}</strong> one used
          already.
        </p>

        <DemoPage id="26" title="26 · Foundation">
          <h3>Search in A · Command palette (sc-39534) · desktop</h3>
          <BoardPages pages={SEARCH_PAGES} />
          <h3>
            When the web cannot start: Soirely could not open, and Try again (sc-162066) · desktop,
            phone and 320 px
          </h3>
          <BoardPages pages={START_FAILED_PAGES} />
        </DemoPage>

        <DemoPage id="31221" title="31221 · Enquiries">
          <h3>
            Enquiries, New enquiry, an enquiry’s page and Search enquiries (sc-31226, sc-42749) ·
            desktop, and 320 px
          </h3>
          <BoardPages pages={ENQUIRIES_PAGES} />
          <h3>Consultations on an enquiry (sc-31228) · desktop, and 320 px</h3>
          <BoardPages pages={CONSULTATION_PAGES} />
          <h3>Tell the client (sc-37133) · desktop, and 320 px</h3>
          <BoardPages pages={TELL_PAGES} />
          <h3>An enquiry becomes an event (sc-31232) · desktop, and 320 px</h3>
          <BoardPages pages={ENQUIRY_EVENT_PAGES} />
          <h3>The assistant drafts the event (sc-31233) · desktop, and 320 px</h3>
          <BoardPages pages={ASSIST_PAGES} />
          <h3>Erased after 12 months, and Delete enquiry (sc-31235) · desktop, and 320 px</h3>
          <BoardPages pages={ERASE_PAGES} />
        </DemoPage>

        <DemoPage id="29" title="29 · Today · where signing in lands">
          <h3>Today in B Confetti · desktop</h3>
          <ul className="demo-home-rows">
            {TODAY_MOMENTS.map((moment) => (
              <Row key={moment.key} to={`today?moment=${moment.key}`} name={moment.name} />
            ))}
          </ul>
          <h3>Events in A · Summary first · desktop</h3>
          <BoardPages pages={EVENTS_PAGES} />
          <h3>All dates in A, loading and failed (sc-98187) · desktop and 320 px</h3>
          <BoardPages pages={ALL_DATES_PAGES} />
          <h3>An event in a phone browser hands over to the app · 390 and 320 px</h3>
          <BoardPages pages={HANDOFF_PAGES} />
          <h3>Today, Events and Calendar fit a phone’s window (sc-57468) · 390 and 320 px</h3>
          <BoardPages pages={PHONE_FIT_PAGES} />
          <h3>Today fits a narrow desk window (sc-57575) · 641 to 1439 px</h3>
          <BoardPages pages={DESK_FIT_PAGES} />
          <h3>The organisation switcher in B · Places · desktop</h3>
          <BoardPages pages={SWITCHER_PAGES} />
          <h3>The Calendar in B · A · Weeks as lanes · desktop</h3>
          <BoardPages pages={CALENDAR_PAGES} />
          <h3>Create an organisation in B · A short walk · desktop</h3>
          <BoardPages pages={CREATE_PAGES} />
          <h3>Founding accepts Soirely’s Terms · sc-150522 · desktop and 320 px</h3>
          <BoardPages pages={TERMS_AT_FOUNDING_PAGES} />
          <h3>
            A press that did not accept the Terms founds nothing, and asks again · sc-158263 ·
            desktop and 320 px
          </h3>
          <BoardPages pages={TERMS_REFUSED_PAGES} />
          <h3>Guest’s page in A · The cover card · phone, tablet and desk</h3>
          <BoardPages pages={GUEST_PAGES} />
          <h3>The kitchen step on the guest’s page · sc-3778 · phone, tablet and desk</h3>
          <BoardPages pages={GUEST_KITCHEN_PAGES} />
          <h3>The host’s arrival note on the guest’s page · sc-24385 · phone, tablet and desk</h3>
          <BoardPages pages={GUEST_NOTE_PAGES} />
          <h3>
            The event’s first and last day, on the guest’s page · sc-219529 · 320, phone, tablet
            portrait, tablet landscape and desk
          </h3>
          <BoardPages pages={GUEST_DATES_PAGES} />
          <h3>A change’s note in the guest’s Messages · sc-4330 · phone, tablet and desk</h3>
          <BoardPages pages={GUEST_CHANGE_PAGES} />
          <h3>
            New dates: can the guest still come, on the guest’s page · sc-219127 · 320, phone,
            tablet and desk
          </h3>
          <BoardPages pages={GUEST_DATES_ASK_PAGES} />
          <h3>Who’s coming with you, on the guest’s page · sc-3779 · phone, tablet and desk</h3>
          <BoardPages pages={GUEST_PARTY_PAGES} />
          <h3>
            A household answers together, on the guest’s page · sc-5223 · phone, tablet and desk
          </h3>
          <BoardPages pages={GUEST_HOUSEHOLD_PAGES} />
          <h3>
            An answer link from the invitation, on the guest’s page · sc-1291 · phone, tablet and
            desk
          </h3>
          <BoardPages pages={GUEST_LINK_PAGES} />
          <h3>
            Not sure yet, when to ask again, on the guest’s page · sc-1363 · phone, tablet and desk
          </h3>
          <BoardPages pages={GUEST_ASK_PAGES} />
          <h3>The guest’s page on the event’s day · sc-24381 · phone, tablet and desk</h3>
          <BoardPages pages={GUEST_DAY_PAGES} />
          <h3>
            Names and details over any cover, on the guest’s page · sc-203779 · 320, phone, tablet
            portrait, tablet landscape and desk
          </h3>
          <BoardPages pages={GUEST_COVER_PAGES} />
          <h3>
            Your table on the guest’s page (sc-4022) · phone, tablet portrait, tablet landscape and
            desk
          </h3>
          <BoardPages pages={GUEST_TABLE_PAGES} />
          <h3>
            Keep the check-in code in Apple or Google Wallet (sc-9956) · phone, tablet portrait,
            tablet landscape and desk
          </h3>
          <BoardPages pages={WALLET_PAGES} />
          <h3>
            The hosts’ own invitation card, opened whole from the guest’s page · sc-203585 · phone,
            tablet and desk
          </h3>
          <BoardPages pages={GUEST_CARD_PAGES} />
          <h3>A guest’s link in a chat: its card (sc-89272) · WhatsApp at a phone’s width</h3>
          <BoardPages pages={LINK_CARD_PAGES} />
        </DemoPage>

        <DemoPage id="30" title="30 · Guests · the planner’s side">
          <h3>Guests in A · Summary first · desktop</h3>
          <BoardPages pages={GUESTS_PAGES} />
          <h3>Mark many as invited, from the selection bar · sc-46880 · desktop</h3>
          <BoardPages pages={MARK_PAGES} />
          <h3>
            Select many guests, Add to group and Remove from the list · sc-3776 · desktop and 320
          </h3>
          <BoardPages pages={MANY_PAGES} />
          <h3>
            The list reads the plan: Table, Unseated, Seat and Assign table · sc-4025 · desktop and
            320
          </h3>
          <BoardPages pages={GUEST_SEATING_PAGES} />
          <h3>Final numbers due and the kitchen’s copies, in Guests A · desktop</h3>
          <BoardPages pages={KITCHEN_PAGES} />
          <h3>Changes since the kitchen’s last copy, in Guests A · desktop</h3>
          <BoardPages pages={CHANGES_PAGES} />
          <h3>
            The sheet’s own states, in Guests A · sc-3911 and sc-34244 · desktop, and a web window
            down to 320 px
          </h3>
          <BoardPages pages={SHEET_A_PAGES} />
          <h3>
            Import guests from a spreadsheet or a pasted list: File, Columns, Fix rows, Create ·
            sc-3781, sc-171854 · desktop, and a web window down to 320 px
          </h3>
          <BoardPages pages={IMPORT_PAGES} />
        </DemoPage>

        <DemoPage id="32" title="32 · Menu">
          <h3>
            Courses in order, and the dishes on each · sc-3902 · desktop, and a web window down to
            320 px (tweaks: &amp;format=fr or pt for the allergen names, &amp;budget=no)
          </h3>
          <BoardPages pages={COURSES_PAGES} />
          <h3>
            Costs, the whole menu priced in one sitting · sc-164045 · desktop, and a web window down
            to 320 px
          </h3>
          <BoardPages pages={MENU_COSTS_PAGES} />
          <h3>
            See picks, Choose for them and Choose who gets it · sc-3909 · desktop, and a web window
            down to 320 px
          </h3>
          <BoardPages pages={PICKS_PAGES} />
          <h3>The guest’s questions inside a dish · sc-3904 · phone, tablet and desk</h3>
          <BoardPages pages={MEAL_PAGES} />
          <h3>
            A meal for each person coming · sc-3907 · phone, tablet and desk, from 320 px (tweak:
            &amp;preview=1 for Preview as guest)
          </h3>
          <BoardPages pages={PARTY_PAGES} />
          <h3>How a course is served, and a dish’s parts · sc-34230 · desktop</h3>
          <BoardPages pages={MENU_PAGES} />
        </DemoPage>
        <DemoPage id="32-library" title="32 · Menu · the Menu library">
          <h3>The organisation’s dishes and what each contains · sc-3901 · desktop</h3>
          <BoardPages pages={LIBRARY_PAGES} />
        </DemoPage>
        <DemoPage id="32-sheet" title="32 · Menu · the kitchen sheet">
          <h3>
            Allergies first, then what to cook · sc-3911 · desktop, a web window down to 320 px, and
            printed on A4 and Letter (entry: Kitchen sheet on the Menu with its picks)
          </h3>
          <BoardPages pages={SHEET_PAGES} />
        </DemoPage>
        <DemoPage id="32-kitchen" title="32 · Menu · the kitchen sheet by station">
          <h3>
            Each course’s items under the station that serves them · sc-34244 · desktop, a web
            window down to 320 px, and printed on A4 and Letter
          </h3>
          <BoardPages pages={STATION_PAGES} />
        </DemoPage>

        <DemoPage id="33" title="33 · Run of show">
          <h3>Building the schedule, a table per place (sc-3893) · desktop and 40rem</h3>
          <BoardPages pages={SCHEDULE_PAGES} />
          <h3>
            Start from an earlier schedule, with how long each part really ran (sc-206154) ·
            desktop, and 320 px in English and French
          </h3>
          <BoardPages pages={START_PAGES} />
          <h3>The run view: expected times, how far behind, fixed times (sc-1404) · desktop</h3>
          <BoardPages pages={RUN_PAGES} />
          <h3>The night: Done, Skip and Start now, even with no signal (sc-3895) · desktop</h3>
          <BoardPages pages={NIGHT_PAGES} />
          <h3>
            Offline, another area keeps the event and the night its count (sc-65646) · desktop
          </h3>
          <BoardPages pages={NIGHT_KEPT_PAGES} />
          <h3>The day on the guest’s page (sc-3899) · phone, tablet and desk</h3>
          <BoardPages pages={GUEST_PROGRAMME_PAGES} />
          <h3>A screen in the room: what is on and what is coming (sc-3897) · 16:9 and 4:3</h3>
          <BoardPages pages={SCREEN_PAGES} />
          <h3>
            The person on the microphone sees only their own cues, with the screen kept on (sc-3896)
            · phone first, tablet and desk
          </h3>
          <BoardPages pages={CUE_PAGES} />
          <h3>
            Everyone working the event sees the whole running order at one link (sc-212706) · phone
            first, tablet and desk
          </h3>
          <BoardPages pages={CREW_PAGES} />
          <h3>
            The person speaking gets a text when they’re nearly on (sc-14611) · phone first, tablet
            and desk
          </h3>
          <BoardPages pages={TEXT_ME_PAGES} />
        </DemoPage>

        <DemoPage id="34" title="34 · Staffing">
          <h3>The roster: who works the event, without making them members (sc-3906) · desktop</h3>
          <BoardPages pages={ROSTER_PAGES} />
          <h3>Paste a list: the crew’s message onto the roster in one go (sc-209812) · desktop</h3>
          <BoardPages pages={ROSTER_PASTE_PAGES} />
          <h3>
            The briefing: house rules and everyone’s shift, sent with one tap (sc-3917) · desktop
            and narrow web
          </h3>
          <BoardPages pages={BRIEFING_PAGES} />
          <h3>
            A person on the staff is told when their shift changes, and reminded the day before
            (sc-4333) · desktop
          </h3>
          <BoardPages pages={NOTICE_PAGES} />
          <h3>Jobs and shifts, and where it’s short-handed (sc-3908) · desktop</h3>
          <BoardPages pages={JOBS_PAGES} />
          <h3>
            Stations and leads, what each station serves, the walking order (sc-3910) · desktop
          </h3>
          <BoardPages pages={STATIONS_PAGES} />
          <h3>Hours worked: actual times, the two marks and Correct times (sc-234) · desktop</h3>
          <BoardPages pages={HOURS_PAGES} />
          <h3>
            The Staff tabs keep their words whole, wrapping to another row (sc-99786) · desktop
          </h3>
          <BoardPages pages={STAFF_TAB_PAGES} />
          <h3>The clock card on a person’s own shift, in a browser (sc-234) · phone</h3>
          <BoardPages pages={SHIFT_CLOCK_PAGES} />
          <h3>
            A staff member’s whole night on one page (sc-3915) · 390 first, two columns from 800
          </h3>
          <BoardPages pages={MY_NIGHT_PAGES} />
          <h3>
            Can’t make it, from the person’s own staff link, and the organiser told (sc-112434) ·
            390 first, one column wider
          </h3>
          <BoardPages pages={CANT_PAGES} />
        </DemoPage>

        <DemoPage id="35" title="35 · Service · the pass">
          <h3>The pass’s print controls, in page 35’s language · desktop, Printing in version B</h3>
          <BoardPages pages={PASS_PAGES} />
          <h3>Service · the section’s queue (sc-36033) · desktop</h3>
          <BoardPages pages={QUEUE_PAGES} />
          <h3>Service · Team, the floor lead moves someone (sc-36034) · desktop</h3>
          <BoardPages pages={TEAM_PAGES} />
          <h3>Service · How it’s going (sc-34107) · desktop</h3>
          <BoardPages pages={HOW_ITS_GOING_PAGES} />
          <h3>Service · the Show switch in a narrow desk window (sc-159873) · desktop</h3>
          <BoardPages pages={SHOW_PAGES} />
          <h3>Service · the breadcrumb in a narrow desk window (sc-219607) · desktop</h3>
          <BoardPages pages={SERVICE_CRUMB_PAGES} />
          <h3>Service · the whole room as a plan or a list (sc-4026) · desktop</h3>
          <BoardPages pages={ROOM_PAGES} />
          <h3>Service · starting service and firing each course (sc-4009) · desktop</h3>
          <BoardPages pages={FIRE_PAGES} />
          <h3>How service went, read from Overview once service has ended (sc-4029) · desktop</h3>
          <BoardPages pages={HSW_PAGES} />
          <h3>Floor in a phone browser, Send back open (sc-216357) · phone</h3>
          <BoardPages pages={FLOOR_SEND_BACK_PAGES} />
        </DemoPage>

        <DemoPage id="81" title="81 · Budget and costs">
          <h3>Vendors in A · Summary first · Settings › Vendors · desktop</h3>
          <BoardPages pages={VENDORS_PAGES} />
        </DemoPage>

        <DemoPage id="81-quotes" title="81 · Budget and costs · quotes and what is due">
          <h3>Quotes in A · Summary first · desktop</h3>
          <BoardPages pages={QUOTES_PAGES} />
        </DemoPage>

        <DemoPage id="81-budget" title="81 · Budget and costs · Budget in A · Summary first">
          <h3>The Budget page, the ceiling, payments and margin · desktop</h3>
          <BoardPages pages={BUDGET_PAGES} />
          <h3>Payments on a vendor’s page, the reminder setting and the shapes · desktop</h3>
          <BoardPages pages={PAYMENTS_PAGES} />
          <h3>Who is paying · desktop</h3>
          <BoardPages pages={PAYERS_PAGES} />
          <h3>Against plan · desktop and A4</h3>
          <BoardPages pages={PLAN_PAGES} />
          <h3>What it costs, on the event’s Reports (sc-106) · desktop</h3>
          <BoardPages pages={COSTS_PAGES} />
          <h3>Long amounts on Budget’s cards (sc-215667) · desktop, reflowed to 320 px</h3>
          <BoardPages pages={LONG_PAGES} />
          <BoardPages pages={TABLE_PAGES} />
          <h3>Templates and calibration · desktop</h3>
          <BoardPages pages={TEMPLATES_PAGES} />
          <BoardPages pages={TEMPLATE_LIST_PAGES} />
          <h3>Staff rates · desktop</h3>
          <BoardPages pages={STAFF_RATES_PAGES} />
          <h3>What a decision costs, in Add guest · desktop</h3>
          <BoardPages pages={DECIDE_PAGES} />
          <h3>Share links, and the signed-out share · desktop, phone and tablet</h3>
          <BoardPages pages={SHARE_PAGES} />
        </DemoPage>

        <DemoPage id="36" title="36 · Messaging · Messages on an event">
          <h3>Messaging in B · Conversations · desktop</h3>
          <BoardPages pages={MESSAGES_PAGES} />
          <h3>Messages while the event itself loads · desktop (sc-130910)</h3>
          <BoardPages pages={[EVENT_LOAD_PAGE]} />
          <h3>
            Automatic messages: Reminders to answer and Before you come, opened from the Messages
            list (sc-3974) · desktop
          </h3>
          <BoardPages pages={AUTO_PAGES} />
          <h3>The unsubscribe page, signed out · phone, tablet and desk</h3>
          <BoardPages pages={UNSUBSCRIBE_PAGES} />
        </DemoPage>

        <DemoPage id="31" title="31 · Venue and seating · Seating on an event">
          <h3>Seating in A · The room · desktop</h3>
          <BoardPages pages={SEATING_PAGES} />
          <h3>Seat from a list (sc-214481) · desktop, reflowed at 320 px</h3>
          <BoardPages pages={LIST_PAGES} />
        </DemoPage>

        <DemoPage id="28" title="28 · Organisations and access · Settings at a desk">
          <h3>Settings in B · Summary first · desktop</h3>
          <BoardPages pages={SETTINGS_PAGES} />
          <h3>Your account in B · Summary first · desktop</h3>
          <BoardPages pages={ACCOUNT_PAGES} />
          <h3>Delete your account (sc-206806) · Your account, My night and signed out</h3>
          <BoardPages pages={DELETE_PAGES} />
          <h3>Security in B · Summary first · desktop</h3>
          <BoardPages pages={SECURITY_PAGES} />
          <h3>Notification settings in B · Summary first · desktop</h3>
          <BoardPages pages={NOTIFICATIONS_PAGES} />
          <h3>Personalisation in A · Swatches · desktop</h3>
          <BoardPages pages={PERSONALISATION_PAGES} />
          <h3>General in B · Summary first · desktop</h3>
          <BoardPages pages={GENERAL_PAGES} />
          <h3>Sign-in rules in B · Where you stand · desktop</h3>
          <BoardPages pages={SIGN_IN_RULES_PAGES} />
          <h3>Single sign-on in B · Where you stand · desktop (sc-610)</h3>
          <BoardPages pages={SSO_PAGES} />
          <h3>Data and control in B · One place · desktop</h3>
          <BoardPages pages={DATA_CONTROL_PAGES} />
          <h3>People on an event · desktop</h3>
          <BoardPages pages={PEOPLE_PAGES} />
          <h3>An event’s link from another organisation · desktop (sc-80863)</h3>
          <BoardPages pages={[LINK_PAGE, AREA_LINK_PAGE]} />
          <h3>Working an event without joining in A · The door code · desktop</h3>
          <BoardPages
            pages={[
              ...DOOR_PAGES,
              NO_ORG_PAGE,
              OUTSIDE_PAGE,
              OUTSIDE_MEMBER_PAGE,
              OUTSIDE_SERVICE_PAGE,
            ]}
          />
          <h3>The door code’s redeem pages, signed out · phone, tablet and desk</h3>
          <BoardPages pages={REDEEM_PAGES} />
          <h3>
            Check-in in the browser, from a staff link or a door code (sc-28230) · 390, 320 and desk
          </h3>
          <BoardPages pages={CHECK_IN_PAGES} />
          <h3>A staff link in the browser, signed out (sc-4235) · 390 first, one column wider</h3>
          <BoardPages pages={STAFF_SIGN_IN_PAGES} />
          <h3>
            Privacy on the staff link, the door code and Your cues, signed out (sc-206779) · phone
            and desk
          </h3>
          <BoardPages pages={PRIVACY_LINK_PAGES} />
        </DemoPage>

        <DemoPage id="38" title="38 · AI assistance">
          <h3>The assistant beside any event area (sc-3982) · desktop, 1280 × 800</h3>
          <BoardPages pages={ASSISTANT_PAGES} />
          <h3>The assistant drafts a budget and costs a question (sc-108) · desktop, 1280 × 800</h3>
          <BoardPages pages={BUDGET_ASSIST_PAGES} />
          <h3>
            An organiser asks where their event stands, beside Overview, each line linked to its
            area (sc-3992) · desktop, 1280 × 800
          </h3>
          <BoardPages pages={OVERVIEW_PAGES} />
          <h3>
            The assistant proposes seats beside Seating, accepted a table at a time (sc-3993) ·
            desktop, 1280 × 800
          </h3>
          <BoardPages pages={SEAT_PAGES} />
          <BoardPages pages={FLOOR_PAGES} />
          <h3>
            The assistant drafts a running order beside Schedule, accepted line by line (sc-3995) ·
            desktop, 1280 × 800
          </h3>
          <BoardPages pages={RUNNING_ORDER_PAGES} />
        </DemoPage>

        <DemoPage id="37" title="37 · Billing">
          <h3>
            Plan and billing in A · Summary first: Your plan, Usage this period, Credits, Payment
            method and the page’s states (sc-3934) · desktop, and 320 px in English and French
          </h3>
          <BoardPages pages={A_PAGES} />
          <h3>
            Message rates: what a message to each country costs, and a provider’s rate change before
            it applies, from the Credits card and the packs’ note (sc-149077) · desktop, and 320 px
            in English and French
          </h3>
          <BoardPages pages={RATES_PAGES} />
          <h3>
            Tax and invoices in A: the tax ID, Invoices and payments and the card’s states (sc-3940)
            · desktop, and 320 px in English and French
          </h3>
          <BoardPages pages={TI_PAGES} />
          <h3>
            On this account in A: one billing account paying for several organisations, Add an
            organisation, Pay separately and Keep it on this account (sc-3944) · desktop, and 320 px
            in English and French
          </h3>
          <BoardPages pages={BA_PAGES} />
          <h3>Plan and billing: the hosted checkout and Update (sc-3933) · desktop</h3>
          <BoardPages pages={BILLING_PAGES} />
          <h3>Compare plans: change plan after seeing what changes (sc-3935) · desktop</h3>
          <BoardPages pages={COMPARE_PAGES} />
          <h3>
            An outstanding Solo or Agency purchase, before and after the Enterprise invoice is paid
            (sc-223490) · desktop, and 320 px in the four languages
          </h3>
          <BoardPages pages={PURCHASE_PAGES} />
          <h3>
            Enterprise on a contract, paid by Paddle’s invoice: the overdue banner, the staff form
            and the emails (sc-613) · desktop, the emails at 600 px
          </h3>
          <BoardPages pages={CONTRACT_PAGES} />
          <h3>
            Billing in the support console: every section, empty, one failed to load, and
            Organisation not found (sc-3952) · desktop, and the desk reflowed at 320
          </h3>
          <BoardPages pages={SUPPORT_BILLING_PAGES} />
          <h3>
            Switching organisation on Billing in the support console: loading, one card still
            loading, and the page not loaded with Try again (sc-207960) · desktop, and the desk
            reflowed at 320
          </h3>
          <BoardPages pages={SUPPORT_SWITCH_PAGES} />
          <h3>
            Credits on Billing in the support console: Grant credits, Credit back, their refusals,
            and Awaiting approval above 10,000 (sc-147455) · desktop, and the desk reflowed at 320
          </h3>
          <BoardPages pages={SUPPORT_CREDITS_PAGES} />
          <h3>
            Change plans version, one organisation’s subscription moved by staff with a reason, on
            Billing in the support console (sc-147458) · desktop, and the desk reflowed at 320
          </h3>
          <BoardPages pages={SUPPORT_VERSION_PAGES} />
          <h3>
            Refunds on Billing in the support console: Refund, Full or Part, through Paddle, each
            refund’s status, and Awaiting approval above USD 100 (sc-147456) · desktop, and the desk
            reflowed at 320
          </h3>
          <BoardPages pages={SUPPORT_REFUND_PAGES} />
          <h3>
            Immediate cancellations on Billing in the support console: one case for each, sent to
            Soirely or to Paddle, open until it is acknowledged, ended and refunded, or closed
            without a refund (sc-202823) · desktop, and the desk reflowed at 320
          </h3>
          <BoardPages pages={SUPPORT_CANCELLATION_PAGES} />
          <h3>
            Overrides on Billing in the support console: Add override, its refusals, the list and
            End now (sc-147454) · desktop, and the desk reflowed at 320
          </h3>
          <BoardPages pages={SUPPORT_OVERRIDE_PAGES} />
          <h3>
            One 30-day Enterprise trial, given by staff and extended once, on Billing in the support
            console, and the trial on Plan and billing (sc-147457) · desktop, and the desk reflowed
            at 320
          </h3>
          <BoardPages pages={SUPPORT_TRIAL_PAGES} />
          <h3>
            The Credits card’s ledger and All credit entries (sc-99054) · desktop, and 320 px in
            English and French
          </h3>
          <BoardPages pages={CREDITS_PAGES} />
          <h3>The 80% and 100% usage warning: the bell item and its email (sc-3931) · desktop</h3>
          <BoardPages pages={USAGE_WARNING_PAGES} />
          <h3>
            A plan’s hard limit, or the ceiling, refused (sc-3930) · desktop, and the desk reflowed
            at 320
          </h3>
          <BoardPages pages={LIMIT_PAGES} />
          <h3>A locked feature names the lowest plan that has it (sc-181860) · desktop</h3>
          <BoardPages pages={PLAN_LOCK_PAGES} />
          <h3>
            A failed payment makes new work wait, never a live event (sc-3937) · desktop, and the
            desk reflowed at 320
          </h3>
          <BoardPages pages={READ_ONLY_PAGES} />
        </DemoPage>

        <DemoPage id="27" title="27 · Sign in · desktop polish">
          <h3>Sign in · desktop · second pass</h3>
          <ul className="demo-home-rows">
            {SIGN_IN_STATES.map((state) => (
              <Row key={state.key} to={`sign-in?state=${state.key}`} name={state.name} />
            ))}
          </ul>

          <h3>Single sign-on at sign-in, and its email · desktop (sc-610)</h3>
          <BoardPages pages={SIGN_IN_SSO_PAGES} />

          <h3>Create an account · desktop</h3>
          <BoardPages pages={NEW_ACCOUNT_PAGES} />

          <h3>Getting back in · desktop</h3>
          <BoardPages pages={GET_BACK_IN_PAGES} />

          <h3>Two-factor · desktop</h3>
          <BoardPages pages={TWO_FACTOR_PAGES} />

          <h3>Terms and Privacy · desktop and a phone’s width · sample text</h3>
          <BoardPages pages={LEGAL_PAGES} />

          <h3>Other ways in · desktop</h3>
          <p className="demo-home-line">
            The organisation is <strong>{SAMPLE.organisation}</strong>, and the invitation is from{' '}
            <strong>
              {SAMPLE.inviter}, {SAMPLE.role}
            </strong>
            .
          </p>
          <BoardPages pages={WAYS_IN_PAGES} />
        </DemoPage>

        <DemoPage id="190493" title="190493 · App presentation uplift">
          <h3>A colour as the event’s cover (sc-190511)</h3>
          <BoardPages
            pages={[
              {
                name: 'Cover · Default, Photo or Colour',
                states: COVER_STATES.map((one) => ({ to: coverHref(one.key), name: one.title })),
              },
            ]}
          />
        </DemoPage>

        <DemoPage id="41" title="41 · Marketing site">
          <h3>Pricing · desktop and a phone’s width (sc-131639)</h3>
          <BoardPages pages={PRICING_PAGES} />
          <h3>The front page · desktop and a phone’s width (sc-166422)</h3>
          <BoardPages pages={FRONT_PAGES} />
          <h3>
            The Refund policy and its links · desktop and a phone’s width · sample text (sc-201508)
          </h3>
          <BoardPages pages={REFUND_PAGES} />
          <h3>
            Sign-up closed while the site is in preview · desktop and a phone’s width (sc-202137)
          </h3>
          <BoardPages pages={CLOSED_PAGES} />
          <h3>
            Sign in and Reset your password in the same preview · desktop and a phone’s width
            (sc-202137)
          </h3>
          <BoardPages pages={PREVIEW_SIGN_IN_PAGES} />
        </DemoPage>
      </HomeContext>
    </main>
  );
}

/** An old address keeps working, its query and all: Data is Data and control's page now (sc-560). */
function KeepQuery({ to }: { to: string }) {
  const { search } = useLocation();

  return <Navigate to={`/demo/${to}${search}`} replace />;
}

const QUEUE_WHAT: Record<QueueStateName, string> = {
  populated: 'Section A: Table 10’s owed plate first, Table 5 up next',
  beforeStart: 'Before Start service: tables and people by name alone; walk on to a later course',
  beforeNobody: 'Before Start service, nobody on Section C',
  beforeBuild: 'Before Start service, building: Start service elsewhere keeps the placed table',
  justStarted: 'Just after Start service, no orders yet: Kunle’s name alone',
  orderElsewhere: 'Section B has its first order, Section A none: Kunle’s name alone',
  firstOrder: 'Section A’s first order: Kunle’s line starts',
  allServed: 'Section A all served: Nobody left to serve',
  laterCourse:
    'A later course with no orders in Section A: Served stays, no counts, still Nobody left to serve',
  nobodyDue: 'Nobody due at Table 2, no line; Table 10 reads 1 owed',
  moved: 'After Bring forward on Table 4',
  oneTable: 'Section C has one table: no controls, no Build the queue',
  noTables: 'Section E has no tables',
  buildEmpty: 'Building Section D’s queue, nothing placed',
  buildPartial: 'Building Section D’s queue, four of five placed',
  buildAll: 'Building Section D’s queue, all five placed',
  offline: 'Offline, after a press',
  conflict: 'Saved after Tobi Adeyemi changed Section D: refused with 412',
  rivalMove: 'Another lead changes the queue before the next press',
  waiterNotice: 'Table 5 brought forward: Kunle’s next table changed',
  waiterSame: 'Row C moved up: Kunle’s next table is still Table 5',
  asWell: 'Kunle is on Section B as well, Table 6 owed since 20:28',
  asWellTie: 'Kunle is on Section B as well, a tie for first',
  choice: 'Run out holds guests for a choice: Table 5, Table 4’s started tray, two seats',
  choiceOwed: 'Table 10’s only owed plate waits for a choice: no tag; Row C keeps its tag',
  choiceMade: 'After the choices: Table 5 to serve, the seats waiting on the kitchen',
  choiceOwedMade: 'Table 10’s replacement chosen: owed since 20:31, it goes before Row C',
};

const QUEUE_PAGES = [
  {
    name: 'The floor lead’s section queue, beside the sections',
    states: QUEUE_STATES.map((state) => ({
      to: `/demo/queue?state=${state}`,
      name: QUEUE_WHAT[state],
    })),
  },
];

const TEAM_WHAT: Record<TeamStateName, string> = {
  populated: 'Every section, the Pass and each kitchen station, with who is on it',
  sheetSection: 'Move someone to Section C: only people in Here who can work the floor',
  sheetChosen: 'Kunle chosen: As well, until the lead picks Instead',
  sheetInstead: 'Kunle chosen, Instead: leaves Section A with nobody',
  sheetKitchen: 'Move someone to the Fryer: only people who can work the pass',
  sheetTwo: 'Bisi is on two stations: Instead only',
  sheetBlank: 'Put pressed with nobody chosen',
  movedAsWell: 'Kunle put on Section C as well',
  movedInstead: 'Kunle put on Section C instead: nobody on Section A',
  movedKitchen: 'Tayo put on the Fryer as well as the Grill',
  offline: 'No connection: every Move dashed',
  offlineTried: 'No connection, a Move pressed: it says why',
  conflict: 'Tobi Adeyemi moved Grace Udo first: refused with 409',
  fromAlert: 'Opened from the alert for Section A, left with nobody',
  noManage: 'Viewed without service.manage: no Team view',
};

const TEAM_PAGES = [
  {
    name: 'The floor lead’s Team, with the Move panel docked',
    states: TEAM_STATES.map((state) => ({
      to: `/demo/team?state=${state}`,
      name: TEAM_WHAT[state],
    })),
  },
];

const ROOM_PAGES = [
  {
    name: 'The floor lead sees the whole room',
    states: ROOM_STATES.map((state) => ({
      to: `/demo/service-room?state=${state}`,
      name: ROOM_STATE_WHAT[state],
    })),
  },
];

const HOW_ITS_GOING_PAGES = [
  {
    name: 'The floor lead’s view of how service is going',
    states: SERVICE_STATES.map((state) => ({
      to: `/demo/how-its-going?state=${state}`,
      name: SERVICE_STATE_WHAT[state],
    })),
  },
];

const SHOW_PAGES = [
  {
    name: 'The Show switch in a narrow desk window: widen from 641 px, words whole',
    states: [
      {
        to: '/demo/how-its-going?state=populated',
        name: 'After Start service: the four, in English',
      },
      { to: '/demo/how-its-going?state=notStarted', name: 'Before Start service: the same four' },
      { to: '/demo/how-its-going?state=populated&lang=fr', name: 'In French, the longest row' },
      { to: '/demo/how-its-going?state=populated&lang=pt', name: 'In Portuguese' },
      { to: '/demo/how-its-going?state=populated&lang=es', name: 'In Spanish' },
      { to: '/demo/how-its-going?state=noManage', name: 'Without service.manage: Plan and List' },
    ],
  },
];

const AUTO_PAGES = [
  {
    name: 'The host switches automatic messages on and off',
    states: AUTO_STATES.map((state) => ({
      to: `/demo/automatic-messages?state=${state}`,
      name: AUTO_STATE_WHAT[state],
    })),
  },
  {
    name: 'What the guest gets from Before you come (sc-4329)',
    states: BYC_PREVIEWS.map((state) => ({
      to: `${BYC_AT}?state=${state}`,
      name: BYC_PREVIEW_WHAT[state],
    })),
  },
  {
    name: 'The guest’s page on a computer, offering Soirely Guest (sc-221904)',
    states: GAW_STATES.map((state) => ({
      to: `${GAW_AT}?state=${state}`,
      name: GAW_STATE_WHAT[state],
    })),
  },
  {
    name: 'The email a guest gets after replying (sc-4328)',
    states: RR_STATES.map((state) => ({
      to: `${RR_AT}?state=${state}`,
      name: RR_STATE_WHAT[state],
    })),
  },
];

const FIRE_PAGES = [
  {
    name: 'The floor lead starts service and fires each course',
    states: FIRE_STATES.map((state) => ({
      to: `/demo/service-fire?state=${state}`,
      name: FIRE_STATE_WHAT[state],
    })),
  },
];

const HSW_PAGES = [
  {
    name: 'How service went: each course’s waits, what ran out, and what guests asked for',
    states: [
      ...HSW_STATES.map((state) => ({
        to: `/demo/how-service-went?state=${state}`,
        name: HSW_STATE_WHAT[state],
      })),
      {
        to: '/demo/events/evt-wed-4?state=serviceEnded',
        name: 'The How service went row on the event’s Overview, once service has ended',
      },
    ],
  },
];

function BoardPages({
  pages,
}: {
  pages: readonly { name: string; states: readonly { to: string; name: string }[] }[];
}) {
  return pages.map((page) => (
    <div key={page.name} className="demo-home-group">
      <h4>{page.name}</h4>
      <ul className="demo-home-rows">
        {page.states.map((state) => (
          <Row key={`${state.to} ${state.name}`} to={state.to} name={state.name} />
        ))}
      </ul>
    </div>
  ));
}

/** A page of the demo home: its heading draws its boards, which are not rendered until then (sc-124967). */
function DemoPage({ id, title, children }: { id: PageId; title: string; children: ReactNode }) {
  const home = useContext(HomeContext);
  const button = useRef<HTMLButtonElement>(null);
  const drawn = home?.drawn.has(id) ?? false;
  const boards = `demo-page-${id}-boards`;
  // `left` is never cleared: only a way back mounts the home again, so it is read once per return.
  const back = home?.left === id;

  useEffect(() => {
    if (!back) return;
    button.current?.focus({ preventScroll: true });
    button.current?.closest('section')?.scrollIntoView?.({ block: 'start' });
  }, [back]);

  function toggle(): void {
    if (!home) return;
    const next = new Set(home.drawn);
    if (drawn) next.delete(id);
    else next.add(id);
    home.draw(next);
  }

  return (
    <section
      className={drawn ? 'demo-home-page demo-home-page-drawn' : 'demo-home-page'}
      aria-labelledby={`demo-page-${id}`}
    >
      <h2 id={`demo-page-${id}`}>
        <button
          ref={button}
          className="demo-home-toggle"
          type="button"
          aria-expanded={drawn}
          aria-controls={drawn ? boards : undefined}
          onClick={toggle}
        >
          <span>{title}</span>
          <span aria-hidden="true">›</span>
        </button>
      </h2>
      {drawn && (
        <div id={boards}>
          <LeaveContext value={() => home?.leave(id)}>{children}</LeaveContext>
        </div>
      )}
    </section>
  );
}

function Row({ to, name }: { to: string; name: string }) {
  const leave = useContext(LeaveContext);

  return (
    <li>
      <Link className="demo-home-row" to={to} onClick={leave}>
        {name}
      </Link>
    </li>
  );
}

function SearchBoard() {
  const [params] = useSearchParams();
  const state = searchStateOf(params.get('state')) ?? 'idle';

  return <Today key={state} search={searchStart(state)} />;
}

function SignInBoard() {
  const [params] = useSearchParams();
  const key = params.get('state') ?? 'first-visit';

  return <SignInForm key={key} state={key} />;
}

/** Where a page sends sign-in from: the email to keep, and whether two-factor was just turned off. */
type Arrival = { email?: string; recovered?: boolean };

function SignInForm({ state }: { state: string }) {
  const navigate = useNavigate();
  const arrival = (useLocation().state as Arrival | null) ?? {};
  const [twoFactor, setTwoFactor] = useState(false);
  const drawn = SIGN_IN_STATES.find((each) => each.key === state);
  const [language, setLanguage] = useState<LegalLang>('en');
  const t = i18next.getFixedT(language);
  const [noticed, setNoticed] = useState(true);
  const [providerOnly, setProviderOnly] = useState(state === 'provider-only');
  const [liftsAt, setLiftsAt] = useState<number | null>(() =>
    state === 'locked' ? Date.now() + LOCK_MS : null,
  );
  const [refusals, setRefusals] = useState(0);
  const [refused, setRefused] = useState(false);
  const [lines, setLines] = useState<SignInProblems>({});
  const [busy, setBusy] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const email = useRef<HTMLInputElement>(null);
  const password = useRef<HTMLInputElement>(null);
  const pending = useRef<number | undefined>(undefined);
  const sso = ssoSignInOf(state);
  const knownEmail =
    sso != null ? SIGN_IN_SSO.sample : drawn?.fillsEmail ? SAMPLE.email : arrival.email;
  const locked = liftsAt != null;
  const [address, setAddress] = useState(knownEmail ?? '');
  const [another, setAnother] = useState(sso === 'required');
  const [gone, setGone] = useState(false);
  const [ssoRefused, setSsoRefused] = useState(sso === 'required');
  const handoff = sso != null && !another && ssoDomainOf(address);

  useEffect(() => () => window.clearTimeout(pending.current), []);

  useEffect(() => {
    if (liftsAt == null) return;

    const lift = window.setTimeout(
      () => {
        if (password.current != null) password.current.value = '';
        setNoticed(false);
        setLiftsAt(null);
      },
      Math.max(0, liftsAt - Date.now()),
    );

    return () => window.clearTimeout(lift);
  }, [liftsAt]);

  function after(then: () => void): void {
    setBusy(true);
    pending.current = window.setTimeout(() => {
      setBusy(false);
      then();
    }, BUSY_MS);
  }

  function submit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    if (busy || locked) return;
    if (handoff) {
      setGone(true);
      return;
    }

    const typed = { email: email.current?.value ?? '', password: password.current?.value ?? '' };
    const found = signInProblems(typed.email, typed.password);

    setLines(found);
    setRefused(false);
    if (found.email != null || found.password != null) {
      (found.email != null ? email : password).current?.focus();
      return;
    }

    setRevealed(false);
    after(() => {
      const outcome = passwordOutcome(sso === 'required', typed.email, typed.password);
      if (outcome === 'refused') {
        setSsoRefused(true);
        return;
      }
      if (outcome === 'signedIn') {
        if (arrival.recovered === true) void navigate(twoFactorAt('setup'));
        else void navigate(twoFactor ? twoFactorAt('code') : '/demo/today');
        return;
      }

      const next = refuse(refusals, Date.now());
      setRefusals(next.refusals);
      if (next.liftsAt != null) {
        setLiftsAt(next.liftsAt);
        return;
      }

      setRefused(true);
      password.current?.focus();
      password.current?.select();
    });
  }

  function edited(field: keyof SignInProblems): void {
    const typed = (field === 'email' ? email : password).current?.value ?? '';
    setLines((was) => ({ ...was, [field]: problemAfterTyping(field, was[field], typed) }));
  }

  function leftEmail(): void {
    setLines((was) => ({
      ...was,
      email: emailProblemOnLeave(was.email, email.current?.value ?? ''),
    }));
  }

  function provider(): void {
    if (busy) return;

    after(() => {
      if (sso === 'required' && refusedUnderRequired(address)) setSsoRefused(true);
      else void navigate('/demo/today');
    });
  }

  const until = liftsAt == null ? null : timeOfDay(liftsAt);
  const shown: SignInNotice | null =
    until != null
      ? { title: t('signIn.lockedTitle'), body: t('signIn.lockedBody', { time: until }) }
      : noticed
        ? (drawn?.notice?.(t, language) ?? null)
        : null;

  return (
    <BoardPage
      language={language}
      onLanguage={setLanguage}
      end={<NewHere language={language} />}
      controls={
        <>
          {sso === 'required' && <BreakGlassControl />}
          <label className="demo-switch">
            <input
              type="checkbox"
              role="switch"
              checked={twoFactor}
              onChange={(event) => setTwoFactor(event.target.checked)}
            />
            Demo: this account uses two-factor
          </label>
        </>
      }
    >
      <div className="demo-heading">
        <h1>{t('signIn.title')}</h1>
        {shown != null && (
          <Notice
            title={shown.title}
            body={shown.body}
            lang={shown.lang}
            alert={locked || state.endsWith('failed')}
          />
        )}
        {ssoRefused && <Notice title={t('signIn.ssoNotice', SIGN_IN_SSO.names)} alert />}
      </div>
      {ssoRefused && <SsoRefusedStep t={t} gone={gone} onGo={() => setGone(true)} />}

      {providerOnly ? (
        <>
          <div className="demo-field">
            <label htmlFor="email">{t('signIn.email')}</label>
            <input className="demo-input" id="email" type="email" value={SAMPLE.email} readOnly />
          </div>
          <Providers
            busy={busy}
            onChoose={provider}
            label={(name) => t('signIn.withGoogle', { provider: name })}
          />
          <p className="demo-muted">
            {t('signIn.providerOnlyFootnote', { organisation: SAMPLE.organisation })}
          </p>
          <button
            className="link-button demo-link"
            type="button"
            onClick={() => {
              setProviderOnly(false);
              setNoticed(false);
            }}
          >
            {t('signIn.anotherAccount')}
          </button>
        </>
      ) : (
        <>
          <form className="demo-form" noValidate onSubmit={submit}>
            <div className="demo-fields">
              <div className={lines.email == null ? 'demo-field' : 'demo-field demo-field-wrong'}>
                <label htmlFor="email">{t('signIn.email')}</label>
                <input
                  ref={email}
                  className="demo-input"
                  id="email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  autoCorrect="off"
                  spellCheck={false}
                  defaultValue={knownEmail}
                  {...offField(busy)}
                  aria-invalid={lines.email != null}
                  aria-describedby={lines.email == null ? undefined : 'email-line'}
                  onChange={(event) => {
                    edited('email');
                    setAddress(event.target.value);
                    setGone(false);
                  }}
                  onBlur={leftEmail}
                />
                {lines.email != null && (
                  <p className="demo-line demo-line-marked" id="email-line">
                    <Glyph name="warn" size={14} weight={2.2} />
                    <span>
                      {lines.email === 'blank' ? t('forms.emailBlank') : t('forms.emailShape')}
                    </span>
                  </p>
                )}
              </div>

              {!handoff && (
                <div
                  className={lines.password == null ? 'demo-field' : 'demo-field demo-field-wrong'}
                >
                  <div className="demo-label-row">
                    <label htmlFor="password">{t('signIn.password')}</label>
                    <Link
                      className="link-button demo-link"
                      to={backIn('reset')}
                      onClick={(event) => {
                        event.preventDefault();
                        void navigate(backIn('reset'), {
                          state: {
                            email: email.current?.value ?? '',
                            back: `/demo/sign-in?state=${state}`,
                          },
                        });
                      }}
                    >
                      {t('recovery.forgot')}
                    </Link>
                  </div>
                  <div className="demo-reveal">
                    <input
                      ref={password}
                      className="demo-input"
                      id="password"
                      name="password"
                      type={revealed ? 'text' : 'password'}
                      autoComplete="current-password"
                      {...offField(busy)}
                      aria-invalid={lines.password != null}
                      aria-describedby={
                        lines.password != null || refused ? 'password-line' : undefined
                      }
                      onChange={() => edited('password')}
                    />
                    <button
                      className="demo-reveal-button"
                      type="button"
                      aria-pressed={revealed}
                      onClick={() => setRevealed((was) => !was)}
                    >
                      {revealed ? t('signIn.conceal') : t('signIn.reveal')}
                    </button>
                  </div>
                  {(lines.password != null || refused) && (
                    <p
                      className="demo-line demo-line-marked"
                      id="password-line"
                      role={refused ? 'alert' : undefined}
                    >
                      <Glyph name="warn" size={14} weight={2.2} />
                      <span>
                        {lines.password != null ? t('signIn.passwordBlank') : t('signIn.noMatch')}
                      </span>
                    </p>
                  )}
                </div>
              )}
            </div>

            {handoff ? (
              <SsoHandoff t={t} busy={busy} gone={gone} onAnother={() => setAnother(true)} />
            ) : (
              <button
                className="button button-primary demo-wide"
                type="submit"
                aria-busy={busy}
                {...offButton(locked)}
              >
                {until != null
                  ? t('signIn.lockedUntil', { time: until })
                  : busy
                    ? t('signIn.submitting')
                    : t('signIn.submit')}
              </button>
            )}
          </form>

          {!handoff && (
            <>
              <OrLine words={t('signIn.or')} />
              <Providers
                busy={busy}
                onChoose={provider}
                label={(name) => t('signIn.withGoogle', { provider: name })}
              />
            </>
          )}
        </>
      )}
    </BoardPage>
  );
}

const LATER: Record<string, string> = {
  security: 'Your account › Security',
  calendar: 'Add to calendar',
  meals: 'Your meals · sc-3907',
};

/** The guest's page a stand-in goes back to: the meals to the kitchen step's refusal, the calendar to Coming. */
const GUEST_BACK: Record<string, string> = {
  calendar: '/demo/guest?state=coming',
  meals: '/demo/guest?state=meal_ruled_out',
};

function Later() {
  const [params] = useSearchParams();
  const asked = params.get('screen') ?? '';

  // The stand-ins' old addresses open the pages themselves (sc-28982).
  if (asked === 'terms' || asked === 'privacy') return <Navigate to={`/demo/${asked}`} replace />;

  const screen = LATER[asked] ?? 'Your account › Security';
  const guest = GUEST_BACK[asked];

  // Opened from any footer, signed in or not, so its header offers neither way (sc-29561).
  return (
    <BoardPage end={null}>
      <div className="demo-heading">
        <h1>{screen}</h1>
        <p className="demo-muted">A stand-in: this page comes to the demo at its own step.</p>
      </div>
      <Link className="button demo-wide" to={guest ?? '/demo/sign-in'}>
        {guest != null ? 'Back to the guest’s page' : 'Back to sign in'}
      </Link>
    </BoardPage>
  );
}

import { BRIEFING_BOARDS, BRIEFING_STOP_BOARDS } from '../../src/demo/briefing/briefingModel.ts';
import {
  END_OF_SHIFT_MESSAGE_BOARDS,
  SHIFT_MESSAGE_BOARDS,
} from '../../src/demo/shiftNotices/shiftMessagesModel.ts';
import { SHIFT_NOTICE_BOARDS } from '../../src/demo/shiftNotices/shiftNoticesModel.ts';
import { STAFF_TOP_BOARDS } from '../../src/demo/events/staffTop.ts';
import { EVERY_AREA_BOARDS } from '../../src/demo/events/everyAreaAssistant.ts';
import { DELETE_BOARDS } from '../../src/demo/deleteAccount/deleteAccountModel.ts';
import { type Href, router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { SearchField } from '../../src/components/EventsSearch.tsx';
import { putKeysAway } from '../../src/components/keyboardWatch.ts';
import { useReadOut } from '../../src/components/ReadOut.tsx';
import { Text } from '../../src/components/Text.tsx';
import { findDemos } from '../../src/demo/findDemo.ts';
import { DemoScreen, NavBar } from '../../src/demo/DemoScreen.tsx';
import { BELL_BOARDS } from '../../src/demo/bell/BellBoards.ts';
import { USAGE_WARNING_BOARDS } from '../../src/demo/usageWarning/UsageWarningBoards.ts';
import { LIMIT_BOARDS } from '../../src/demo/limitReached/LimitReachedBoards.ts';
import { READ_ONLY_BOARDS } from '../../src/demo/readOnly/ReadOnlyBoards.ts';
import { BOLD_TEXT_BOARDS } from '../../src/demo/boldText/BoldTextBoards.ts';
import { BUDGET_BOARDS } from '../../src/demo/budget/BudgetBoards.ts';
import { COSTS_BOARDS } from '../../src/demo/costs/CostsModel.ts';
import { PILL_FIT_BOARDS } from '../../src/demo/pillFit/PillFitBoards.ts';
import {
  FORM_ERRORS_BOARDS,
  REQUIRED_FIELDS_BOARDS,
} from '../../src/demo/requiredFields/RequiredFieldsBoards.ts';
import { TABLET_TABS_BOARDS } from '../../src/demo/tabletTabs/TabletTabsBoards.ts';
import { TEXT_SIZE_BOARDS } from '../../src/demo/textSize/TextSizeBoards.ts';
import { NARROW_BARS_BOARDS } from '../../src/demo/narrowBars/NarrowBarsBoards.ts';
import { NOTICE_BUTTON_SIZE_BOARDS } from '../../src/demo/noticeButtonSize/NoticeButtonSizeBoards.ts';
import { CHANGE_NOTE_MARKS_BOARDS } from '../../src/demo/changeNoteMarks/ChangeNoteMarksBoards.ts';
import { CONVERSATION_TEXT_SIZE_BOARDS } from '../../src/demo/conversationTextSize/ConversationTextSizeBoards.ts';
import {
  MESSAGES_BADGE_SIZE_BOARDS,
  MESSAGES_LAST_ROWS_BOARDS,
  MESSAGES_TEXT_SIZE_BOARDS,
} from '../../src/demo/messagesTextSize/MessagesTextSizeBoards.ts';
import { GROWING_FIELD_BOARDS } from '../../src/demo/growingField/GrowingFieldBoards.ts';
import { ORGANISATION_BAR_BOARDS } from '../../src/demo/organisationBar/OrganisationBarBoards.ts';
import { ADD_GUEST_BOARDS } from '../../src/demo/addGuest/AddGuestBoards.ts';
import { REPEATING_LIST_BOARDS } from '../../src/demo/repeatingList/RepeatingListBoards.ts';
import { BARS_AND_TABS_BOARDS } from '../../src/demo/barsAndTabs/BarsAndTabsBoards.ts';
import { SHARED_SHEET_BOARDS } from '../../src/demo/sharedSheet/SharedSheetBoards.ts';
import { DATA_BOARDS } from '../../src/demo/settings/DataBoards.ts';
import { PLAN_BOARDS } from '../../src/demo/settings/PlanModel.ts';
import { SSO_BOARDS } from '../../src/demo/settings/SingleSignOnBoards.ts';
import { CONSULTATION_BOARDS } from '../../src/demo/enquiries/ConsultationsModel.ts';
import {
  ENQUIRIES_BOARDS,
  ENQUIRY_PAGE_BOARDS,
  NEW_ENQUIRY_BOARDS,
  WAY_IN_BOARDS,
} from '../../src/demo/enquiries/EnquiriesBoards.ts';
import { TELL_BOARDS } from '../../src/demo/enquiries/TellClientModel.ts';
import { ENQUIRY_EVENT_BOARDS } from '../../src/demo/enquiries/EnquiryEventBoards.ts';
import {
  ASSIST_BOARDS,
  ASSIST_FORM,
  ASSIST_SOURCE,
} from '../../src/demo/enquiries/AssistantDraftModel.ts';
import { EVENT_ENQUIRIES, FORM_ENQUIRY } from '../../src/demo/enquiries/EnquiryToEventModel.ts';
import { ERASE_BOARDS } from '../../src/demo/enquiries/EraseModel.ts';
import {
  ASSISTANT_BOARDS,
  BUDGET_ASSISTANT_BOARDS,
  DRAFT_BOARDS,
  OVERVIEW_BOARDS,
} from '../../src/demo/assistant/AssistantBoards.ts';
import { RUN_STATE_NAMES, runHref, runStart } from '../../src/demo/assistant/runningOrder.ts';
import { SEAT_STATE_NAMES, seatHref, seatStart } from '../../src/demo/assistant/seatProposal.ts';
import { FOCUSED_HEADER_BOARDS } from '../../src/demo/focusedHeader/FocusedHeaderBoards.ts';
import { SIGN_OUT_SIZE_BOARDS } from '../../src/demo/signOutSize/SignOutSizeBoards.ts';
import { PAGE_PATTERN_BOARDS } from '../../src/demo/pagePattern/PagePatternBoards.ts';
import { OVERVIEW_HOME_BOARDS } from '../../src/demo/overviewHome/OverviewHomeBoards.ts';
import { EDIT_PART_BOARDS } from '../../src/demo/editPart/EditPartBoards.ts';
import { SCAN_CODE_BOARDS } from '../../src/demo/scanCode/ScanCodeBoards.ts';
import { WAITER_NEXT_BOARDS } from '../../src/demo/serviceNext/ServiceNextBoards.ts';
import { KITCHEN_STATION_BOARDS } from '../../src/demo/kitchenStation/KitchenStationBoards.ts';
import { SERVICE_LEAD_BOARDS } from '../../src/demo/serviceLead/ServiceLeadBoards.ts';
import { NEW_EVENT_BOARDS } from '../../src/demo/newEvent/NewEventBoards.ts';
import { DATE_PICKER_BOARDS } from '../../src/demo/datePicker/DatePickerBoards.ts';
import { OVERVIEW_STAGES_BOARDS } from '../../src/demo/overviewStages/OverviewStagesBoards.ts';
import { EVENTS_HOME_BOARDS } from '../../src/demo/eventsHome/EventsHomeBoards.ts';
import { TODAY_HOME_BOARDS } from '../../src/demo/todayHome/TodayHomeBoards.ts';
import { COVER_CHOICE_BOARDS } from '../../src/demo/coverChoice/CoverChoiceBoards.ts';
import { COVER_EDITOR_BOARDS } from '../../src/demo/coverEditor/CoverEditorBoards.ts';
import { GUEST_LIST_BOARDS } from '../../src/demo/guestList/GuestListBoards.ts';
import { ADDING_GUESTS_BOARDS } from '../../src/demo/addingGuests/AddingGuestsBoards.ts';
import { REACH_BOARDS } from '../../src/demo/guestReach/guestReachRules.ts';
import { EDIT_GUEST_BOARDS } from '../../src/demo/editGuest/editGuestStates.ts';
import { GUEST_PAGE_BOARDS } from '../../src/demo/guestPage/GuestPageBoards.ts';
import { WRITE_BOARDS } from '../../src/demo/writeToGuests/WriteBoards.ts';
import { AUTOMATIC_BOARDS } from '../../src/demo/automaticMessages/AutomaticBoards.ts';
import { SEATING_PAD_BOARDS } from '../../src/demo/seatingRoom/SeatingPadBoards.ts';
import { SEATING_ROOM_BOARDS } from '../../src/demo/seatingRoom/SeatingRoomBoards.ts';
import { SIDEBAR_SIZE_BOARDS } from '../../src/demo/sidebarSize/SidebarSizeBoards.ts';
import { ROWS_SIZE_BOARDS } from '../../src/demo/rowsSize/RowsSizeBoards.ts';
import {
  FILTER_ANDROID_BOARDS,
  FILTER_DRILLED_BOARDS,
  FILTER_SIZE_BOARDS,
} from '../../src/demo/filterSize/FilterSizeBoards.ts';
import { COUNT_SIZE_BOARDS } from '../../src/demo/countSize/CountSizeBoards.ts';
import { TILES_SIZE_BOARDS } from '../../src/demo/tilesSize/TilesSizeBoards.ts';
import { SHOW_SIZE_BOARDS } from '../../src/demo/showSize/ShowSizeBoards.ts';
import { TODAY_SIZE_BOARDS } from '../../src/demo/todaySize/TodaySizeBoards.ts';
import { TODAY_FOLD_BOARDS } from '../../src/demo/todayFold/TodayFoldBoards.ts';
import { BAND_TITLE_BOARDS } from '../../src/demo/bandTitle/BandTitleBoards.ts';
import { TOP_SIZE_BOARDS } from '../../src/demo/topSize/TopSizeBoards.ts';
import {
  BELL_ROWS_BOARDS,
  BELL_SIZE_BOARDS,
  PHONE_BELL_ROWS_BOARDS,
  PHONE_BELL_SIZE_BOARDS,
  PHONE_BELL_TOP_BOARDS,
} from '../../src/demo/bellSize/BellSizeBoards.ts';
import { BAND_LIVE_BOARDS } from '../../src/demo/bandLive/BandLiveBoards.ts';
import {
  BAND_CLEARED_BOARDS,
  BAND_HOLDS_BOARDS,
} from '../../src/demo/bandHolds/BandHoldsBoards.ts';
import { HELD_REFRESH_BOARDS } from '../../src/demo/settings/heldRefresh.ts';
import { CALENDAR_BOARDS } from '../../src/demo/calendar/calendarStates.ts';
import { CALENDAR_HEADER_BOARDS } from '../../src/demo/calendarHeader/CalendarHeaderBoards.ts';
import { SWITCHER_BOARDS } from '../../src/demo/OrgSwitcherBoards.ts';
import { GOOGLE_BOARDS } from '../../src/demo/googleChooser/googleChooser.ts';
import { Heading } from '../../src/steps/Lines.tsx';
import { SAMPLE } from '../../src/demo/samples.ts';
import { SEARCH_BOARDS } from '../../src/demo/search/searchRules.ts';
import { DOOR_CODE_BOARDS } from '../../src/demo/doorCode/DoorCodeBoards.ts';
import { OUTSIDE_BOARDS } from '../../src/demo/outsideEvents/OutsideModel.ts';
import { AREA_LINK_BOARDS, LINK_BOARDS } from '../../src/demo/events/EventLink.ts';
import { BEHIND_BOARDS } from '../../src/demo/events/opener.ts';
import { TAB_ROOT_BOARDS } from '../../src/demo/events/rootBack.ts';
import { HELD_ASSISTANT_BOARDS, HELD_BOARDS } from '../../src/demo/heldBack/heldBackModel.ts';
import { GUESTS_BOARDS } from '../../src/demo/guests/GuestsBoards.ts';
import { PASS_BOARDS } from '../../src/demo/pass/PassBoards.ts';
import { NEXT_BOARDS, QUEUE_BOARDS } from '../../src/demo/queue/QueueBoards.ts';
import { SERVICE_BOARDS, SERVICE_NEXT_BOARDS } from '../../src/demo/service/HowItsGoingBoards.ts';
import { REQUEST_BOARDS } from '../../src/demo/service/RequestsBoards.ts';
import { ROOM_BOARDS } from '../../src/demo/service/ServiceRoomBoards.ts';
import { SERVICE_BACK_BOARDS } from '../../src/demo/service/ServiceBackBoards.ts';
import { FIRE_BOARDS } from '../../src/demo/service/ServiceFireBoards.ts';
import { HSW_BOARDS } from '../../src/demo/service/HowServiceWentBoards.ts';
import { WENT_ROW_BOARDS } from '../../src/demo/service/HowServiceWentRowBoards.ts';
import { FLOOR_BOARDS } from '../../src/demo/floor/FloorBoards.ts';
import { RUN_OUT_TRAY_BOARDS } from '../../src/demo/runOut/RunOutTrayBoards.ts';
import { NEXT_TRAY_BOARDS } from '../../src/demo/nextTray/NextTrayBoards.ts';
import { UNDO_DOCK_BOARDS } from '../../src/demo/undoDock/UndoDockBoards.ts';
import { WHOLE_WORDS_BOARDS } from '../../src/demo/undoDock/WholeWordsBoards.ts';
import { FLAGGED_WORDS_BOARDS } from '../../src/demo/undoDock/FlaggedWordsBoards.ts';
import { REQUESTS_WORDS_BOARDS } from '../../src/demo/undoDock/RequestsWordsBoards.ts';
import { ASK_AT_TABLE_BOARDS } from '../../src/demo/askAtTable/AskAtTableBoards.ts';
import { BELL_GROUP, isBellState } from '../../src/demo/messages/BellStates.ts';
import { isToState } from '../../src/demo/messages/ToAudience.ts';
import { CANNOT_TEXT_GROUP, isCannotTextState } from '../../src/demo/messages/CannotText.ts';
import { MESSAGES_BOARDS } from '../../src/demo/messages/MessagesBoards.ts';
import { AUTO_BOARDS } from '../../src/demo/messages/AutomaticBoards.ts';
import { COPY_CUT_BOARDS } from '../../src/demo/messages/CopyCut.ts';
import { isBeforeSentState } from '../../src/demo/messages/BeforeSent.ts';
import { isHeldSentState } from '../../src/demo/messages/HeldSent.ts';
import { isSmsState } from '../../src/demo/messages/Sms.ts';
import { isStopState } from '../../src/demo/messages/StopWriting.ts';
import { isSoirelyStopState } from '../../src/demo/messages/SoirelyStop.ts';
import { isReasonState } from '../../src/demo/messages/TrySms.ts';
import { SEATING_BOARDS } from '../../src/demo/seating/SeatingBoards.ts';
import { KITCHEN_SHEET_BOARDS } from '../../src/demo/kitchenSheet/kitchenSheet.ts';
import { SHARE_BOARDS } from '../../src/demo/shareTables/shareTables.ts';
import { RUN_BOARDS, RUN_READ_BOARDS } from '../../src/demo/runView/runViewModel.ts';
import { LOCK_CARD_BOARDS } from '../../src/demo/night/lockCard.ts';
import { MY_NIGHT_BOARDS } from '../../src/demo/myNight/myNightModel.ts';
import { CANT_BOARDS } from '../../src/demo/cantMakeIt/cantMakeItModel.ts';
import { NIGHT_BOARDS } from '../../src/demo/night/nightModel.ts';
import { PRINT_BOARDS, STATION_BOARDS } from '../../src/demo/station/StationBoards.ts';
import { KITCHEN_WAY_IN_BOARDS } from '../../src/demo/station/wayInBoards.ts';
import { FLOOR_WAY_IN_BOARDS } from '../../src/demo/floor/floorWayInBoards.ts';
import { MENU_PICKS_BOARDS } from '../../src/demo/menuPicks/MenuPicksBoards.ts';
import { MOVED_BOARDS, TEAM_BOARDS } from '../../src/demo/team/TeamBoards.ts';
import {
  STAFF_LINK_BOARDS,
  STAFF_ROSTER_BOARDS,
  STAFF_STOP_BOARDS,
  STAFF_TEXT_BOARDS,
} from '../../src/demo/staffLink/StaffLinkBoards.ts';
import { SHIFT_CLOCK_BOARDS, STAFF_HOURS_BOARDS } from '../../src/demo/shiftClock/boards.ts';
import { CORRECT_TIMES_BOARDS } from '../../src/demo/correctTimes/HoursBoards.ts';
import { HOURS_RECOVERY_BOARDS } from '../../src/demo/hoursRecovery/RecoveryBoards.ts';
import { WHOS_HERE_BOARDS } from '../../src/demo/whosHere/WhosHereBoards.ts';
import { tokens } from '../../src/theme/tokens.ts';

interface Board {
  title: string;
  what: string;
  href: Href;
  testID?: string;
}

/** Every board in the design artifact, by its page, working on sample data. */
const PAGES: readonly { page: string; boards: readonly Board[] }[] = [
  {
    page: '221885 · Soirely Guest · what the planner sees (sc-221904)',
    boards: Object.entries(REACH_BOARDS).map(([step, { title, what }]) => ({
      title,
      what,
      href: `/demo/guest-reach?step=${step}` as Href,
    })),
  },
  {
    page: '26 · Foundation · Search in A, a command palette (sc-39534)',
    boards: SEARCH_BOARDS.map(({ title, what, href }) => ({ title, what, href: href as Href })),
  },
  {
    page: '31221 · Enquiries · the list and its search (sc-31226, sc-42749)',
    boards: ENQUIRIES_BOARDS.map(({ title, what, href }) => ({ title, what, href: href as Href })),
  },
  {
    page: '31221 · Enquiries · New enquiry (sc-31226)',
    boards: NEW_ENQUIRY_BOARDS.map(({ title, what, href }) => ({
      title,
      what,
      href: href as Href,
    })),
  },
  {
    page: '31221 · Enquiries · an enquiry’s page (sc-31226)',
    boards: ENQUIRY_PAGE_BOARDS.map(({ title, what, href }) => ({
      title,
      what,
      href: href as Href,
    })),
  },
  {
    page: '31221 · Enquiries · the way in from Events (sc-31226)',
    boards: WAY_IN_BOARDS.map(({ title, what, href }) => ({
      title,
      what,
      href: href as Href,
    })),
  },
  {
    page: '31221 · Enquiries · Consultations (sc-31228)',
    boards: CONSULTATION_BOARDS.map(({ title, what, href }) => ({
      title,
      what,
      href: href as Href,
    })),
  },
  {
    page: '31221 · Enquiries · Tell the client (sc-37133)',
    boards: TELL_BOARDS.map(({ title, what, href }) => ({ title, what, href: href as Href })),
  },
  {
    page: '31221 · Enquiries · An enquiry becomes an event (sc-31232)',
    boards: ENQUIRY_EVENT_BOARDS.map(({ title, what, href }) => ({
      title,
      what,
      href: href as Href,
    })),
  },
  {
    page: '31221 · Enquiries · The assistant drafts the event (sc-31233)',
    boards: ASSIST_BOARDS.map(([state, title, what]) => ({
      title,
      what,
      href: `/demo/enquiries/${EVENT_ENQUIRIES[FORM_ENQUIRY[ASSIST_FORM[ASSIST_SOURCE[state]]]].id}?new=${state}` as Href,
    })),
  },
  {
    page: '38 · AI assistance · The assistant in the app, over Guests (sc-3983)',
    boards: ASSISTANT_BOARDS.map(({ title, what, href }) => ({ title, what, href: href as Href })),
  },
  {
    page: '38 · AI assistance · The assistant drafts a message, used in Messages (sc-3994)',
    boards: DRAFT_BOARDS.map(({ title, what, href }) => ({ title, what, href: href as Href })),
  },
  {
    page: '38 · AI assistance · Where the event stands, asked on Overview (sc-147479)',
    boards: OVERVIEW_BOARDS.map(({ title, what, href }) => ({ title, what, href: href as Href })),
  },
  {
    page: '38 · AI assistance · The assistant costs a question in the app, over Budget (sc-108)',
    boards: BUDGET_ASSISTANT_BOARDS.map(({ title, what, href }) => ({
      title,
      what,
      href: href as Href,
    })),
  },
  {
    page: '38 · AI assistance · The assistant drafts a running order, over Schedule (sc-3995)',
    boards: RUN_STATE_NAMES.map((state) => ({
      title: state,
      what: runStart(state).name,
      href: runHref(state) as Href,
    })),
  },
  {
    page: '38 · AI assistance · The assistant’s seating proposal in the app, over Seating (sc-147449)',
    boards: SEAT_STATE_NAMES.map((state) => ({
      title: state,
      what: seatStart(state).name,
      href: seatHref(state) as Href,
    })),
  },
  {
    page: '31221 · Enquiries · Erased after 12 months, and Delete enquiry (sc-31235)',
    boards: ERASE_BOARDS.map(({ title, what, href }) => ({ title, what, href: href as Href })),
  },
  {
    page: '26 · Foundation · Notifications on a phone on its side (sc-62023)',
    boards: BELL_BOARDS.map(({ title, what, href }) => ({ title, what, href: href as Href })),
  },
  {
    page: '37 · Billing · The 80% and 100% usage warning in the bell (sc-3931)',
    boards: USAGE_WARNING_BOARDS.map(({ title, what, href }) => ({
      title,
      what,
      href: href as Href,
    })),
  },
  {
    page: '37 · Billing · A plan’s hard limit, or the ceiling, refused (sc-3930)',
    boards: LIMIT_BOARDS.map(({ title, what, href }) => ({ title, what, href: href as Href })),
  },
  {
    page: '37 · Billing · The app shows the plan, read only, in Settings (sc-3948)',
    boards: PLAN_BOARDS.map(({ title, what, href }) => ({ title, what, href: href as Href })),
  },
  {
    page: '37 · Billing · Read-only refuses new work, never a live event (sc-3937)',
    boards: READ_ONLY_BOARDS.map(({ title, what, href }) => ({ title, what, href: href as Href })),
  },
  {
    page: 'Bold text · the weight map',
    boards: BOLD_TEXT_BOARDS.map(({ title, what, href }) => ({ title, what, href: href as Href })),
  },
  {
    page: 'Focused header · the largest text sizes',
    boards: FOCUSED_HEADER_BOARDS.map(({ title, what, href }) => ({
      title,
      what,
      href: href as Href,
    })),
  },
  {
    page: 'Settings · Sign out at the largest text sizes (sc-66900)',
    boards: SIGN_OUT_SIZE_BOARDS.map(({ title, what, href }) => ({
      title,
      what,
      href: href as Href,
    })),
  },
  {
    page: 'Shared parts · the notice and the primary button whole at the largest text size (sc-204108)',
    boards: NOTICE_BUTTON_SIZE_BOARDS.map(({ title, what, href }) => ({
      title,
      what,
      href: href as Href,
    })),
  },
  {
    page: 'Settings · the rows’ words whole at the largest text sizes (sc-69816)',
    boards: ROWS_SIZE_BOARDS.map(({ title, what, href }) => ({ title, what, href: href as Href })),
  },
  {
    page: 'Events · the Filter menu’s values whole at the largest text sizes (sc-73933)',
    boards: FILTER_SIZE_BOARDS.map(({ title, what, href }) => ({
      title,
      what,
      href: href as Href,
    })),
  },
  {
    page: 'Events · the Filter menu’s drilled levels whole at the largest text sizes (sc-75213)',
    boards: FILTER_DRILLED_BOARDS.map(({ title, what, href }) => ({
      title,
      what,
      href: href as Href,
    })),
  },
  {
    page: 'Today · the greeting and headings whole at the largest text sizes (sc-91291)',
    boards: TODAY_SIZE_BOARDS.map(({ title, what, href }) => ({
      title,
      what,
      href: href as Href,
    })),
  },
  {
    page: 'Today · Open the event in reach on the iPhone at the largest text sizes (sc-95084)',
    boards: TODAY_FOLD_BOARDS.map(({ title, what, href }) => ({
      title,
      what,
      href: href as Href,
    })),
  },
  {
    page: 'Settings, Events and the Calendar · the organisation pill keeps its words whole at the largest text sizes (sc-92464)',
    boards: TOP_SIZE_BOARDS.map(({ title, what, href }) => ({
      title,
      what,
      href: href as Href,
    })),
  },
  {
    page: 'The iPad bell’s panel · its heading whole and Mark all read beside it or under it at the largest text sizes (sc-92580)',
    boards: BELL_SIZE_BOARDS.map(({ title, what, href }) => ({
      title,
      what,
      href: href as Href,
    })),
  },
  {
    page: 'The iPhone bell’s screen · its title whole on one line at the largest text sizes (sc-92959)',
    boards: PHONE_BELL_SIZE_BOARDS.map(({ title, what, href }) => ({
      title,
      what,
      href: href as Href,
    })),
  },
  {
    page: 'The iPhone bell’s screen · ‹ Back and Mark all read each whole, side by side or Mark all read under the title, at the largest text sizes (sc-107962)',
    boards: PHONE_BELL_TOP_BOARDS.map(({ title, what, href }) => ({
      title,
      what,
      href: href as Href,
    })),
  },
  {
    page: 'The iPad bell’s panel · its rows read their words whole at the largest text sizes (sc-102956)',
    boards: BELL_ROWS_BOARDS.map(({ title, what, href }) => ({
      title,
      what,
      href: href as Href,
    })),
  },
  {
    page: 'The iPhone bell’s screen · its rows read their words whole at the largest text sizes (sc-102956)',
    boards: PHONE_BELL_ROWS_BOARDS.map(({ title, what, href }) => ({
      title,
      what,
      href: href as Href,
    })),
  },
  {
    page: 'Today · the scrolled band’s title between the tile and Search at the largest text sizes (sc-92248)',
    boards: BAND_TITLE_BOARDS.map(({ title, what, href }) => ({
      title,
      what,
      href: href as Href,
    })),
  },
  {
    page: 'Offline band · what you were using stays in place as the band comes and goes (sc-188919)',
    boards: BAND_HOLDS_BOARDS.map(({ title, what, href }) => ({
      title,
      what,
      href: href as Href,
    })),
  },
  {
    page: 'Settings · Refreshing… comes and goes beside or under a page’s title and moves nothing (sc-200744)',
    boards: HELD_REFRESH_BOARDS.map(({ title, what, href }) => ({
      title,
      what,
      href: href as Href,
    })),
  },
  {
    page: 'Offline band · a tap meant for Try again opens nothing the band uncovered as it goes (sc-197443)',
    boards: BAND_CLEARED_BOARDS.map(({ title, what, href }) => ({
      title,
      what,
      href: href as Href,
    })),
  },
  {
    page: 'Today · the upright iPad’s band holds its live line whole under the tabs at the largest text sizes (sc-92315)',
    boards: BAND_LIVE_BOARDS.map(({ title, what, href }) => ({
      title,
      what,
      href: href as Href,
    })),
  },
  {
    page: 'Calendar · the Show menu’s words whole at the largest text sizes (sc-78219)',
    boards: SHOW_SIZE_BOARDS.map(({ title, what, href }) => ({
      title,
      what,
      href: href as Href,
    })),
  },
  {
    page: 'Calendar · the iPad header’s title and Subscribe whole at the largest text sizes (sc-79265)',
    boards: CALENDAR_HEADER_BOARDS.map(({ title, what, href }) => ({
      title,
      what,
      href: href as Href,
    })),
  },
  {
    page: 'Events · the count line whole at the largest text sizes (sc-75214)',
    boards: COUNT_SIZE_BOARDS.map(({ title, what, href }) => ({
      title,
      what,
      href: href as Href,
    })),
  },
  {
    page: 'Events · the guest tiles whole on a 320dp Android phone at 180% and 200% (sc-131078)',
    boards: TILES_SIZE_BOARDS.map(({ title, what, href }) => ({
      title,
      what,
      href: href as Href,
    })),
  },
  {
    page: 'Events · the Filter menu and Hosted by on a 320dp Android phone at 180% and 200% (sc-131078)',
    boards: FILTER_ANDROID_BOARDS.map(({ title, what, href }) => ({
      title,
      what,
      href: href as Href,
    })),
  },
  {
    page: 'Text size · the iPad sidebar on its side at the largest sizes (sc-68441)',
    boards: SIDEBAR_SIZE_BOARDS.map(({ title, what, href }) => ({
      title,
      what,
      href: href as Href,
    })),
  },
  {
    page: 'Text size · the phone’s tab bar and Settings card at twice the size (sc-37298)',
    boards: TEXT_SIZE_BOARDS.map(({ title, what, href }) => ({ title, what, href: href as Href })),
  },
  {
    page: 'The phone’s tab bars on a 320dp Android phone, every word whole (sc-99214)',
    boards: NARROW_BARS_BOARDS.map(({ title, what, href }) => ({
      title,
      what,
      href: href as Href,
    })),
  },
  {
    page: 'Required fields · the mark and what Save is missing (sc-190500)',
    boards: REQUIRED_FIELDS_BOARDS.map(({ title, what, href }) => ({
      title,
      what,
      href: href as Href,
    })),
  },
  {
    page: 'Form errors · focus on the first, each clears as it is fixed (sc-190501)',
    boards: FORM_ERRORS_BOARDS.map(({ title, what, href }) => ({
      title,
      what,
      href: href as Href,
    })),
  },
  {
    page: 'Organisation pill · when the words do not fit (sc-38149)',
    boards: PILL_FIT_BOARDS.map(({ title, what, href }) => ({ title, what, href: href as Href })),
  },
  {
    page: 'Text size · the upright tablet’s tabs at twice the size (sc-40401)',
    boards: TABLET_TABS_BOARDS.map(({ title, what, href }) => ({
      title,
      what,
      href: href as Href,
    })),
  },
  {
    page: 'Sidebar on its side · Your events on every place (sc-39340)',
    boards: [
      {
        title: 'Today',
        what: 'Your events under the places',
        href: '/demo/today?moment=plan',
      },
      { title: 'Events', what: 'The same list', href: '/demo/events' },
      { title: 'Calendar', what: 'The same list', href: '/demo/calendar' },
      { title: 'Settings', what: 'The same list', href: '/demo/settings' },
      {
        title: 'No events',
        what: 'No heading, nothing in its place',
        href: '/demo/settings?sidebar=none',
      },
      {
        title: 'Today · no events',
        what: 'No heading over nothing here too',
        href: '/demo/today?sidebar=none',
      },
      {
        title: 'More than it holds',
        what: 'Twenty, scrolling under the heading; the foot stays',
        href: '/demo/events?sidebar=many',
      },
      {
        title: 'Today · more than it holds',
        what: 'The same scroll on Today',
        href: '/demo/today?sidebar=many',
      },
    ],
  },
  {
    page: 'Today · its events loading or not loaded (sc-87600)',
    boards: [
      {
        title: 'Today failed',
        what: 'The cover and the tabs stay; Try again loads',
        href: '/demo/today?load=failed',
      },
      {
        title: 'Today failed · fails again',
        what: 'Try again shows loading, then the failed box again',
        href: '/demo/today?load=failed&retry=fails',
      },
      {
        title: 'Today loading',
        what: 'Empty for a second, then Loading, and it stays',
        href: '/demo/today?load=loading',
      },
      {
        title: 'Today failed · sidebar keeps its list',
        what: 'On its side: the four its own read listed before',
        href: '/demo/today?load=failed&sidebar=kept',
      },
      {
        title: 'Today loading · sidebar keeps its list',
        what: 'On its side: the same four while Today loads',
        href: '/demo/today?load=loading&sidebar=kept',
      },
    ],
  },
  {
    page: 'Today · where signing in lands',
    boards: [
      {
        title: 'A planning day',
        what: 'Four things need you',
        href: '/demo/today?moment=plan',
      },
      {
        title: 'A planning day · invitations not sent',
        what: 'The party with nobody invited',
        href: '/demo/today?moment=plan&invites=none',
      },
      {
        title: 'A planning day · invited, nobody replied',
        what: 'The party at 0 coming · 0% replied',
        href: '/demo/today?moment=plan&invites=unanswered',
      },
      {
        title: 'A planning day · no guests.read',
        what: 'No replies line on any event',
        href: '/demo/today?moment=plan&figures=hidden',
      },
      {
        title: 'A planning day · figures did not load',
        what: 'No replies line, and no error',
        href: '/demo/today?moment=plan&figures=failed',
      },
      {
        title: 'A planning day · the event starts later today',
        what: 'The party at 19:00, read at 09:41',
        href: '/demo/today?moment=plan&starts=later',
      },
      {
        title: 'Needs you · every overdue form',
        what: 'Overdue, 1 day overdue, 2 days overdue, at 23:59',
        href: '/demo/today?needs=overdue',
      },
      {
        title: 'Needs you · one thing',
        what: 'One row, due today',
        href: '/demo/today?needs=one',
      },
      {
        title: 'Needs you · nothing',
        what: 'The tick, and no line on the cover',
        href: '/demo/today?needs=none',
      },
      {
        title: 'Needs you · a long title',
        what: 'It wraps, and the date never shortens',
        href: '/demo/today?needs=long',
      },
      {
        title: 'A planning day · built now',
        what: 'Only what the events’ dates can say',
        href: '/demo/today?moment=planNow',
      },
      { title: 'The event day', what: 'The cover is Now', href: '/demo/today?moment=day' },
      {
        title: 'The event day · built now',
        what: 'The dates, and Open the event; also Now after a refused read',
        href: '/demo/today?moment=dayNow',
      },
      {
        title: 'The event day · guests arriving',
        what: '87/99 arrived, beside Open the event',
        href: '/demo/today?moment=dayNow&arrived=some',
      },
      {
        title: 'The event day · nobody Coming',
        what: '37 arrived, no ring and no bar',
        href: '/demo/today?moment=dayNow&arrived=nobodyComing',
      },
      {
        title: 'The event day · four-digit figures',
        what: '1,204 of 1,250, in the phone’s own numbers',
        href: '/demo/today?moment=dayNow&arrived=thousands',
      },
      {
        title: 'The event day · four digits in French',
        what: '1 204 of 1 250; try the iPhone SE',
        href: '/demo/today?moment=dayNow&arrived=thousands&numbers=fr-FR',
      },
      {
        title: 'The event day · nobody arrived yet',
        what: 'Day 1 at 15:20: the replies line, no figure',
        href: '/demo/today?moment=dayNow&arrived=none',
      },
      {
        title: 'The event day · arrivals coming in',
        what: 'Day 1 from 16:05: to 3 of 98 and back, every 4 seconds',
        href: '/demo/today?moment=dayNow&arrived=live',
      },
      {
        title: 'Now · from the run of show',
        what: 'Drinks, until 17:30, 10 min behind',
        href: '/demo/today?moment=day&now=on',
      },
      {
        title: 'Now · over its length',
        what: '12 min over, 22 min behind',
        href: '/demo/today?moment=day&now=over',
      },
      {
        title: 'Now · no length',
        what: 'Speeches, no until line, On time',
        href: '/demo/today?moment=day&now=open',
      },
      {
        title: 'Now · the last item',
        what: 'Last item under way, no Next',
        href: '/demo/today?moment=day&now=last',
      },
      {
        title: 'Now · nothing is on',
        what: 'Between two items, with Next',
        href: '/demo/today?moment=day&now=between',
      },
      {
        title: 'Now · before the first',
        what: 'Nothing is on, On time',
        href: '/demo/today?moment=day&now=before',
      },
      {
        title: 'Now · that’s everything',
        what: 'No Next and no figure',
        href: '/demo/today?moment=day&now=done',
      },
      {
        title: 'Now · a 120-character title',
        what: 'It wraps; try the iPhone SE',
        href: '/demo/today?moment=day&now=long',
      },
      {
        title: 'Now · nobody arrived yet',
        what: 'Next alone on its row, no figure',
        href: '/demo/today?moment=day&now=on&arrived=none',
      },
      {
        title: 'Now · nobody Coming',
        what: '37 arrived beside Next, no ring',
        href: '/demo/today?moment=day&now=on&arrived=nobodyComing',
      },
      {
        title: 'Now · four-digit figures',
        what: '1,204/1,250 beside Next; try the iPhone SE',
        href: '/demo/today?moment=day&now=on&arrived=thousands',
      },
      {
        title: 'Now · reads stop landing',
        what: 'Offline · as of 16:38 under the figure (sc-62416)',
        href: '/demo/today?moment=day&now=on&reads=asOf',
      },
      {
        title: 'Now · reads stop landing, day form',
        what: 'The last read landed yesterday; try the iPhone SE in French',
        href: '/demo/today?moment=day&now=over&reads=asOfDay',
      },
      {
        title: 'Now · reads live',
        what: 'Choose how Soirely answers; the line shows within 60 s, a refusal builds Now',
        href: '/demo/today?moment=day&now=on&reads=live',
      },
      { title: 'A quiet week', what: 'Nothing due, nothing on', href: '/demo/today?moment=quiet' },
      { title: 'A first run', what: 'No events yet', href: '/demo/today?moment=first' },
    ],
  },
  {
    page: 'The switcher · every state',
    boards: SWITCHER_BOARDS.map(({ title, what, href }) => ({ title, what, href: href as Href })),
  },
  {
    page: 'Create an organisation · B · A short walk',
    boards: [
      {
        title: 'The way in · the switcher',
        what: 'Ire Events, then Create an organisation',
        href: '/demo/today?switcher=one',
      },
      {
        title: 'The way in · no organisation',
        what: 'Start organisation opens the walk',
        href: '/demo/today?orgs=none',
      },
      {
        title: 'The way in · no organisation, managed',
        what: 'Managed by Ire Events in place of Start your own',
        href: '/demo/today?orgs=none&state=managed',
      },
      {
        title: 'The way in · no organisation, invitations',
        what: 'Two waiting under Invitations; Open moves into the one joined',
        href: '/demo/today?orgs=none&state=invitations',
      },
      {
        title: 'The way in · no organisation, Your account',
        what: 'Settings’ own list, Back in place of the tab bar',
        href: '/demo/settings?as=noOrg&from=none',
      },
      {
        title: 'Step 1 · nothing typed',
        what: 'The dashed plus, the keys up',
        href: '/demo/today?create=name',
      },
      {
        title: 'Step 1 · typing',
        what: 'LF in Tint, no colour yet',
        href: '/demo/today?create=typing',
      },
      {
        title: 'Step 1 · continue with nothing',
        what: 'Main’s reason under the field',
        href: '/demo/today?create=name-blank',
      },
      {
        title: 'Step 1 · over 100',
        what: '118 characters, with the count',
        href: '/demo/today?create=name-long',
      },
      {
        title: 'Step 1 · refused on Create',
        what: 'The server’s reason under the name',
        href: '/demo/today?create=name-refused',
      },
      {
        title: 'Step 2 · the device’s country',
        what: 'Portugal picked, what it brings',
        href: '/demo/today?create=country',
      },
      {
        title: 'Step 2 · the list, scrolled',
        what: 'All countries pinned, Portugal ticked',
        href: '/demo/today?create=country-list',
      },
      {
        title: 'Step 2 · searching',
        what: '“bra”: three countries',
        href: '/demo/today?create=country-search',
      },
      {
        title: 'Step 2 · nothing matches',
        what: '“zzz”: No country matches',
        href: '/demo/today?create=country-nomatch',
      },
      {
        title: 'Step 2 · another country',
        what: 'Brazil picked, the zone still Lisbon',
        href: '/demo/today?create=country-picked',
      },
      {
        title: 'Step 2 · no country',
        what: 'A device that names none',
        href: '/demo/today?create=country-none',
      },
      {
        title: 'Step 3 · ready',
        what: 'The card, the intro and the defaults',
        href: '/demo/today?create=ready',
      },
      {
        title: 'Step 3 · creating',
        what: 'Creating… held, then lands',
        href: '/demo/today?create=creating',
      },
      {
        title: 'Step 3 · too many for now',
        what: 'Try again at 10:41',
        href: '/demo/today?create=limited',
      },
      {
        title: 'Step 3 · did not work',
        what: 'Create organisation tries again',
        href: '/demo/today?create=failed',
      },
      {
        title: 'Landed in its Today',
        what: 'Now working in Lumen Feiras',
        href: '/demo/today?create=created',
      },
      {
        title: 'The switcher, afterwards',
        what: 'Lumen Feiras in its colour, current',
        href: '/demo/today?create=created&switcher=one',
      },
      {
        title: 'Back on step 2',
        what: 'Step 1 as it was left, keys down',
        href: '/demo/today?create=back-name',
      },
      {
        title: 'Back on step 3',
        what: 'Brazil kept, the list at Brazil',
        href: '/demo/today?create=back-country',
      },
      {
        title: 'Cancel, with something entered',
        what: 'Discard this organisation?',
        href: '/demo/today?create=discard',
      },
      {
        title: 'From no organisation · typing',
        what: 'The same walk, the other way in',
        href: '/demo/today?orgs=none&create=typing',
      },
    ],
  },
  {
    page: 'Founding accepts Soirely’s Terms · sc-150522',
    boards: [
      {
        title: 'Ready to create it? · the Terms line',
        what: 'Over Create organisation; step 3 alone, Back and Cancel close it',
        href: '/demo/today?create=ready&terms=line',
      },
      {
        title: 'Ready to create it? · a 100-character name',
        what: 'Wraps inside the line, never cut',
        href: '/demo/today?create=ready&terms=long',
      },
      {
        title: 'Ready to create it? · creating',
        what: 'Creating…, the line kept',
        href: '/demo/today?create=creating&terms=line',
      },
      {
        title: 'Ready to create it? · too many for now',
        what: 'As today, the line kept',
        href: '/demo/today?create=limited&terms=line',
      },
      {
        title: 'Ready to create it? · did not work',
        what: 'As today, the line kept',
        href: '/demo/today?create=failed&terms=line',
      },
      {
        title: 'Ready to create it? · Terms not published',
        what: 'No line',
        href: '/demo/today?create=ready&terms=unpublished',
      },
      {
        title: 'Your organisation · the name blank',
        what: 'By creating your organisation, …: it never names it',
        href: '/demo/organisation',
      },
      {
        title: 'Your organisation · the name typed',
        what: 'The same line: it does not change as the name is typed',
        href: '/demo/organisation?terms=line',
      },
      {
        title: 'Your organisation · Terms not published',
        what: 'No line',
        href: '/demo/organisation?terms=unpublished',
      },
      {
        title: 'Your organisation · managed, nothing to join',
        what: 'No fields, no line',
        href: '/demo/organisation?state=managed',
      },
      {
        title: 'Your organisation · waiting to join, then Start my own',
        what: 'Withdrawing leaves the fields; the line over Save and continue',
        href: '/demo/organisation?state=waiting',
      },
      {
        title: 'Your organisation · request withdrawn',
        what: 'By creating your organisation, … over Save and continue',
        href: '/demo/organisation?state=withdrawn',
      },
      {
        title: 'Your organisation · request withdrawn, Terms not published',
        what: 'No line over Save and continue',
        href: '/demo/organisation?state=withdrawn&terms=unpublished',
      },
      {
        title: 'You’re invited · Join Ire Events',
        what: 'Joining founds nothing: no line',
        href: '/demo/invited',
      },
    ],
  },
  {
    page: 'A press that did not accept the Terms · sc-158263',
    boards: [
      {
        title: 'Ready to create it? · refused: the Terms changed, ask again',
        what: 'Nothing was created, over the line; the next press creates',
        href: '/demo/today?create=ready&terms=refused',
      },
      {
        title: 'Ready to create it? · Terms changed while open',
        what: 'Press Create organisation to be refused',
        href: '/demo/today?create=ready&terms=changed',
      },
      {
        title: 'Ready to create it? · Terms not loaded',
        what: 'No line; press to be refused, and the line shows',
        href: '/demo/today?create=ready&terms=missing',
      },
      {
        title: 'Your organisation · refused: the Terms changed, ask again',
        what: 'Nothing was created, over the line; Continue carries on',
        href: '/demo/organisation?terms=refused',
      },
      {
        title: 'Your organisation · Terms changed while open',
        what: 'Press Continue to be refused',
        href: '/demo/organisation?terms=changed',
      },
      {
        title: 'Your organisation · Terms not loaded',
        what: 'No line; press Continue to be refused, and the line shows',
        href: '/demo/organisation?terms=missing',
      },
      {
        title: 'Request withdrawn · refused: the Terms changed, ask again',
        what: 'Nothing was created, over the line; Save and continue founds',
        href: '/demo/organisation?state=withdrawn&terms=refused',
      },
      {
        title: 'Request withdrawn · Terms changed while open',
        what: 'Press Save and continue to be refused',
        href: '/demo/organisation?state=withdrawn&terms=changed',
      },
      {
        title: 'Request withdrawn · Terms not loaded',
        what: 'No line; press Save and continue to be refused, and the line shows',
        href: '/demo/organisation?state=withdrawn&terms=missing',
      },
    ],
  },
  {
    page: 'A country Soirely isn’t available in · sc-150613, sc-158854',
    boards: [
      {
        title: 'Where is it based? · Cuba picked',
        what: 'The line under the search; on the phone, over Continue in the box’s place',
        href: '/demo/today?create=country-not-available',
      },
      {
        title: 'Where is it based? · found by searching',
        what: '“cub”: Cuba picked from the results, the line shown at once',
        href: '/demo/today?create=country-not-available-search',
      },
      {
        title: 'Where is it based? · a device set to Cuba',
        what: 'Opens on Cuba with the line already there, not announced',
        href: '/demo/today?create=country-not-available-device',
      },
      {
        title: 'Where is it based? · Continue with Cuba',
        what: 'Stays on step 2, focus on Search countries, the list at its top',
        href: '/demo/today?create=country-not-available-continue',
      },
      {
        title: 'Where is it based? · refused at Create',
        what: 'An older app’s 422 brings the walk back here, the list at Cuba',
        href: '/demo/today?create=country-not-available-refused',
      },
      {
        title: 'Your organisation · Cuba chosen',
        what: 'The red edge and the line; Continue moves nothing, focus on Country',
        href: '/demo/organisation?country=CU',
      },
      {
        title: 'Your organisation · a device set to Cuba',
        what: 'Opens on Cuba with the line already there',
        href: '/demo/organisation?region=CU',
      },
      {
        title: 'Your organisation · Save and continue with Cuba',
        what: 'Saves nothing, the screen stays filled in',
        href: '/demo/organisation?state=withdrawn&country=CU',
      },
      {
        title: 'Organisation details · changing to Cuba',
        what: 'An organisation in the UK: the line under Country, Save sends nothing',
        href: '/demo/settings/organisation?state=countryNotAvailable',
      },
      {
        title: 'Organisation details · in the UK, before the change',
        what: 'Pick Cuba under Country to see it refused',
        href: '/demo/settings/organisation?state=countryChange',
      },
      {
        title: 'Organisation details · already in Cuba',
        what: 'Ire Events keeps Cuba: no line, and other changes save',
        href: '/demo/settings/organisation?state=countryKept',
      },
    ],
  },
  {
    page: 'Settings · B Confetti',
    boards: [
      {
        title: 'Settings',
        what: 'You as a Confetti card, rows with a tile',
        href: '/demo/settings',
      },
      {
        title: 'Settings · a member',
        what: 'Priya: her own sections and Sign-in rules',
        href: '/demo/settings?as=member',
      },
      {
        title: 'Settings · no organisation',
        what: 'Only your own sections',
        href: '/demo/settings?as=noOrg',
      },
      {
        title: 'Settings · access paused',
        what: 'The list: Organisation and Sign-in rules, no role (sc-86077)',
        href: '/demo/settings?held=paused',
      },
      {
        title: 'Settings · access paused, no other organisation',
        what: 'The same list for a member of it alone (sc-86077)',
        href: '/demo/settings?held=paused&switcher=one',
      },
      {
        title: 'Settings · access paused, Organisation',
        what: 'The paused page: Switch organisation (sc-86077)',
        href: '/demo/settings/organisation?held=paused',
      },
      {
        title: 'Settings · access paused, Organisation, no other organisation',
        what: 'No Switch organisation; single events only (sc-85006)',
        href: '/demo/settings/organisation?held=paused&switcher=one',
      },
      {
        title: 'Settings · two-factor overdue',
        what: 'Turn on two-factor, Sign out',
        href: '/demo/settings?held=overdue',
      },
      {
        title: 'Settings · two-factor overdue, no other organisation',
        what: 'Single-event access only (sc-85006)',
        href: '/demo/settings?held=overdue&switcher=one',
      },
      {
        title: 'Your account',
        what: 'You on the card, what is left to verify',
        href: '/demo/settings/account',
      },
      ...DELETE_BOARDS.map(({ title, what, href }) => ({ title, what, href: href as Href })),
      {
        title: 'Delete organisation · the only owner',
        what: 'A restore needs an active owner (sc-206806)',
        href: '/demo/settings/organisation?state=deleteOnlyOwner',
      },
      {
        title: 'Delete organisation · the only owner, the name mistyped',
        what: 'The line under the name, below the warning',
        href: '/demo/settings/organisation?state=deleteOnlyOwnerMistyped',
      },
      {
        title: 'Delete organisation · the only owner, not counted',
        what: 'The warning stays when the counts do not load',
        href: '/demo/settings/organisation?state=deleteOnlyOwnerUncounted',
      },
      {
        title: 'Your account · name',
        what: 'Cancel · Name · Save',
        href: '/demo/settings/account?state=name',
      },
      {
        title: 'Your account · make primary?',
        what: 'The Ask on a verified address',
        href: '/demo/settings/account?state=promote',
      },
      {
        title: 'Your account · make primary? · long address',
        what: 'In Spanish: Conservar wraps; Hacerla principal sends for 3 s',
        href: '/demo/settings/account?state=promoteLong',
      },
      {
        title: 'Your account · make primary? · long address, sending',
        what: 'In Spanish: held on Haciendo principal…',
        href: '/demo/settings/account?state=promoteLongPending',
      },
      {
        title: 'Your account · confirm it’s you',
        what: 'Password and code, after the Ask',
        href: '/demo/settings/account?state=confirm',
      },
      {
        title: 'Your account · remove?',
        what: 'The Ask on a verified address',
        href: '/demo/settings/account?state=remove',
      },
      {
        title: 'Your account · add an email address',
        what: 'Only the primary held',
        href: '/demo/settings/account?state=addEmail',
      },
      {
        title: 'Your account · add a phone number',
        what: 'The country, then the number',
        href: '/demo/settings/account?state=addPhone',
      },
      {
        title: 'Your account · add a phone number · no country',
        what: 'The Code starts blank: Choose a country.',
        href: '/demo/settings/account?state=addPhoneNoCountry',
      },
      {
        title: 'Your account · time zone',
        what: 'San typed, the matches under it',
        href: '/demo/settings/account?state=zone',
      },
      {
        title: 'Your account · time zone loading',
        what: 'The zone list held 3 s: blank, then Loading…',
        href: '/demo/settings/account?state=zoneWaiting',
      },
      {
        title: 'Your account · check your email',
        what: 'The code for the second address',
        href: '/demo/settings/account?state=verifyEmail',
      },
      {
        title: 'Your account · a wrong code',
        what: '482170 refused on the field',
        href: '/demo/settings/account?state=verifyEmailWrong',
      },
      {
        title: 'Your account · an expired code',
        what: 'Send a new code in its place',
        href: '/demo/settings/account?state=verifyEmailExpired',
      },
      {
        title: 'Your account · email verified',
        what: 'The card says so',
        href: '/demo/settings/account?state=verifyEmailDone',
      },
      {
        title: 'Your account · an address we could not deliver to',
        what: 'Change email opens Add an email address',
        href: '/demo/settings/account?state=undeliverable',
      },
      {
        title: 'Your account · two addresses we could not deliver to',
        what: 'One line each; with 2 held, Change email opens the other row',
        href: '/demo/settings/account?state=undeliverableTwo',
      },
      {
        title: 'Your account · not verified, and undeliverable',
        what: 'The card’s line first; a code clears both',
        href: '/demo/settings/account?state=undeliverableUnverified',
      },
      {
        title: 'Your account · check your messages',
        what: 'A second number, on WhatsApp',
        href: '/demo/settings/account?state=verifyPhone',
      },
      {
        title: 'Your account · an expired text',
        what: 'The second number’s code expired',
        href: '/demo/settings/account?state=verifyPhoneExpired',
      },
      {
        title: 'Your account · number verified',
        what: 'Both numbers verified',
        href: '/demo/settings/account?state=verifyPhoneDone',
      },
      {
        title: 'Your account · add a number we can’t text',
        what: 'No number saved yet',
        href: '/demo/settings/account?state=addPhoneNoText',
      },
      {
        title: 'Your account · add a number we can’t text, one saved',
        what: 'The saved numbers have not changed',
        href: '/demo/settings/account?state=replacePhoneNoText',
      },
      {
        title: 'Your account · WhatsApp only',
        what: 'No Text it to me instead',
        href: '/demo/settings/account?state=codeWhatsAppOnly',
      },
      {
        title: 'Your account · WhatsApp fails after 3 s',
        what: 'And again after each new code',
        href: '/demo/settings/account?state=codeWhatsAppFails',
      },
      {
        title: 'Your account · WhatsApp did not deliver',
        what: 'And we can’t text the number',
        href: '/demo/settings/account?state=codeWhatsAppFailed',
      },
      {
        title: 'Your account · texts close while it is open',
        what: 'Press Text it to me instead',
        href: '/demo/settings/account?state=codeTextCloses',
      },
      {
        title: 'Your account · a text refused',
        what: 'Text it to me instead has gone',
        href: '/demo/settings/account?state=codeTextRefused',
      },
      {
        title: 'Your account · a new code refused',
        what: 'After a text; the last code still works',
        href: '/demo/settings/account?state=codeResendRefused',
      },
      {
        title: 'Your account · an expired code, a new one refused',
        what: 'Press Send a new code: no last code to use',
        href: '/demo/settings/account?state=codeSpentRefused',
      },
      {
        title: 'Your account · a Canadian number',
        what: '+1 as well, and texted as usual',
        href: '/demo/settings/account?state=codeCanada',
      },
      {
        title: 'Your account · use a different number',
        what: 'Both places taken: the new one replaces the failed one',
        href: '/demo/settings/account?state=editFailedPhone',
      },
      { title: 'Security', what: 'Ways in, two-factor, devices', href: '/demo/settings/security' },
      {
        title: 'Security · Google only',
        what: 'The only way in, no password',
        href: '/demo/settings/security?state=googleOnly',
      },
      {
        title: 'Security · kept by a rule',
        what: 'Google and two-factor stay on',
        href: '/demo/settings/security?state=keptByRule',
      },
      {
        title: 'Security · change password',
        what: 'Current and new, the one rule',
        href: '/demo/settings/security?state=changePassword',
      },
      {
        title: 'Security · set a password',
        what: 'A code by email first',
        href: '/demo/settings/security?state=setPassword',
      },
      {
        title: 'Security · an expired code',
        what: 'Set a password’s emailed code expired',
        href: '/demo/settings/security?state=setPasswordExpired',
      },
      {
        title: 'Security · link Apple',
        what: 'Confirm it’s you, then Apple',
        href: '/demo/settings/security?state=link',
      },
      {
        title: 'Security · link Google or Apple',
        what: 'Password only; you pick which to link',
        href: '/demo/settings/security?state=linkPick',
      },
      {
        title: 'Security · unlink Google?',
        what: 'The Ask over the opened row',
        href: '/demo/settings/security?state=unlink',
      },
      {
        title: 'Security · set up two-factor',
        what: 'The QR, the key, Add to my authenticator app, the app’s code',
        href: '/demo/settings/security?state=setup',
      },
      {
        title: 'Security · set up, no authenticator',
        what: 'No app takes otpauth:// links, so no Add button',
        href: '/demo/settings/security?state=setupNoAuthenticator',
      },
      {
        title: 'Security · set up, key loading',
        what: 'No Add button until the key is in',
        href: '/demo/settings/security?state=setupLoading',
      },
      {
        title: 'Security · set up, did not load',
        what: 'No Add button; Try again brings it with the key',
        href: '/demo/settings/security?state=setupFailed',
      },
      {
        title: 'Security · set up, after Try again',
        what: 'A new key, and the Add button carries it',
        href: '/demo/settings/security?state=setupRetried',
      },
      {
        title: 'Security · set up, back from the authenticator',
        what: 'The same key; the code field keeps what it held',
        href: '/demo/settings/security?state=setupBack',
      },
      {
        title: 'Security · set up, a code from an old entry',
        what: 'After Cancel and a new key: today’s refusal',
        href: '/demo/settings/security?state=setupOldEntry',
      },
      {
        title: 'Security · recovery codes',
        what: 'Saved once; Finish waits for the box',
        href: '/demo/settings/security?state=recovery',
      },
      {
        title: 'Security · new codes?',
        what: 'The Ask over Recovery codes',
        href: '/demo/settings/security?state=newCodes',
      },
      {
        title: 'Security · turn off two-factor?',
        what: 'The Ask over Authenticator app',
        href: '/demo/settings/security?state=turnOff',
      },
      {
        title: 'Security · sign out a device?',
        what: 'Safari on macOS, no proof',
        href: '/demo/settings/security?state=signOutDevice',
      },
      {
        title: 'Security · everywhere else?',
        what: 'Then your password and a code',
        href: '/demo/settings/security?state=everywhere',
      },
      {
        title: "Security · confirm it's you, Google",
        what: 'No password: Google’s own button, no header verb',
        href: '/demo/settings/security?state=proveGoogle',
      },
      {
        title: "Security · confirm it's you, Apple",
        what: 'No password: Apple’s own button, fades while open',
        href: '/demo/settings/security?state=proveApple',
      },
      {
        title: 'Security · everywhere else, Google',
        what: 'After Sign them out: Google’s button',
        href: '/demo/settings/security?state=everywhereGoogle',
      },
      {
        title: 'Security · everywhere else, Apple',
        what: 'After Sign them out: Apple’s button',
        href: '/demo/settings/security?state=everywhereApple',
      },
      {
        title: 'Security · everywhere else, two-factor',
        what: 'Signed in with Google, at the code and Continue',
        href: '/demo/settings/security?state=everywhereGoogleCode',
      },
      {
        title: 'Security · everywhere else, too many tries',
        what: 'Google’s button off until the time, 45 s',
        href: '/demo/settings/security?state=everywhereLimited',
      },
      {
        title: 'Security · too many tries at the code',
        what: 'Continue off until the time, 45 s',
        href: '/demo/settings/security?state=everywhereLimitedCode',
      },
      {
        title: 'Security · reset your password',
        what: 'From Forgot it?',
        href: '/demo/settings/security?state=forgot',
      },
      {
        title: 'Security · reset sent',
        what: 'Check your email, Done',
        href: '/demo/settings/security?state=forgotSent',
      },
      {
        title: 'Security · two-factor did not load',
        what: 'No card; Try again in its section',
        href: '/demo/settings/security?state=factorFailed',
      },
      {
        title: 'Security · Apple linked, no card',
        what: 'The done line alone, then the failure',
        href: '/demo/settings/security?state=factorFailedLinked',
      },
      {
        title: 'Security · signed out, still loading',
        what: 'The line alone, then back in the card',
        href: '/demo/settings/security?state=factorLoadingSignedOut',
      },
      {
        title: 'Passkeys · Turn on two-factor',
        what: 'How: this device’s wording',
        href: '/demo/settings/security?state=choose',
      },
      {
        title: 'Passkeys · the choice, Face ID',
        what: 'Use Face ID or an authenticator app',
        href: '/demo/settings/security?state=chooseFaceId',
      },
      {
        title: 'Passkeys · the choice, Touch ID',
        what: 'Use Touch ID or an authenticator app',
        href: '/demo/settings/security?state=chooseTouchId',
      },
      {
        title: 'Passkeys · the choice, a passkey',
        what: 'Android, or no Face ID or Touch ID',
        href: '/demo/settings/security?state=choosePasskey',
      },
      {
        title: 'Passkeys · the sheet open',
        what: 'Over the choice; cancel goes back',
        href: '/demo/settings/security?state=chooseSheet',
      },
      {
        title: 'Passkeys · card, the app only',
        what: 'Add a passkey under it',
        href: '/demo/settings/security?state=cardApp',
      },
      {
        title: 'Passkeys · card, passkeys only',
        what: 'Add an authenticator app',
        href: '/demo/settings/security?state=cardPasskeys',
      },
      {
        title: 'Passkeys · Add an authenticator app',
        what: 'Today’s step, titled for adding: Add the app, the passkeys keep working',
        href: '/demo/settings/security?state=addApp',
      },
      {
        title: 'Passkeys · card, both',
        what: 'Remove… on each, Turn off at the end',
        href: '/demo/settings/security?state=cardBoth',
      },
      {
        title: 'Passkeys · card at 10',
        what: 'No Add a passkey',
        href: '/demo/settings/security?state=cardTen',
      },
      {
        title: 'Passkeys · remove a passkey?',
        what: 'Stays in the password manager',
        href: '/demo/settings/security?state=removePasskey',
      },
      {
        title: 'Passkeys · remove the app?',
        what: 'The Ask over Authenticator app',
        href: '/demo/settings/security?state=removeApp',
      },
      {
        title: 'Passkeys · removing, the sheet',
        what: 'The current factor, a passkey',
        href: '/demo/settings/security?state=removeProof',
      },
      {
        title: 'Passkeys · Confirm it’s you',
        what: 'After the password, the sheet',
        href: '/demo/settings/security?state=confirmPasskey',
      },
      {
        title: 'Passkeys · Confirm it’s you, refused',
        what: 'The server refused the passkey',
        href: '/demo/settings/security?state=confirmRefused',
      },
      {
        title: 'Notifications',
        what: 'How you hear, a row per kind',
        href: '/demo/settings/notifications',
      },
      {
        title: 'Notifications · push blocked',
        what: 'Struck bell, Open device settings',
        href: '/demo/settings/notifications?state=pushBlocked',
      },
      {
        title: 'Notifications · push not asked',
        what: 'Not on yet, Turn on push',
        href: '/demo/settings/notifications?state=pushNotAsked',
      },
      {
        title: 'Notifications · push not asked, French',
        what: 'The longest words, whole on an iPhone SE',
        href: '/demo/settings/notifications?state=pushNotAsked&lang=fr',
      },
      {
        title: 'Notifications · saving',
        what: 'Messages email off, Saving…',
        href: '/demo/settings/notifications?state=saving',
      },
      {
        title: 'Notifications · saved',
        what: 'Messages email off, Saved',
        href: '/demo/settings/notifications?state=saved',
      },
      {
        title: 'Notifications · a save fails',
        what: 'The switch goes back, with the error',
        href: '/demo/settings/notifications?state=saveFailed',
      },
      {
        title: 'Notifications · loading',
        what: 'The card and rows’ shapes, then the page',
        href: '/demo/settings/notifications?state=loading',
      },
      {
        title: 'Notifications · failed',
        what: 'Could not be loaded, Try again',
        href: '/demo/settings/notifications?state=failed',
      },
      {
        title: 'Notifications · Event day, opened (sc-66580)',
        what: 'Its longer description names the run-of-show notification',
        href: '/demo/settings/notifications?state=eventDay',
      },
      {
        title: 'Notifications · Event day, opened, in French (sc-66580)',
        what: 'The longest row, shown whole on an iPhone SE',
        href: '/demo/settings/notifications?state=eventDay&lang=fr',
      },
      {
        title: 'Notifications · Event day push off (sc-66580)',
        what: 'No run-of-show card, this device’s own included',
        href: '/demo/settings/notifications?state=eventDayPushOff',
      },
      {
        title: 'Personalisation',
        what: 'Never chosen: Violet, Choose colours',
        href: '/demo/settings/personalisation',
      },
      {
        title: 'Personalisation · after a choice',
        what: 'Garden, Violet is Soirely’s own',
        href: '/demo/settings/personalisation?state=chosen',
      },
      {
        title: 'Settings · in Garden',
        what: 'Personalisation’s tile in your colours',
        href: '/demo/settings?scheme=garden',
      },
      {
        title: 'Personalisation · Colours',
        what: 'Violet current, Save waits',
        href: '/demo/settings/personalisation?state=colours',
      },
      {
        title: 'Personalisation · Garden picked',
        what: 'The card in Garden, Not saved yet',
        href: '/demo/settings/personalisation?state=picked',
      },
      {
        title: 'Personalisation · saving',
        what: 'Saving…, the swatches wait',
        href: '/demo/settings/personalisation?state=saving',
      },
      {
        title: 'Personalisation · saved',
        what: 'Back on the page in Garden, Saved',
        href: '/demo/settings/personalisation?state=saved',
      },
      {
        title: 'Personalisation · a save fails',
        what: 'The reason in red, Try again',
        href: '/demo/settings/personalisation?state=saveFailed',
      },
      {
        title: 'Personalisation · offline',
        what: 'Not saved because you are offline',
        href: '/demo/settings/personalisation?state=offline',
      },
      {
        title: 'Personalisation · loading',
        what: 'The card’s shape, then the page',
        href: '/demo/settings/personalisation?state=loading',
      },
      {
        title: 'Personalisation · failed',
        what: 'Your colours did not load, Try again',
        href: '/demo/settings/personalisation?state=failed',
      },
      {
        title: 'Organisation',
        what: 'Details, joining, ownership',
        href: '/demo/settings/organisation',
      },
      {
        title: 'Organisation · cards loading',
        what: 'Domains loading, the link failed',
        href: '/demo/settings/organisation?state=cardsLoading',
      },
      {
        title: 'Organisation · time zone, the list',
        what: 'London chosen, A to Z by city',
        href: '/demo/settings/organisation?state=zone',
      },
      {
        title: 'Organisation · time zone, by city',
        what: '“New York”',
        href: '/demo/settings/organisation?state=zoneCity',
      },
      {
        title: 'Organisation · time zone, by country',
        what: '“Iran”: one row per zone',
        href: '/demo/settings/organisation?state=zoneCountry',
      },
      {
        title: 'Organisation · time zone, by country, Portuguese',
        what: '“Irão”: Teerão over Irão',
        href: '/demo/settings/organisation?state=zoneCountryPt',
      },
      {
        title: 'Organisation · time zone, by offset',
        what: '“+5”: +05:00, +05:30 and +05:45',
        href: '/demo/settings/organisation?state=zoneOffset',
      },
      {
        title: 'Organisation · time zone, by a former name',
        what: '“Calcutta”: India · was Calcutta',
        href: '/demo/settings/organisation?state=zoneFormer',
      },
      {
        title: 'Organisation · time zone, a former name, Portuguese',
        what: 'Índia · ex-Calcutta',
        href: '/demo/settings/organisation?state=zoneFormerPt',
      },
      {
        title: 'Organisation · time zone, UTC',
        what: 'The city and offset, no country',
        href: '/demo/settings/organisation?state=zoneUtc',
      },
      {
        title: 'Organisation · time zone, no match',
        what: '“Atlantis”: the line Account shows',
        href: '/demo/settings/organisation?state=zoneNone',
      },
      {
        title: 'Organisation · time zone, no offset match',
        what: '“+13:15”: the same line',
        href: '/demo/settings/organisation?state=zoneOffsetNone',
      },
      {
        title: 'Organisation · time zone, no match, a long search',
        what: 'Forty letters with no space: the line wraps whole',
        href: '/demo/settings/organisation?state=zoneNoneLong',
      },
      {
        title: 'Organisation · country, no match',
        what: '“zzqq”: No country matches',
        href: '/demo/settings/organisation?state=countryNone',
      },
      {
        title: 'Organisation · currency, no match',
        what: '“zzqq”: No currency matches',
        href: '/demo/settings/organisation?state=currencyNone',
      },
      {
        title: 'Organisation · language for invitations, no match',
        what: '“zzqq”: No language matches',
        href: '/demo/settings/organisation?state=languageNone',
      },
      {
        title: 'Organisation · time zone, a held zone the list lacks',
        what: 'Calcutta, its city alone, first',
        href: '/demo/settings/organisation?state=zoneHeld',
      },
      {
        title: 'Organisation · time zone, French',
        what: 'The longest rows: “+5”',
        href: '/demo/settings/organisation?state=zoneFr',
      },
      {
        title: 'Organisation · time zone, Portuguese',
        what: 'The longest rows: “Terr”',
        href: '/demo/settings/organisation?state=zonePt',
      },
      {
        title: 'Organisation · no currency',
        what: 'Never chosen: Choose a currency.',
        href: '/demo/settings/organisation?state=currencyBlank',
      },
      {
        title: 'Organisation · the only owner',
        what: 'Leave asks you to transfer first',
        href: '/demo/settings/organisation?state=onlyOwner',
      },
      {
        title: 'Organisation · transfer, Google',
        what: 'No password: Google’s own button, Transfer off until then',
        href: '/demo/settings/organisation?state=transferGoogle',
      },
      {
        title: 'Organisation · transfer, Apple',
        what: 'No password: Apple’s own button, fades while open',
        href: '/demo/settings/organisation?state=transferApple',
      },
      {
        title: 'Organisation · transfer, two-factor',
        what: 'Signed in with Google, at the code and Transfer',
        href: '/demo/settings/organisation?state=transferGoogleCode',
      },
      { title: 'Members', what: 'Requests, people, roles', href: '/demo/settings/members' },
      {
        title: 'Members · read only',
        what: 'Somebody who cannot manage members',
        href: '/demo/settings/members?state=readOnly',
      },
      {
        title: 'Members · your own page',
        what: 'Julien, an admin, cannot change his own role',
        href: '/demo/settings/members?state=self',
      },
      {
        title: 'Members · your own page as the owner',
        what: 'Folake hands ownership over in Organisation',
        href: '/demo/settings/members?state=selfOwner',
      },
      {
        title: 'Members · the owner claim',
        what: 'Julien claims Ire Events by its domain',
        href: '/demo/settings/members?state=claim',
      },
      {
        title: 'Members · the owner claim withdrawn',
        what: 'Withdraw your claim? on its screen',
        href: '/demo/settings/members?state=withdraw',
      },
      {
        title: 'Members · the owner claim found',
        what: 'Record found, Withdraw my claim',
        href: '/demo/settings/members?state=claimFound',
      },
      {
        title: 'Members · another admin’s claim',
        what: 'Julien sees Ana Souza becoming the owner',
        href: '/demo/settings/members?state=claimTheirs',
      },
      {
        title: 'Members · stop another admin’s claim',
        what: 'Stop Ana Souza’s claim?',
        href: '/demo/settings/members?state=claimStop',
      },
      {
        title: 'Members · another admin’s claim found',
        what: 'Ana’s record is found',
        href: '/demo/settings/members?state=claimTheirsFound',
      },
      {
        title: 'Members · a claim stopped',
        what: 'You stopped Ana Souza’s claim',
        href: '/demo/settings/members?state=claimStopped',
      },
      {
        title: 'Members · no active owner',
        what: 'A claim was stopped, only support restores',
        href: '/demo/settings/members?state=claimClosed',
      },
      {
        title: 'Members · the owner claim refused',
        what: 'Tom, an admin at gmail.com, is refused',
        href: '/demo/settings/members?state=claimRefused',
      },
      {
        title: 'Members · the domain managed elsewhere',
        what: 'Refused, with Reference A1B2-C3D4',
        href: '/demo/settings/members?state=claimManaged',
      },
      {
        title: 'Members · managed elsewhere, no id',
        what: 'Refused, no reference line',
        href: '/demo/settings/members?state=claimManagedNoReference',
      },
      {
        title: 'Members · two requests waiting',
        what: 'Lucía Gómez and Kwame Asante',
        href: '/demo/settings/members?state=waitingTwo',
      },
      {
        title: 'Members · approve a request',
        what: 'Lucía’s request, the role to give',
        href: '/demo/settings/members?state=approving',
      },
      {
        title: 'Members · turn down a request',
        what: 'Turn down Lucía Gómez?',
        href: '/demo/settings/members?state=turningDown',
      },
      {
        title: 'Members · a request approved',
        what: 'Lucía Gómez is a Member',
        href: '/demo/settings/members?state=approved',
      },
      {
        title: 'Members · a person',
        what: 'Priya Shah’s page',
        href: '/demo/settings/members?state=priya',
      },
      {
        title: 'Members · in other organisations',
        what: 'Priya is in 2 other organisations',
        href: '/demo/settings/members?state=alsoMember',
      },
      {
        title: 'Members · a long organisation name',
        what: 'Remove from it wraps, the whole 89-character name',
        href: '/demo/settings/members?state=longName',
      },
      {
        title: 'Members · a one-word organisation name',
        what: 'Remove from it breaks inside the 100-character name',
        href: '/demo/settings/members?state=oneWordName',
      },
      {
        title: 'Members · removing a person',
        what: 'Remove Priya Shah from Ire Events?',
        href: '/demo/settings/members?state=removing',
      },
      {
        title: 'Members · making an owner',
        what: 'Make Ana an owner, your password and code',
        href: '/demo/settings/members?state=makingOwner',
      },
      {
        title: 'Members · nobody suspended',
        what: 'The Suspended filter, empty',
        href: '/demo/settings/members?state=nobodySuspended',
      },
      {
        title: 'Members · nobody left',
        what: 'The Former filter, empty',
        href: '/demo/settings/members?state=nobodyLeft',
      },
      {
        title: 'Members · 104 people',
        what: 'The card, +99 beside its five faces',
        href: '/demo/settings/members?state=ninetyNine',
      },
      {
        title: 'Members · 1,326 people',
        what: 'The card, 99+ beside its five faces',
        href: '/demo/settings/members?state=crowd',
      },
      {
        title: 'Members · 12,345 people',
        what: 'People a page at a time as the end nears',
        href: '/demo/settings/members?state=largest',
      },
      {
        title: 'Members · more loading',
        what: '12,345 people, the next page on its way',
        href: '/demo/settings/members?state=moreLoading',
      },
      {
        title: 'Members · more failed',
        what: '12,345 people, Soirely answered with an error: the rows kept, Try again, no band',
        href: '/demo/settings/members?state=moreFailed',
      },
      {
        title: 'Members · more offline',
        what: '12,345 people, the next page not answered: the offline band above the rows kept',
        href: '/demo/settings/members?state=moreOffline',
      },
      {
        title: 'Members · loading',
        what: 'Loading members',
        href: '/demo/settings/members?state=loading',
      },
      {
        title: 'Members · failed',
        what: 'Could not load, Try again',
        href: '/demo/settings/members?state=failed',
      },
      {
        title: 'Members · requests to get back in',
        what: 'Kofi and Priya lost their two-factor',
        href: '/demo/settings/members?state=recovery',
      },
      {
        title: 'Members · requests to get back in as Julien',
        what: 'The same, as Julien, an admin',
        href: '/demo/settings/members?state=recovery&as=julien',
      },
      {
        title: 'Members · approve a request to get back in',
        what: 'Turn off Kofi Mensah’s two-factor?',
        href: '/demo/settings/members?state=recoveryApprove',
      },
      {
        title: 'Members · turn down a request to get back in',
        what: 'Turn down Kofi Mensah’s request?',
        href: '/demo/settings/members?state=recoveryTurnDown',
      },
      {
        title: 'Members · a request to get back in approved',
        what: 'Kofi’s two-factor is off, Answer Priya Shah',
        href: '/demo/settings/members?state=recoveryApproved',
      },
      {
        title: 'Members · a request to get back in turned down',
        what: 'Kofi’s request is turned down, Answer Priya Shah',
        href: '/demo/settings/members?state=recoveryTurnedDown',
      },
      {
        title: 'Members · a request answered elsewhere',
        what: 'Kofi’s confirm offers Close alone',
        href: '/demo/settings/members?state=recoveryClosed',
      },
      {
        title: 'Members · an answer on its way',
        what: 'Sending your answer…, the way back waits',
        href: '/demo/settings/members?state=recoverySending',
      },
      {
        title: 'Members · an answer that failed',
        what: 'That did not work, the verb tries again',
        href: '/demo/settings/members?state=recoveryFailed',
      },
      {
        title: 'Members · no request to get back in left',
        what: 'Both answered, Answer Lucía Gómez',
        href: '/demo/settings/members?state=recoveryDone',
      },
      {
        title: 'Members · your own request to get back in',
        what: 'Julien’s, which somebody else answers',
        href: '/demo/settings/members?state=recoveryOwn&as=julien',
      },
      {
        title: 'Sign-in rules',
        what: 'Julien meets every rule',
        href: '/demo/settings/sign-in-rules',
      },
      {
        title: 'Sign-in rules · two-factor needs you',
        what: 'Julien without two-factor',
        href: '/demo/settings/sign-in-rules?state=twoFactorDue',
      },
      {
        title: 'Sign-in rules · doesn’t apply',
        what: 'Priya is a member',
        href: '/demo/settings/sign-in-rules?state=notYours',
      },
      {
        title: 'Sign-in rules · two-factor for everyone',
        what: 'A deadline, and a new change',
        href: '/demo/settings/sign-in-rules?state=everyone',
      },
      {
        title: 'Sign-in rules · Google or Apple only',
        what: 'Ana signs in with a password',
        href: '/demo/settings/sign-in-rules?state=googleOnly',
      },
      {
        title: 'Sign-in rules · a new change',
        what: 'One change not seen yet',
        href: '/demo/settings/sign-in-rules?state=newChange',
      },
      {
        title: 'Sign-in rules · no changes yet',
        what: 'The rules every organisation starts with',
        href: '/demo/settings/sign-in-rules?state=noChanges',
      },
      {
        title: 'Sign-in rules · loading',
        what: 'Loading the rules',
        href: '/demo/settings/sign-in-rules?state=loading',
      },
      {
        title: 'Sign-in rules · failed',
        what: 'Could not load, Try again',
        href: '/demo/settings/sign-in-rules?state=failed',
      },
    ],
  },
  {
    page: 'Sign-in rules · Single sign-on (sc-610) · phone, tablet portrait and landscape',
    boards: SSO_BOARDS.map(({ title, what, href }) => ({ title, what, href: href as Href })),
  },
  {
    page: 'Data and control · B · One place',
    boards: DATA_BOARDS.map(({ title, what, href }) => ({ title, what, href: href as Href })),
  },
  {
    page: 'Members · handing over · A One person',
    boards: [
      {
        title: 'Removing · the Ask',
        what: 'Priya leads 3 events, starting on you',
        href: '/demo/settings/members?state=handover',
      },
      {
        title: 'Removing · the menu',
        what: 'Active members, never Priya or Marta',
        href: '/demo/settings/members?state=handoverMenu',
      },
      {
        title: 'Removing · someone picked',
        what: 'Ana Souza takes them',
        href: '/demo/settings/members?state=handoverPicked',
      },
      {
        title: 'Removing · a long list',
        what: 'Julien leads 8: five, then and 3 more',
        href: '/demo/settings/members?state=handoverLong',
      },
      {
        title: 'Removing · one event',
        what: 'Priya leads 1 event: Hand it to',
        href: '/demo/settings/members?state=handoverOne',
      },
      {
        title: 'Removing · a long name',
        what: 'Cut to one line; Team offsite, called off, looks the same',
        href: '/demo/settings/members?state=handoverLongNames',
      },
      {
        title: 'Removing · checking what Priya leads',
        what: 'On the Remove row, no Ask yet; then the Ask whole',
        href: '/demo/settings/members?state=removeChecking',
      },
      {
        title: 'Removing · the work list failed',
        what: 'Try again in the body, Keep Priya alone, no Remove',
        href: '/demo/settings/members?state=handoverLoadFailed',
      },
      {
        title: 'Removing · refused',
        what: 'Tom began leading while it stood open',
        href: '/demo/settings/members?state=handoverRefused',
      },
      {
        title: 'Removing · the menu’s search',
        what: '18 members, “jo” finds 3',
        href: '/demo/settings/members?state=handoverSearch',
      },
      {
        title: 'Removing · nobody matches',
        what: '“kemi”, Clear search',
        href: '/demo/settings/members?state=handoverSearchNobody',
      },
      {
        title: 'Removing · no events',
        what: 'Tom leads nothing: today’s Ask',
        href: '/demo/settings/members?state=removingNoWork',
      },
      {
        title: 'Removing · sending',
        what: 'Removing…, off',
        href: '/demo/settings/members?state=handoverSending',
      },
      {
        title: 'Removing · failed',
        what: 'Removing did not work',
        href: '/demo/settings/members?state=handoverFailed',
      },
      {
        title: 'Removing · done',
        what: 'The card says who leads them now',
        href: '/demo/settings/members?state=handoverDone',
      },
      {
        title: 'Leaving · the Ask',
        what: 'Ana leads 2 events, Nobody first',
        href: '/demo/settings/organisation?state=leave&as=member',
      },
      {
        title: 'Leaving · the menu',
        what: 'Nobody, then every active member',
        href: '/demo/settings/organisation?state=leaveMenu&as=member',
      },
      {
        title: 'Leaving · someone picked',
        what: 'Julien Moreau takes them',
        href: '/demo/settings/organisation?state=leavePicked&as=member',
      },
      {
        title: 'Leaving · sending',
        what: 'Leaving…, then Today',
        href: '/demo/settings/organisation?state=leaveSending&as=member',
      },
      {
        title: 'Leaving · failed',
        what: 'Leaving did not work',
        href: '/demo/settings/organisation?state=leaveFailed&as=member',
      },
      {
        title: 'Leaving · no events',
        what: 'Today’s Ask',
        href: '/demo/settings/organisation?state=leaveNoWork&as=member',
      },
      {
        title: 'Leaving · one event',
        what: 'Nobody: the owners take it',
        href: '/demo/settings/organisation?state=leaveOne&as=member',
      },
      {
        title: 'Leaving · checking what you lead',
        what: 'On the Leave row, no Ask yet; then the Ask whole',
        href: '/demo/settings/organisation?state=leaveChecking&as=member',
      },
      {
        title: 'Leaving · the work list failed',
        what: 'Try again in the body, Stay alone, no Leave',
        href: '/demo/settings/organisation?state=leaveLoadFailed&as=member',
      },
      {
        title: 'A suspended member',
        what: 'Marta leads 2 events, Hand over now',
        href: '/demo/settings/members?state=marta',
      },
      {
        title: 'A suspended member · one event',
        what: 'Marta leads 1 event',
        href: '/demo/settings/members?state=martaOne',
      },
      {
        title: 'A suspended member · the work list loading',
        what: 'No Hand over now yet',
        href: '/demo/settings/members?state=martaLoading',
      },
      {
        title: 'A suspended member · the work list failed',
        what: 'Try again on her page',
        href: '/demo/settings/members?state=martaLoadFailed',
      },
      {
        title: 'Hand over now · the Ask',
        what: 'Cancel, Hand over in Violet',
        href: '/demo/settings/members?state=handoverNow',
      },
      {
        title: 'Hand over now · sending',
        what: 'Handing over…, off',
        href: '/demo/settings/members?state=handoverNowSending',
      },
      {
        title: 'Hand over now · failed',
        what: 'Handing over did not work',
        href: '/demo/settings/members?state=handoverNowFailed',
      },
      {
        title: 'Hand over now · done',
        what: 'Marta’s card, the list gone',
        href: '/demo/settings/members?state=handoverNowDone',
      },
      {
        title: 'Hand over now · read only',
        what: 'Julien reads Marta, an owner',
        href: '/demo/settings/members?state=handoverReadOnly',
      },
    ],
  },
  {
    page: 'Events · A Summary first',
    boards: [
      { title: 'Events', what: 'Upcoming, the soonest as the card', href: '/demo/events' },
      { title: 'Events · drafts', what: 'Drafts, newest first', href: '/demo/events?state=drafts' },
      {
        title: 'Events · drafts, Can view',
        what: 'sc-111057: its end passed; who can change its dates, and no Change dates',
        href: '/demo/events?state=draftsReader',
      },
      {
        title: 'Events · paused as the card',
        what: 'Resume is the step',
        href: '/demo/events?state=pausedCard',
      },
      {
        title: 'Events · paused as the card, Can view',
        what: 'sc-111057: until it is resumed, no Resume, no edits, the switch as it is',
        href: '/demo/events?state=pausedReader',
      },
      { title: 'Events · past', what: 'Past, ten at a time', href: '/demo/events?state=past' },
      {
        title: 'Events · past, more shown',
        what: 'After Show more',
        href: '/demo/events?state=pastMore',
      },
      {
        title: 'Events · searching',
        what: '“lucia”, across every tab',
        href: '/demo/events?state=search',
      },
      {
        title: 'Events · typing in Search, Android phone',
        what: 'sc-201410 upright, sc-201460 on its side: tap Search and the bottom navigation hides while the keyboard is up; Android Back brings it back, the query and results kept; on its side, typing after a scroll brings Search back',
        href: '/demo/events',
      },
      {
        title: 'Events · filtered',
        what: 'Weddings and birthdays',
        href: '/demo/events?state=filtered',
      },
      {
        title: 'Events · the Filter menu',
        what: 'Type, When and Hosted by',
        href: '/demo/events?state=filterOpen',
      },
      {
        title: 'Events · many filters',
        what: 'Three types, This week and two hosts, more than fit on a line',
        href: '/demo/events?state=manyFilters',
      },
      {
        title: 'Events · many filters, menu open',
        what: 'The Type and Hosted by rows ending in +N more',
        href: '/demo/events?state=manyFiltersOpen',
      },
      {
        title: 'Events · one long host',
        what: 'A host whose name is longer than the line, chosen alone',
        href: '/demo/events?state=longHost',
      },
      {
        title: 'Events · no match',
        what: 'Search and a filter, both to clear',
        href: '/demo/events?state=noMatch',
      },
      {
        title: 'Events · offline',
        what: 'As of 09:32, Try again',
        href: '/demo/events?state=offline',
      },
      {
        title: 'Events · loading',
        what: 'The card and rows as shapes, search and Filter off',
        href: '/demo/events?state=loading',
      },
      { title: 'Events · a first run', what: 'No events yet', href: '/demo/events?state=first' },
      {
        title: 'Events · a first run, without Create events',
        what: 'The ask-an-owner notice, no Create an event',
        href: '/demo/events?state=firstAsk',
      },
      {
        title: 'Events · nothing on Upcoming',
        what: 'Events elsewhere, this tab empty',
        href: '/demo/events?state=emptyUpcoming',
      },
      {
        title: 'Events · no drafts',
        what: 'Events elsewhere, this tab empty',
        href: '/demo/events?state=emptyDrafts',
      },
      {
        title: 'Events · nothing on Past',
        what: 'Events elsewhere, this tab empty',
        href: '/demo/events?state=emptyPast',
      },
      {
        title: 'Events · nobody invited yet',
        what: 'The guest counts at 0',
        href: '/demo/events?state=noGuests',
      },
      {
        title: 'Events · a reply lands',
        what: 'The wedding’s guest says Coming: 97 coming, 24 haven’t replied, in place',
        href: '/demo/events?state=replyLands',
      },
      {
        title: 'Events · People invited chosen',
        what: 'The events with invited guests, and Clear',
        href: '/demo/events?state=tileInvited',
      },
      {
        title: 'Events · Replies in chosen',
        what: 'The events with guests who haven’t replied, and Clear',
        href: '/demo/events?state=tileReplied',
      },
      {
        title: 'Events · Replies in chosen, everyone replied',
        what: '0 events left, and the line that says everyone has replied',
        href: '/demo/events?state=tileRepliedNone',
      },
      {
        title: 'Events · without guests.read',
        what: 'No guest numbers anywhere',
        href: '/demo/events?state=noGuestsRead',
      },
      {
        title: 'An event · Guests from “haven’t replied”',
        what: 'No reply chosen: 21, under 25 haven’t replied (21 guests and 4 companions)',
        href: '/demo/events/evt-wed-4?area=guests&filter=noreply',
      },
      {
        title: 'An event · loading',
        what: 'The loaded page’s top and tabs, the body as shapes',
        href: '/demo/events/evt-wed-4?state=loading',
      },
      {
        title: 'An event · draft',
        what: 'Make live is the step',
        href: '/demo/events/evt-draft-4?state=draft',
      },
      {
        title: 'Make live?',
        what: 'A’s alert: Not yet, then Make live',
        href: '/demo/events/evt-draft-4?state=makeLive',
      },
      {
        title: 'Make live · making live',
        what: 'Making live…, Not yet waits',
        href: '/demo/events/evt-draft-4?state=makeLiveMaking',
      },
      {
        title: 'Make live · not made live',
        what: 'Not made live. Try again in a moment.',
        href: '/demo/events/evt-draft-4?state=makeLiveNotMade',
      },
      {
        title: 'Make live · Host 1',
        what: 'No host yet: Host 1 in the alert',
        href: '/demo/events/evt-draft-4?state=makeLiveHost',
      },
      {
        title: 'Make live · Host 1 empty',
        what: 'Enter who is hosting to make this event live.',
        href: '/demo/events/evt-draft-4?state=makeLiveHostBlank',
      },
      {
        title: 'Make live · changed meanwhile, still no host',
        what: 'Not saved, and Host 1 as typed',
        href: '/demo/events/evt-draft-4?state=makeLiveStillNoHost',
      },
      {
        title: 'Make live · changed meanwhile, hosted now',
        what: 'Not saved, then who is hosting now, one per line',
        href: '/demo/events/evt-draft-4?state=makeLiveNowHosted',
      },
      {
        title: 'Make live · changed elsewhere',
        what: 'Somebody else made it live: Close alone',
        href: '/demo/events/evt-draft-4?state=makeLiveChanged',
      },
      {
        title: 'Make live · cannot send messages',
        what: 'A member without Messages: Make live ends with ✓ Live',
        href: '/demo/events/evt-draft-4?state=makeLiveCannotSend',
      },
      {
        title: 'Make live · the offer',
        what: 'Send invitations to 11 guests now? Texts use 146 credits',
        href: '/demo/events/evt-draft-4?state=makeLiveOffer',
      },
      {
        title: 'Make live · the offer, everyone by email',
        what: 'Send invitations to 11 guests now? No texts, so no cost line',
        href: '/demo/events/evt-draft-4?state=makeLiveOfferEmail',
      },
      {
        title: 'Make live · the offer, one guest',
        what: 'Send the invitation to 1 guest now? and Send it',
        href: '/demo/events/evt-draft-4?state=makeLiveOfferOne',
      },
      {
        title: 'Make live · the offer, every text waits',
        what: 'At 0 credits: Email goes either way, 3 SMS messages will wait',
        href: '/demo/events/evt-draft-4?state=makeLiveOfferWaits',
      },
      {
        title: 'Make live · the offer, credits for some texts',
        what: 'Texts use 22 credits, then 1 SMS message will wait',
        href: '/demo/events/evt-draft-4?state=makeLiveOfferPart',
      },
      {
        title: 'Make live · the offer, texts and WhatsApp (sc-45251)',
        what: 'Template at marketing: Texts and WhatsApp messages use 26 credits',
        href: '/demo/events/evt-draft-4?state=makeLiveOfferWhatsApp',
      },
      {
        title: 'Make live · the offer, WhatsApp only (sc-45251)',
        what: 'Template at utility: WhatsApp messages use 8 credits',
        href: '/demo/events/evt-draft-4?state=makeLiveOfferWhatsAppOnly',
      },
      {
        title: 'Make live · WhatsApp and texts wait (sc-45251)',
        what: 'At 0 credits: 2 WhatsApp messages, then 1 SMS message, each on its own line',
        href: '/demo/events/evt-draft-4?state=makeLiveOfferWhatsAppWaits',
      },
      {
        title: 'Make live · Reminders to answer by SMS, ticked or not (sc-163997)',
        what: 'A guest by SMS with no email: the checkbox says 1 guest would miss the reminders',
        href: '/demo/events/evt-draft-4?state=makeLiveOfferNoEmail',
      },
      {
        title: 'Make live · Reminders to answer by WhatsApp, ticked or not (sc-181859)',
        what: 'A guest by WhatsApp with no email: its own checkbox says 1 guest would miss the reminders',
        href: '/demo/events/evt-draft-4?state=makeLiveOfferWhatsAppNoEmail',
      },
      {
        title: 'Make live · Reminders to answer by WhatsApp, in Spanish (sc-181859)',
        what: 'The same checkbox in Spanish, its estimate and missed-guest sentence, for the fit at phone width',
        href: '/demo/events/evt-draft-4?state=makeLiveOfferWhatsAppNoEmailEs',
      },
      {
        title: 'Make live · Reminders to answer by WhatsApp, in French (sc-181859)',
        what: 'The same checkbox in French, its estimate and missed-guest sentence, for the fit at phone width',
        href: '/demo/events/evt-draft-4?state=makeLiveOfferWhatsAppNoEmailFr',
      },
      {
        title: 'Make live · Reminders to answer by WhatsApp, in Portuguese (sc-181859)',
        what: 'The same checkbox in Portuguese, its estimate and missed-guest sentence, for the fit at phone width',
        href: '/demo/events/evt-draft-4?state=makeLiveOfferWhatsAppNoEmailPt',
      },
      {
        title: 'Make live · sending',
        what: 'Sending…, Not yet waits',
        href: '/demo/events/evt-draft-4?state=makeLiveOfferSending',
      },
      {
        title: 'Make live · invitations queued',
        what: 'The toast, and Messages opens the Invitation',
        href: '/demo/events/evt-draft-4?state=makeLiveOfferSent',
      },
      {
        title: 'Make live · Not yet on the offer',
        what: 'Live, no toast',
        href: '/demo/events/evt-draft-4?state=makeLiveOfferNotYet',
      },
      {
        title: 'Make live · not sent',
        what: 'Not sent. Try again in a moment. The offer stays',
        href: '/demo/events/evt-draft-4?state=makeLiveOfferNotSent',
      },
      {
        title: 'Make live · nobody can be reached',
        what: 'No offer: why, and Close alone',
        href: '/demo/events/evt-draft-4?state=makeLiveOfferNobody',
      },
      {
        title: 'Make live · refused after Send them',
        what: 'The same refusal in the offer’s place: why, and Close alone',
        href: '/demo/events/evt-draft-4?state=makeLiveOfferRefused',
      },
      {
        title: 'Make live · no longer allowed to send',
        what: '403 after Send them: why, and Close alone',
        href: '/demo/events/evt-draft-4?state=makeLiveOfferForbidden',
      },
      {
        title: 'Make live · the event is no longer available',
        what: '404 after Send them: the composer’s reason, and Close alone',
        href: '/demo/events/evt-draft-4?state=makeLiveOfferNotAvailable',
      },
      {
        title: 'Make live · two guests we can’t text',
        what: 'The offer: who a text reaches, and both guests named with their country',
        href: '/demo/events/evt-draft-4?state=makeLiveCannotText',
      },
      {
        title: 'Make live · one guest we can’t text',
        what: 'The offer still stands: the invitation goes by email',
        href: '/demo/events/evt-draft-4?state=makeLiveCannotTextOne',
      },
      {
        title: 'Make live · nobody can be reached, every country closed',
        what: 'Add an email address for them in Guests; two named, and 1 more',
        href: '/demo/events/evt-draft-4?state=makeLiveCannotTextNobody',
      },
      {
        title: 'Make live · nobody can be reached, one with no mobile number',
        what: 'An email address or a mobile number; every reason beside each name',
        href: '/demo/events/evt-draft-4?state=makeLiveCannotTextMixed',
      },
      {
        title: 'Make live · the last country closes after Send them',
        what: 'The refusal takes the offer’s place, counted again',
        href: '/demo/events/evt-draft-4?state=makeLiveCannotTextCloses',
      },
      {
        title: 'Make live · end has passed',
        what: 'Not made live: Close, or Change dates',
        href: '/demo/events/evt-shower-2?state=makeLiveEndPassed',
      },
      {
        title: 'Make live · the plan’s limit',
        what: 'Not made live: the plan’s limit, and Close alone',
        href: '/demo/events/evt-draft-4?state=makeLivePlanLimit',
      },
      {
        title: 'Make live · nobody on the list',
        what: 'No offer: Make live ends with ✓ Live',
        href: '/demo/events/evt-cena-4?state=makeLiveNoOffer',
      },
      {
        title: 'Make live · made live',
        what: 'Live, with ✓ Live',
        href: '/demo/events/evt-cena-4?state=madeLive',
      },
      {
        title: 'An event · draft, dates gone',
        what: 'Change the dates',
        href: '/demo/events/evt-shower-2?state=draftPast',
      },
      {
        title: 'An event · draft, dates gone, Can view',
        what: 'sc-111057: who can change its dates, no Change dates, no edits, the switch as it is',
        href: '/demo/events/evt-shower-2?state=draftPastReader',
      },
      {
        title: 'Needs you · rows',
        what: 'An overdue one first, no button on any row',
        href: '/demo/events/evt-wed-4?state=needsYou',
      },
      {
        title: 'Needs you · one row',
        what: 'Its count at 1',
        href: '/demo/events/evt-wed-4?state=needsYouOne',
      },
      {
        title: 'Needs you · overdue',
        what: 'On the day, 1 day and 2 days, a tie by title',
        href: '/demo/events/evt-wed-4?state=needsYouOverdue',
      },
      {
        title: 'Needs you · a copy recorded',
        what: 'Its row gone',
        href: '/demo/events/evt-wed-4?state=needsYouGiven',
      },
      {
        title: 'Needs you · reads only',
        what: 'A member who only reads the menu',
        href: '/demo/events/evt-wed-4?state=needsYouReadOnly',
      },
      {
        title: 'Needs you · not loaded yet',
        what: 'sc-196652: the Messages entry stays, no date row, no count, no tick',
        href: '/demo/events/evt-wed-4?state=needsYouLoading',
      },
      {
        title: 'Needs you · the read failed',
        what: 'sc-196652: the Messages entry stays, no date row, no count, no tick',
        href: '/demo/events/evt-wed-4?state=needsYouFailed',
      },
      {
        title: 'Needs you · dates and messages',
        what: 'sc-196652: 8, four dates and Messages, 3 waiting · 1 not matched, which opens Messages',
        href: '/demo/events/evt-wed-4?state=needsYouMessages',
      },
      {
        title: 'Needs you · messages, no dates',
        what: 'sc-196652: 4, the Messages entry alone. Reply or match, then back on Overview',
        href: '/demo/events/evt-wed-4?state=needsYouMessagesOnly',
      },
      {
        title: 'Needs you · only waiting',
        what: 'sc-196652: Messages, 3 waiting, the sender in Done',
        href: '/demo/events/evt-wed-4?state=needsYouWaitingOnly',
      },
      {
        title: 'Needs you · only not matched',
        what: 'sc-196652: Messages, 1 not matched, the guests in Done',
        href: '/demo/events/evt-wed-4?state=needsYouNotMatchedOnly',
      },
      {
        title: 'Needs you · nothing',
        what: 'sc-196652: every conversation in Done, no date, the all-clear',
        href: '/demo/events/evt-wed-4?state=needsYouNothing',
      },
      {
        title: 'Needs you · messages loading',
        what: 'sc-196652: the dates shown, the messages loading, no count, no all-clear',
        href: '/demo/events/evt-wed-4?state=needsYouMessagesLoading',
      },
      {
        title: 'Needs you · messages failed',
        what: 'sc-196652: the dates shown, Try again brings the entry and the count',
        href: '/demo/events/evt-wed-4?state=needsYouMessagesFailed',
      },
      {
        title: 'Needs you · a refresh failed',
        what: 'sc-196652: the last counts kept, with Try again',
        href: '/demo/events/evt-wed-4?state=needsYouRefreshFailed',
      },
      {
        title: 'Needs you · cannot reply or match',
        what: 'sc-196652: changes the menu only, its one date and no Messages entry',
        href: '/demo/events/evt-wed-4?state=needsYouNoMessages',
      },
      { title: 'An event · live', what: 'The wedding, in 2 days', href: '/demo/events/evt-wed-4' },
      {
        title: 'An event · happening now',
        what: 'Day 2 of 3',
        href: '/demo/events/evt-wed-4?state=now',
      },
      {
        title: 'A one-day event · on, nothing ahead',
        what: 'Dîner en direct at 20:40: no step on its card, Coming up says when it ends (sc-93858)',
        href: '/demo/events/evt-diner-1?state=liveOneDay',
      },
      {
        title: 'A one-day event · Speeches ahead',
        what: 'At 21:15: Next up: Run of show begins on its card, Coming up lists it and Speeches, as on main',
        href: '/demo/events/evt-diner-1?state=liveOneDaySpeeches',
      },
      {
        title: 'A one-day event · over',
        what: 'At 23:45: every date has passed, with Duplicate, as on main',
        href: '/demo/events/evt-diner-1?state=liveOneDayOver',
      },
      {
        title: 'Events · a one-day event happening now',
        what: 'Dîner en direct leads Upcoming with no step on its card',
        href: '/demo/events?state=liveOneDay',
      },
      {
        title: 'An event · paused',
        what: 'Resume is the step',
        href: '/demo/events/evt-party-2?state=paused',
      },
      {
        title: 'An event · paused, Can view',
        what: 'sc-111057: until it is resumed, no Resume, no edits, the switch as it is',
        href: '/demo/events/evt-party-2?state=pausedReader',
      },
      {
        title: 'An event · finished',
        what: 'Duplicate is the step',
        href: '/demo/events/evt-wed-4?state=finished',
      },
      {
        title: 'An event · called off',
        what: 'Nothing to do but duplicate',
        href: '/demo/events/evt-off?state=calledOff',
      },
      {
        title: 'An event · your photo',
        what: 'The cover is a photo',
        href: '/demo/events/evt-wed-4?state=photo',
      },
      {
        title: 'An event · More',
        what: 'The areas the tab bar has no room for',
        href: '/demo/events/evt-wed-4?state=more',
      },
      {
        title: 'An event · Guests',
        what: 'Guests is coming',
        href: '/demo/events/evt-wed-4?area=guests',
      },
      {
        title: 'An event · Guests, once deleted',
        what: 'Not found, as an event that never existed',
        href: '/demo/events/evt-wed-4?area=guests&state=eventDeleted',
      },
      {
        title: 'An event · Budget',
        what: 'Budget is coming',
        href: '/demo/events/evt-wed-4?area=budget',
      },
      {
        title: 'Dates',
        what: 'Start, end and time zone',
        href: '/demo/events/evt-wed-4?state=dates',
      },
      {
        title: 'Dates · time zone list',
        what: 'Account’s row: city and offset over the country',
        href: '/demo/events/evt-wed-4?state=datesZone',
      },
      {
        title: 'Dates · changed',
        what: 'The end moved with the start',
        href: '/demo/events/evt-wed-4?state=datesChanged',
      },
      {
        title: 'Dates · ends before it starts',
        what: 'The end, in red',
        href: '/demo/events/evt-wed-4?state=datesError',
      },
      {
        title: 'Dates · onto the reply-by date',
        what: 'Saving moves Reply by too',
        href: '/demo/events/evt-wed-4?state=datesReplyBy',
      },
      {
        title: 'Dates · asks before closing replies',
        what: 'Close replies sooner?',
        href: '/demo/events/evt-wed-4?state=datesReplyByAsk',
      },
      {
        title: 'Dates · Reply by moved',
        what: 'The page again, with the new date',
        href: '/demo/events/evt-wed-4?state=datesReplyBySaved',
      },
      {
        title: 'Dates · discard?',
        what: 'Discard your change?',
        href: '/demo/events/evt-wed-4?state=discard',
      },
      {
        title: 'Dates · changed elsewhere',
        what: 'Show the latest',
        href: '/demo/events/evt-wed-4?state=changedElsewhere',
      },
      {
        title: 'Dates · show the latest?',
        what: 'The Ask before your change goes',
        href: '/demo/events/evt-wed-4?state=showLatest',
      },
      {
        title: 'Saved',
        what: 'The page again, with Saved',
        href: '/demo/events/evt-wed-4?state=saved',
      },
      {
        title: 'Reply by',
        what: 'The date replies close (sc-3780)',
        href: '/demo/events/evt-wed-4?state=replyBy',
      },
      {
        title: 'Reply by · none yet',
        what: 'Replies stay open until the start',
        href: '/demo/events/evt-draft-4?state=replyByEmpty',
      },
      {
        title: 'Reply by · on the day it starts',
        what: 'Choose a date before the event starts',
        href: '/demo/events/evt-wed-4?state=replyByError',
      },
      {
        title: 'Reply by · sooner',
        what: 'Close replies sooner?',
        href: '/demo/events/evt-wed-4?state=replyBySooner',
      },
      {
        title: 'Reply by · already past',
        what: 'Close replies now?',
        href: '/demo/events/evt-wed-4?state=replyByNow',
      },
      {
        title: 'Reply by · saved',
        what: 'The page again, with the new date',
        href: '/demo/events/evt-wed-4?state=replyBySaved',
      },
      {
        title: 'Reply by · removed',
        what: 'Replies stay open until the start',
        href: '/demo/events/evt-wed-4?state=replyByRemoved',
      },
      {
        title: 'Reply by · the event no longer available (404)',
        what: 'Close replies sooner: nothing was changed, at the top',
        href: '/demo/events/evt-wed-4?state=replyByGone',
      },
      { title: 'Venue', what: 'Name and address', href: '/demo/events/evt-wed-4?state=venue' },
      {
        title: 'Venue · suggestions',
        what: 'From three letters',
        href: '/demo/events/evt-wed-4?state=venueSuggestions',
      },
      {
        title: 'Venue · another time zone',
        what: 'Use the venue’s, or keep',
        href: '/demo/events/evt-wed-4?state=venueZone',
      },
      {
        title: 'Venue · suggestions down',
        what: 'Type it in full',
        href: '/demo/events/evt-wed-4?state=venueDown',
      },
      {
        title: 'Venue · one suggestion, credited',
        what: 'Google’s logo at the list’s foot (sc-141232)',
        href: '/demo/events/evt-wed-4?state=venueOne',
      },
      {
        title: 'Venue · two letters, no list',
        what: 'No logo without suggestions (sc-141232)',
        href: '/demo/events/evt-wed-4?state=venueShort',
      },
      {
        title: 'Venue · nothing matches',
        what: 'No logo without suggestions (sc-141232)',
        href: '/demo/events/evt-wed-4?state=venueNoMatch',
      },
      {
        title: 'Venue · in French',
        what: 'The logo as in English, read as Google Maps (sc-141232)',
        href: '/demo/events/evt-wed-4?state=venueFrench',
      },
      {
        title: 'Venue · arrival note',
        what: 'The note under Address, its hint (sc-24385)',
        href: '/demo/events/evt-wed-4?state=venueNote',
      },
      {
        title: 'Venue · a note of 501',
        what: 'Refused before sending, focus on the box',
        href: '/demo/events/evt-wed-4?state=venueNoteTooLong',
      },
      {
        title: 'Venue · the note refused (422)',
        what: 'The server’s words, in the same place',
        href: '/demo/events/evt-wed-4?state=venueNoteRefused',
      },
      {
        title: 'Venue · a role changed (403)',
        what: 'Save: nothing was changed',
        href: '/demo/events/evt-wed-4?state=venueNoteForbidden',
      },
      {
        title: 'Details · a note and no venue',
        what: 'Venue to be confirmed, the note, Add the venue',
        href: '/demo/events/evt-wed-4?state=noteNoVenue',
      },
      {
        title: 'Details · a note of 500, no spaces',
        what: 'Wraps inside the row',
        href: '/demo/events/evt-wed-4?state=noteWide',
      },
      {
        title: 'Hosted by',
        what: 'The hosts, in order',
        href: '/demo/events/evt-wed-4?state=hosts',
      },
      {
        title: 'Hosted by · no hosts yet',
        what: 'A draft, before its first host',
        href: '/demo/events/evt-draft-4?state=hosts',
      },
      {
        title: 'Hosted by · a name twice',
        what: 'The second, in red',
        href: '/demo/events/evt-wed-4?state=hostsDuplicate',
      },
      {
        title: 'Hosted by · six',
        what: 'The most an event has',
        href: '/demo/events/evt-wed-4?state=hostsSix',
      },
      {
        title: 'Hosted by · the last host',
        what: 'Nothing to remove',
        href: '/demo/events/evt-party-2?state=lastHost',
      },
      { title: 'Type', what: 'One of the types', href: '/demo/events/evt-wed-4?state=type' },
      {
        title: 'Currency',
        what: 'One of the currencies',
        href: '/demo/events/evt-wed-4?state=currency',
      },
      {
        title: 'Currency · refused',
        what: 'Prices are set',
        href: '/demo/events/evt-wed-4?state=currencyRefused',
      },
      {
        title: 'Currency · no match',
        what: 'zzz searched: the no-match line (sc-190508)',
        href: '/demo/events/evt-wed-4?state=currencyNoMatch',
      },
      {
        title: 'Lagos and naira',
        what: 'Dates · Lagos, and Nigerian Naira (NGN) (sc-190508)',
        href: '/demo/events/evt-wed-4?state=lagos',
      },
      {
        title: 'Lagos · Dates',
        what: 'Lagos (UTC+01:00); the pickers say Times in Lagos',
        href: '/demo/events/evt-wed-4?state=lagosDates',
      },
      {
        title: 'Lagos · Currency',
        what: 'Nigerian Naira (NGN) chosen, the code once',
        href: '/demo/events/evt-wed-4?state=lagosCurrency',
      },
      {
        title: 'A zone with no city name, a code with no name',
        what: 'Dates · Rio Gallegos, and ZWL (no longer in use) (sc-190508)',
        href: '/demo/events/evt-wed-4?state=zoneUnlisted',
      },
      {
        title: 'Event name',
        what: 'The name, with its count',
        href: '/demo/events/evt-wed-4?state=name',
      },
      {
        title: 'Event name · blank',
        what: 'The name, in red',
        href: '/demo/events/evt-wed-4?state=nameBlank',
      },
      {
        title: 'Event name · the event no longer available (404)',
        what: 'Save: nothing was changed, at the top',
        href: '/demo/events/evt-wed-4?state=nameGone',
      },
      {
        title: 'Cover',
        what: 'Soirely’s cover, in its own colours',
        href: '/demo/events/evt-wed-4?state=cover',
      },
      {
        title: 'Cover · refused',
        what: 'The photo could not be used',
        href: '/demo/events/evt-wed-4?state=coverRefused',
      },
      {
        title: 'Cover · your photo',
        what: 'Position and a description',
        href: '/demo/events/evt-wed-4?state=coverPhoto',
      },
      {
        title: 'Cover · a role changed (403)',
        what: 'Use this photo: nothing was changed, at the top',
        href: '/demo/events/evt-wed-4?state=coverForbidden',
      },
      {
        title: 'Cover · a 16:9 photo',
        what: 'No switch: there is no more of it to open',
        href: '/demo/events/evt-wed-4?state=wholeWide',
      },
      {
        title: 'Cover · guests can open it, off',
        what: 'The hosts’ card, and who can see it whole',
        href: '/demo/events/evt-wed-4?state=wholeOff',
      },
      {
        title: 'Cover · guests can open it, on',
        what: 'The switch on, the description’s help changed',
        href: '/demo/events/evt-wed-4?state=wholeOn',
      },
      {
        title: 'Cover · a failed pick',
        what: 'The card, its position, description and switch stay',
        href: '/demo/events/evt-wed-4?state=wholePickRefused',
      },
      {
        title: 'Cover · a failed save',
        what: 'Guests keep the last saved cover',
        href: '/demo/events/evt-wed-4?state=wholeSaveRefused',
      },
      {
        title: 'Cover · the card may show old details',
        what: 'Replace, or Stop showing it',
        href: '/demo/events/evt-wed-4?state=wholeStale',
      },
      {
        title: 'Cover · old details, before Cover opens',
        what: 'The warning under the Cover row',
        href: '/demo/events/evt-wed-4?state=wholeStaleRow',
      },
      {
        title: 'New event · the hosts’ card',
        what: 'The switch after Describe the image, off',
        href: '/demo/events?state=newWhole',
      },
      {
        title: 'New event',
        what: 'Empty, Time zone and Currency from the organisation',
        href: '/demo/events?state=new',
      },
      {
        title: 'New event · filled',
        what: 'Everything chosen, Create event ready',
        href: '/demo/events?state=newFilled',
      },
      {
        title: 'New event · refused',
        what: 'Four fields at once, focus on Event name',
        href: '/demo/events?state=newRefused',
      },
      {
        title: 'New event · creating',
        what: 'Creating…, the fields held',
        href: '/demo/events?state=newCreating',
      },
      {
        title: 'New event · not created',
        what: 'Nothing saved, the form kept',
        href: '/demo/events?state=newNotCreated',
      },
      {
        title: 'New event · refused by the server',
        what: 'Under Time zone',
        href: '/demo/events?state=newServer',
      },
      {
        title: 'New event · time zone list',
        what: 'Account’s row, a radio, no search',
        href: '/demo/events?state=newZone',
      },
      {
        title: 'New event · a venue’s zone',
        what: 'A spelling the list lacks: its city alone',
        href: '/demo/events?state=newZoneVenue',
      },
      {
        title: 'New event · Lagos and naira',
        what: 'Times in Lagos, once; Nigerian Naira (NGN) (sc-190508)',
        href: '/demo/events?state=newLagos',
      },
      {
        title: 'New event · Lagos · time zone list',
        what: 'Lagos chosen, as the field names it',
        href: '/demo/events?state=newLagosZone',
      },
      {
        title: 'New event · Lagos · currency list',
        what: 'Each currency by name, then its code once',
        href: '/demo/events?state=newLagosCurrency',
      },
      {
        title: 'New event · Aden · start time',
        what: 'The picker’s title: Times in Aden',
        href: '/demo/events?state=newAden',
      },
      {
        title: 'New event · a zone with no city name',
        what: 'The last part of its ID: Rio Gallegos',
        href: '/demo/events?state=newZoneUnlisted',
      },
      {
        title: 'New event · New York in March',
        what: 'New York (UTC-04:00): the offset at the start, 20 March 2027',
        href: '/demo/events?state=newNewYork',
      },
      {
        title: 'New event · New York in March · time zone list',
        what: 'Each row’s offset at the start; change it to January for UTC-05:00',
        href: '/demo/events?state=newNewYorkZone',
      },
      {
        title: 'New event · across a clock change',
        what: '01:30 to 03:30 on 14 March 2027: the start’s UTC-05:00',
        href: '/demo/events?state=newClockChange',
      },
      {
        title: 'New event · no start yet',
        what: 'New York (UTC-05:00): today’s offset, as Account shows it',
        href: '/demo/events?state=newNoStart',
      },
      {
        title: 'New event · no start yet · time zone list',
        what: 'Each row at today’s offset until a start is set',
        href: '/demo/events?state=newNoStartZone',
      },
      {
        title: 'New event · offline',
        what: 'The same Not created notice',
        href: '/demo/events?state=newOffline',
      },
      {
        title: 'New event · leaving',
        what: 'What you typed will be lost',
        href: '/demo/events?state=newLeave',
      },
      {
        title: 'New event · end moved',
        what: 'Ends moved with the start',
        href: '/demo/events?state=newMoved',
      },
      {
        title: 'New event · clocks go forward',
        what: '01:30 on the night London skips it',
        href: '/demo/events?state=newSkipped',
      },
      {
        title: 'New event · created',
        what: 'Created, then the event opens',
        href: '/demo/events?state=newCreated',
      },
      {
        title: 'New event · with a photo',
        what: 'The photo goes up once the draft exists',
        href: '/demo/events?state=newPhoto',
      },
      {
        title: 'New event · photo refused',
        what: 'Created; the event opens without its photo',
        href: '/demo/events?state=newPhotoRefused',
      },
      {
        title: 'Created without its photo',
        what: 'The event’s page, the cover a tap away',
        href: '/demo/events/evt-draft-4?state=createdNoPhoto',
      },
      {
        title: 'Pause?',
        what: 'The Ask on a live event',
        href: '/demo/events/evt-wed-4?state=pause',
      },
      {
        title: 'Call off?',
        what: 'The Ask before it starts',
        href: '/demo/events/evt-party-2?state=callOff',
      },
      {
        title: 'End now?',
        what: 'The Ask while it is on',
        href: '/demo/events/evt-wed-4?state=endNow',
      },
      {
        title: 'Delete the draft?',
        what: 'The Ask on a draft with nobody on its list',
        href: '/demo/events/evt-cena-4?state=deleteDraft',
      },
      {
        title: 'Delete a draft with guests',
        what: 'People on its list: type its name',
        href: '/demo/events/evt-draft-4?state=deleteDraftGuests',
      },
      { title: 'Delete event', what: 'Type its name', href: '/demo/events/evt-wed-4?state=delete' },
      {
        title: 'Delete event · not the name',
        what: 'The name, in red',
        href: '/demo/events/evt-wed-4?state=deleteMismatch',
      },
      {
        title: 'Delete event · the name',
        what: 'Delete is on',
        href: '/demo/events/evt-wed-4?state=deleteTyped',
      },
      {
        title: 'Delete event · refused',
        what: 'Guests invited: call it off first',
        href: '/demo/events/evt-wed-4?state=deleteRefused',
      },
      {
        title: 'Delete event · refused, from the start',
        what: 'Guests invited: end it first',
        href: '/demo/events/evt-wed-4?state=deleteRefusedStarted',
      },
      {
        title: 'Delete event · refused, without Change',
        what: 'Who can call it off, and Keep it alone',
        href: '/demo/events/evt-wed-4?state=deleteRefusedRead',
      },
      {
        title: 'Delete event · refused, without Change, from the start',
        what: 'Who can end it, and Keep it alone',
        href: '/demo/events/evt-wed-4?state=deleteRefusedStartedRead',
      },
      {
        title: 'Delete event · the race',
        what: 'A guest invited while the name is typed: press Delete',
        href: '/demo/events/evt-wed-4?state=deleteRace',
      },
      {
        title: 'Delete event · the race, without Change',
        what: 'Press Delete: who can call it off, and Keep it alone',
        href: '/demo/events/evt-wed-4?state=deleteRaceRead',
      },
      {
        title: 'Delete event · refused, Paused',
        what: 'The Paused party: call it off first',
        href: '/demo/events/evt-party-2?state=deleteRefusedPaused',
      },
      {
        title: 'Duplicate',
        what: 'What is copied, and when it starts',
        href: '/demo/events/evt-wed-4?state=duplicate',
      },
      {
        title: 'Duplicate · creating',
        what: 'Create draft turns, Cancel waits',
        href: '/demo/events/evt-wed-4?state=duplicateCreating',
      },
      {
        title: 'Duplicate · Starts left empty',
        what: 'Choose when the copy starts.',
        href: '/demo/events/evt-wed-4?state=duplicateStartsBlank',
      },
      {
        title: 'Duplicate · start refused',
        what: 'The API’s words under Starts',
        href: '/demo/events/evt-wed-4?state=duplicateStartsRefused',
      },
      {
        title: 'Duplicate · not created',
        what: 'Not created. Nothing was saved. Try again.',
        href: '/demo/events/evt-wed-4?state=duplicateNotCreated',
      },
      {
        title: 'Duplicate · created',
        what: 'Draft created. Opening it.',
        href: '/demo/events/evt-wed-4?state=duplicateCreated',
      },
      {
        title: 'Duplicate · guest list ticked',
        what: 'Also copy the guest list, and the lists it changes',
        href: '/demo/events/evt-wed-4?state=duplicateGuests',
      },
      {
        title: 'Duplicate · guest list copied',
        what: 'Draft created. 128 guests copied.',
        href: '/demo/events/evt-wed-4?state=duplicateGuestsCreated',
      },
      {
        title: 'Duplicate · guest list over the plan',
        what: 'A host without billing.manage: no in-app plan line',
        href: '/demo/events/evt-wed-4?state=duplicateGuestsRefused',
      },
      {
        title: 'Duplicate · over the plan, as an owner',
        what: 'With billing.manage: the plan cannot be changed in the app',
        href: '/demo/events/evt-wed-4?state=duplicateGuestsRefusedOwner',
      },
      {
        title: 'Duplicate · guest list over the ceiling',
        what: 'An owner, yet no plan line: no plan lifts 10,000 people',
        href: '/demo/events/evt-wed-4?state=duplicateGuestsRefusedCeiling',
      },
      {
        title: 'Duplicate · guest list, not created',
        what: 'The start and the tick are kept',
        href: '/demo/events/evt-wed-4?state=duplicateGuestsNotCreated',
      },
      {
        title: 'Duplicate · no guests.manage',
        what: 'No box: the copy is set up only',
        href: '/demo/events/evt-wed-4?state=duplicateGuestsHidden',
      },
      {
        title: 'Duplicate · small list, ticked copy',
        what: 'Tick and Create draft: 12 guests copied',
        href: '/demo/events/evt-draft-4?state=duplicate',
      },
      { title: 'Mute · on', what: 'Just for you', href: '/demo/events/evt-wed-4?state=muted' },
      {
        title: 'Mute · not loaded',
        what: 'Try again',
        href: '/demo/events/evt-wed-4?state=muteNotLoaded',
      },
      {
        title: 'Mute · not saved',
        what: 'The switch holds',
        href: '/demo/events/evt-wed-4?state=muteNotSaved',
      },
      {
        title: 'Guests can write from their page · off',
        what: 'Off, and the guests’ pages lose the box',
        href: '/demo/events/evt-wed-4?state=guestsCanWriteOff',
      },
      {
        title: 'Guests can write from their page · saving',
        what: 'The pressed value, busy',
        href: '/demo/events/evt-wed-4?state=guestsCanWriteSaving',
      },
      {
        title: 'Guests can write from their page · not saved',
        what: 'Back to On, Not saved. Try again.',
        href: '/demo/events/evt-wed-4?state=guestsCanWriteFailed',
      },
      {
        title: 'Guests can write from their page · read only',
        what: 'Without messages.manage: On, not changeable',
        href: '/demo/events/evt-wed-4?state=guestsCanWriteReadOnly',
      },
      {
        title: 'Final numbers due · Next up',
        what: 'Marked You, no action in the app',
        href: '/demo/events/evt-wed-4?state=finalNumbers',
      },
      {
        title: 'Final numbers due · overdue',
        what: 'Still Next up, Overdue',
        href: '/demo/events/evt-wed-4?state=finalNumbersOverdue',
      },
      {
        title: 'Final numbers due · given',
        what: 'A copy recorded: gone',
        href: '/demo/events/evt-wed-4?state=finalNumbersGiven',
      },
      {
        title: 'Give the changes · Next up',
        what: 'Back after a copy, due at the date, no action',
        href: '/demo/events/evt-wed-4?state=changes_due',
      },
      {
        title: 'Give the changes · overdue',
        what: 'The date passed, still not in a copy',
        href: '/demo/events/evt-wed-4?state=changes_overdue',
      },
      {
        title: 'Give the changes · at the start',
        what: 'Back after the date: due at the start',
        href: '/demo/events/evt-wed-4?state=changes_late',
      },
    ],
  },
  {
    page: 'A thank-you for your guests (sc-6476)',
    boards: [
      {
        title: 'A thank-you · Add',
        what: 'Finished: first on the Overview, with Add a thank-you',
        href: '/demo/events/evt-wed-4?state=finished',
      },
      {
        title: 'A thank-you · the field, empty',
        what: 'Add a thank-you opened, with its count',
        href: '/demo/events/evt-wed-4?state=thankYouAdding',
      },
      {
        title: 'A thank-you · the line',
        what: 'Signed with the hosts, and Edit thank-you',
        href: '/demo/events/evt-wed-4?state=thankYouLine',
      },
      {
        title: 'A thank-you · editing',
        what: 'The field holds the line; save it empty to remove it',
        href: '/demo/events/evt-wed-4?state=thankYouEditing',
      },
      {
        title: 'A thank-you · saving',
        what: 'Saving…, Cancel waits',
        href: '/demo/events/evt-wed-4?state=thankYouSaving',
      },
      {
        title: 'A thank-you · not saved',
        what: 'The text kept, Save goes again',
        href: '/demo/events/evt-wed-4?state=thankYouNotSaved',
      },
      {
        title: 'A thank-you · over 280',
        what: 'Save pressed: nothing sent, the limit named',
        href: '/demo/events/evt-wed-4?state=thankYouOver',
      },
      {
        title: 'A thank-you · 280 characters',
        what: 'The longest line, no scroll sideways',
        href: '/demo/events/evt-wed-4?state=thankYouLong',
      },
      {
        title: 'A thank-you · read only',
        what: 'Without the permission to end it: no Edit',
        href: '/demo/events/evt-wed-4?state=thankYouReadOnly',
      },
      {
        title: 'A thank-you · read only, no line',
        what: 'No card',
        href: '/demo/events/evt-wed-4?state=thankYouReadOnlyNone',
      },
      {
        title: 'End now? · with a thank-you',
        what: 'The optional field, filled',
        href: '/demo/events/evt-wed-4?state=endNowThankYou',
      },
      {
        title: 'End now? · 280 characters',
        what: 'The longest line',
        href: '/demo/events/evt-wed-4?state=endNowLong',
      },
      {
        title: 'End now? · over 280',
        what: 'Nothing sent, the limit named',
        href: '/demo/events/evt-wed-4?state=endNowOver',
      },
      {
        title: 'End now? · ending',
        what: 'Ending…, Keep it on waits',
        href: '/demo/events/evt-wed-4?state=endNowEnding',
      },
      {
        title: 'End now? · not ended',
        what: 'The thank-you kept',
        href: '/demo/events/evt-wed-4?state=endNowNotEnded',
      },
    ],
  },
  {
    page: 'People on an event',
    boards: [
      { title: 'People', what: 'One list, the role in a sheet', href: '/demo/people' },
      {
        title: 'People · read only',
        what: 'Ana, who can only read it',
        href: '/demo/people?state=readOnly',
      },
      {
        title: 'People · the lead',
        what: 'Priya leads, and changes it',
        href: '/demo/people?state=lead',
      },
      { title: 'People · nobody yet', what: 'A new event', href: '/demo/people?state=nobody' },
      {
        title: 'People · a role change fails',
        what: 'Saving…, then the role holds',
        href: '/demo/people?state=roleFails',
      },
      {
        title: 'People · Remove asked for a mobile number',
        what: 'Not joined, so the ask reads Keep them and Remove',
        href: '/demo/people?state=longMobileRemove',
      },
      {
        title: 'People · Remove asked for Kemi',
        what: 'Joined from outside, so the ask reads Keep Kemi',
        href: '/demo/people?state=joinedRemove',
      },
      {
        title: 'People · a mobile number’s role change fails',
        what: 'Pick a role offline: the line names +44 7700 900618 whole',
        href: '/demo/people?state=longMobileRoleFails',
      },
      {
        title: 'People · some added, one refused',
        what: 'Tick Kofi then Julien: Kofi goes in, Julien stays ticked',
        href: '/demo/people?state=addPartial',
      },
      {
        title: 'People · nobody left to add',
        what: 'Everyone in Ire Events is on it already',
        href: '/demo/people?state=everyoneOn',
      },
      {
        title: 'People · a long organisation name',
        what: 'Outside Fundação Comunitária…: at AX1 to AX5 the tag keeps every word whole',
        href: '/demo/people?state=longOrganisation',
      },
      {
        title: 'People · a one-word organisation name',
        what: 'A 50-letter name: at AX5 the tag draws at 12.5 pt and only that word breaks',
        href: '/demo/people?state=oneWordOrganisation',
      },
      {
        title: 'People · loading',
        what: 'Loading the people on this event',
        href: '/demo/people?state=loading',
      },
      {
        title: 'People · failed',
        what: 'Could not load, Try again',
        href: '/demo/people?state=failed',
      },
      {
        title: 'People card',
        what: 'On the Overview, after Guests: 5, Priya leads',
        href: '/demo/events/evt-wed-4',
      },
      {
        title: 'People card · you alone',
        what: '1 on this event, Lead · You',
        href: '/demo/events/evt-wed-4?people=one',
      },
      {
        title: 'People card · no Lead',
        what: '4 on this event, no second line',
        href: '/demo/events/evt-wed-4?people=noLead',
      },
      {
        title: 'People card · nobody yet',
        what: 'Nobody is on this event yet, still opens People',
        href: '/demo/events/evt-wed-4?people=nobody',
      },
      {
        title: 'People card · loading',
        what: 'The frame, the count held',
        href: '/demo/events/evt-wed-4?people=loading',
      },
      {
        title: 'People card · failed',
        what: 'Could not load, Try again',
        href: '/demo/events/evt-wed-4?people=failed',
      },
      {
        title: 'People card · read only',
        what: 'Ana sees the same card, People opens read only',
        href: '/demo/events/evt-wed-4?people=readOnly',
      },
      {
        title: 'People card · a long name',
        what: 'The Lead line wraps under the count, nothing cut',
        href: '/demo/events/evt-wed-4?people=long',
      },
    ],
  },
  {
    page: 'Door code',
    boards: DOOR_CODE_BOARDS.map(({ title, what, href }) => ({ title, what, href: href as Href })),
  },
  {
    page: 'An event’s link from another organisation · sc-80863',
    boards: LINK_BOARDS.map(({ title, what, href }) => ({ title, what, href: href as Href })),
  },
  {
    page: 'A link to an event’s Messages from another organisation · sc-133431',
    boards: AREA_LINK_BOARDS.map(({ title, what, href }) => ({ title, what, href: href as Href })),
  },
  {
    page: 'An event’s ‹ names the screen it goes back to · sc-83008 · phone and tablet portrait',
    boards: BEHIND_BOARDS.map(({ title, what, href }) => ({ title, what, href: href as Href })),
  },
  {
    page: 'Back on an event’s tabs leaves the event · sc-190507 · phone and tablet portrait and landscape',
    boards: TAB_ROOT_BOARDS.map(({ title, what, href }) => ({ title, what, href: href as Href })),
  },
  {
    page: 'An event held from outside, opened over another screen: ‹ above its Overview · sc-113614 · phone and tablet portrait',
    boards: HELD_BOARDS.map(({ title, what, href }) => ({ title, what, href: href as Href })),
  },
  {
    page: '38 · AI assistance · Assistant from every area of the sample wedding (sc-199588) · tablet landscape',
    boards: EVERY_AREA_BOARDS.map(({ title, what, href }) => ({
      title,
      what,
      href: href as Href,
    })),
  },
  {
    page: '38 · AI assistance · Assistant on the bare Overview of an event held from outside (sc-169463)',
    boards: HELD_ASSISTANT_BOARDS.map(({ title, what, href }) => ({
      title,
      what,
      href: href as Href,
    })),
  },
  {
    page: 'Events from outside · sc-68438',
    boards: OUTSIDE_BOARDS.map(({ title, what, href }) => ({ title, what, href: href as Href })),
  },
  {
    page: 'Budget · A Summary first',
    boards: BUDGET_BOARDS.map(({ title, what, href }) => ({ title, what, href: href as Href })),
  },
  {
    page: 'Reports · What it costs · sc-106 · tablet landscape',
    boards: COSTS_BOARDS.map(({ title, what, href }) => ({ title, what, href: href as Href })),
  },
  {
    page: 'Messages · B Conversations',
    boards: MESSAGES_BOARDS.filter(
      ({ state }) =>
        !isStopState(state) &&
        !isReasonState(state) &&
        !isSmsState(state) &&
        !isCannotTextState(state) &&
        !isBellState(state) &&
        !isToState(state) &&
        !isBeforeSentState(state) &&
        !isHeldSentState(state) &&
        !isSoirelyStopState(state),
    ).map(({ title, what, href }) => ({ title, what, href: href as Href })),
  },
  {
    page: 'A sent message whose notices wait for credits, and its way to the queue (sc-203693) · phone, tablet portrait and landscape',
    boards: MESSAGES_BOARDS.filter(({ state }) => isHeldSentState(state)).map(
      ({ title, what, href }) => ({ title, what, href: href as Href }),
    ),
  },
  {
    page: 'To, as the web’s Who gets it (sc-31556) · phone, tablet portrait and landscape',
    boards: MESSAGES_BOARDS.filter(({ state }) => isToState(state) || state === 'noManage').map(
      ({ title, what, href }) => ({ title, what, href: href as Href }),
    ),
  },
  {
    page: BELL_GROUP,
    boards: MESSAGES_BOARDS.filter(({ state }) => isBellState(state)).map(
      ({ title, what, href }) => ({ title, what, href: href as Href }),
    ),
  },
  {
    page: 'Who it reached: every reason, Try SMS instead (sc-3966)',
    boards: MESSAGES_BOARDS.filter(({ state }) => isReasonState(state)).map(
      ({ title, what, href }) => ({ title, what, href: href as Href }),
    ),
  },
  {
    page: 'SMS (sc-3946)',
    boards: MESSAGES_BOARDS.filter(({ state }) => isSmsState(state)).map(
      ({ title, what, href }) => ({ title, what, href: href as Href }),
    ),
  },
  {
    page: CANNOT_TEXT_GROUP,
    boards: MESSAGES_BOARDS.filter(({ state }) => isCannotTextState(state)).map(
      ({ title, what, href }) => ({ title, what, href: href as Href }),
    ),
  },
  {
    page: 'Automatic messages: Reminders to answer and Before you come (sc-3974) · phone, tablet portrait and landscape',
    boards: AUTO_BOARDS.map(({ title, what, href }) => ({ title, what, href: href as Href })),
  },
  {
    page: '190493 · App presentation uplift · The shared page pattern (sc-190494) · phone, tablet portrait and landscape',
    boards: PAGE_PATTERN_BOARDS.map(({ title, what, href }) => ({
      title,
      what,
      href: href as Href,
    })),
  },
  {
    page: '190493 · App presentation uplift · The event overview as a short home with three pages (sc-190512) · phone, tablet portrait and landscape',
    boards: OVERVIEW_HOME_BOARDS.map(({ title, what, href }) => ({
      title,
      what,
      href: href as Href,
    })),
  },
  {
    page: '190493 · App presentation uplift · Scan a code, the camera a stand-in (sc-190529) · phone, tablet portrait and landscape',
    boards: SCAN_CODE_BOARDS.map(({ title, what, href }) => ({
      title,
      what,
      href: href as Href,
    })),
  },
  {
    page: '190493 · App presentation uplift · The waiter’s Next on the day (sc-215994, sc-215996, sc-216001) · phone, tablet portrait and landscape',
    boards: WAITER_NEXT_BOARDS.map(({ title, what, href }) => ({
      title,
      what,
      href: href as Href,
    })),
  },
  {
    page: '190493 · App presentation uplift · A kitchen station on the day (sc-215995, sc-215997) · phone, tablet portrait and landscape',
    boards: KITCHEN_STATION_BOARDS.map(({ title, what, href }) => ({
      title,
      what,
      href: href as Href,
    })),
  },
  {
    page: '190493 · App presentation uplift · The floor lead’s service (sc-215998, sc-215999, sc-216000) · phone, tablet portrait and landscape',
    boards: SERVICE_LEAD_BOARDS.map(({ title, what, href }) => ({
      title,
      what,
      href: href as Href,
    })),
  },
  {
    page: '190493 · App presentation uplift · New event as its own screen (sc-190509) · phone, tablet portrait and landscape',
    boards: NEW_EVENT_BOARDS.map(({ title, what, href }) => ({
      title,
      what,
      href: href as Href,
    })),
  },
  {
    page: '190493 · App presentation uplift · The date picker (sc-221460) · phone either way up, tablet portrait and landscape',
    boards: DATE_PICKER_BOARDS.map(({ title, what, href }) => ({
      title,
      what,
      href: href as Href,
    })),
  },
  {
    page: '190493 · App presentation uplift · The Events list (sc-204075) · phone, tablet portrait and landscape',
    boards: EVENTS_HOME_BOARDS.map(({ title, what, href }) => ({
      title,
      what,
      href: href as Href,
    })),
  },
  {
    page: '190493 · App presentation uplift · Editing one part of an event (sc-190515) · phone, tablet portrait and landscape',
    boards: EDIT_PART_BOARDS.map(({ title, what, href }) => ({
      title,
      what,
      href: href as Href,
    })),
  },
  {
    page: '190493 · App presentation uplift · Today (sc-203809) · phone, tablet portrait and landscape',
    boards: TODAY_HOME_BOARDS.map(({ title, what, href }) => ({
      title,
      what,
      href: href as Href,
    })),
  },
  {
    page: '190493 · App presentation uplift · The event overview by stage (sc-190512) · phone, tablet portrait and landscape',
    boards: OVERVIEW_STAGES_BOARDS.map(({ title, what, href }) => ({
      title,
      what,
      href: href as Href,
    })),
  },
  {
    page: '190493 · App presentation uplift · The guest list (sc-190518) · phone, tablet portrait and landscape',
    boards: GUEST_LIST_BOARDS.map(({ title, what, href }) => ({
      title,
      what,
      href: href as Href,
    })),
  },
  {
    page: '190493 · App presentation uplift · A guest’s page (sc-190519) · phone, tablet portrait and landscape',
    boards: GUEST_PAGE_BOARDS.map(({ title, what, href }) => ({
      title,
      what,
      href: href as Href,
    })),
  },
  {
    page: '190493 · App presentation uplift · Edit guest: offline, and changed by someone else (sc-202184) · phone, tablet portrait and landscape',
    boards: EDIT_GUEST_BOARDS.map(({ title, what, href }) => ({
      title,
      what,
      href: href as Href,
    })),
  },
  {
    page: '190493 · App presentation uplift · Adding guests from contacts or a pasted list (sc-190517) · phone, tablet portrait and landscape',
    boards: ADDING_GUESTS_BOARDS.map(({ title, what, href }) => ({
      title,
      what,
      href: href as Href,
    })),
  },
  {
    page: '190493 · App presentation uplift · Write to guests (sc-190522) · phone, tablet portrait and landscape',
    boards: WRITE_BOARDS.map(({ title, what, href }) => ({
      title,
      what,
      href: href as Href,
    })),
  },
  {
    page: '190493 · App presentation uplift · Automatic messages (sc-190521) · phone, tablet portrait and landscape',
    boards: AUTOMATIC_BOARDS.map(({ title, what, href }) => ({
      title,
      what,
      href: href as Href,
    })),
  },
  {
    page: '190493 · App presentation uplift · Seating (sc-190527) and the room size presets (sc-190528) · phone',
    boards: SEATING_ROOM_BOARDS.map(({ title, what, href }) => ({
      title,
      what,
      href: href as Href,
    })),
  },
  {
    page: '190493 · App presentation uplift · Seating (sc-190524) and the room size presets (sc-190528) · tablet portrait and landscape',
    boards: SEATING_PAD_BOARDS.map(({ title, what, href }) => ({
      title,
      what,
      href: href as Href,
    })),
  },
  {
    page: '190493 · App presentation uplift · A cover photo framed in its editor (sc-190510) · phone, tablet portrait and landscape',
    boards: COVER_EDITOR_BOARDS.map(({ title, what, href }) => ({
      title,
      what,
      href: href as Href,
    })),
  },
  {
    page: '190493 · App presentation uplift · A colour as the event’s cover (sc-190511) · phone, tablet portrait and landscape',
    boards: COVER_CHOICE_BOARDS.map(({ title, what, href }) => ({
      title,
      what,
      href: href as Href,
    })),
  },
  {
    page: 'Automatic messages with the copy cut: one line each, the rest in an info tip (sc-190495) · phone, tablet portrait and landscape',
    boards: COPY_CUT_BOARDS.map(({ title, what, href }) => ({ title, what, href: href as Href })),
  },
  {
    page: 'Before you come: who it reached (sc-4329) · phone, tablet portrait and landscape',
    boards: MESSAGES_BOARDS.filter(({ state }) => isBeforeSentState(state)).map(
      ({ title, what, href }) => ({ title, what, href: href as Href }),
    ),
  },
  {
    page: '190493 · App presentation uplift · Add guest (sc-190516) · phone, tablet portrait and landscape',
    boards: ADD_GUEST_BOARDS.map(({ title, what, href }) => ({
      title,
      what,
      href: href as Href,
    })),
  },
  {
    page: 'One shared repeating list: Hosted by and Companions (sc-190504) · phone, tablet portrait and landscape',
    boards: REPEATING_LIST_BOARDS.map(({ title, what, href }) => ({
      title,
      what,
      href: href as Href,
    })),
  },
  {
    page: 'Your organisation’s bar names the step, Sign out at its right (sc-190530) · phone, tablet portrait and landscape',
    boards: ORGANISATION_BAR_BOARDS.map(({ title, what, href }) => ({
      title,
      what,
      href: href as Href,
    })),
  },
  {
    page: 'Top bar, tab bar and iPad tab row: spacing, backdrop, highlight and scroll cue (sc-190505) · phone and iPad upright',
    boards: BARS_AND_TABS_BOARDS.map(({ title, what, href }) => ({
      title,
      what,
      href: href as Href,
    })),
  },
  {
    page: 'Shared sheet: opens at the current choice, pins its head, takes the caret (sc-190499) · phone, tablet portrait and landscape',
    boards: SHARED_SHEET_BOARDS.map(({ title, what, href }) => ({
      title,
      what,
      href: href as Href,
    })),
  },
  {
    page: 'Growing text fields centre one line (sc-190498) · phone, tablet portrait and landscape',
    boards: GROWING_FIELD_BOARDS.map(({ title, what, href }) => ({
      title,
      what,
      href: href as Href,
    })),
  },
  {
    page: 'A change note’s delivery marks beside their words when they wrap (sc-189078)',
    boards: CHANGE_NOTE_MARKS_BOARDS.map(({ title, what, href }) => ({
      title,
      what,
      href: href as Href,
    })),
  },
  {
    page: 'A guest conversation at the largest text sizes (sc-191235)',
    boards: CONVERSATION_TEXT_SIZE_BOARDS.map(({ title, what, href }) => ({
      title,
      what,
      href: href as Href,
    })),
  },
  {
    page: 'Messages at the largest text sizes: every guest’s row in reach (sc-193351)',
    boards: MESSAGES_TEXT_SIZE_BOARDS.map(({ title, what, href }) => ({
      title,
      what,
      href: href as Href,
    })),
  },
  {
    page: 'The last Messages rows clear of the composer and the tab bar (sc-196444)',
    boards: MESSAGES_LAST_ROWS_BOARDS.map(({ title, what, href }) => ({
      title,
      what,
      href: href as Href,
    })),
  },
  {
    page: 'The Messages tab’s count at the largest text size (sc-195847)',
    boards: MESSAGES_BADGE_SIZE_BOARDS.map(({ title, what, href }) => ({
      title,
      what,
      href: href as Href,
    })),
  },
  {
    page: 'Stop writing from their page (sc-3978)',
    boards: MESSAGES_BOARDS.filter(({ state }) => isStopState(state)).map(
      ({ title, what, href }) => ({ title, what, href: href as Href }),
    ),
  },
  {
    page: 'Messages stopped by Soirely (sc-156159)',
    boards: [
      ...MESSAGES_BOARDS.filter(({ state }) => isSoirelyStopState(state)),
      {
        title: 'Make live · Send invitations, messages stopped by Soirely',
        what: 'Messages are stopped in the offer; Send them refuses and the guests stay not yet invited',
        href: '/demo/events/evt-draft-4?state=makeLiveOfferMessagesStopped',
      },
      ...STAFF_STOP_BOARDS,
      ...BRIEFING_STOP_BOARDS,
    ].map(({ title, what, href }) => ({ title, what, href: href as Href })),
  },
  {
    page: 'Share tables with guests (sc-209020) · Overview and Seating, phone, tablet portrait and landscape',
    boards: SHARE_BOARDS.map(({ title, what, href }) => ({ title, what, href: href as Href })),
  },
  {
    page: 'Seating · A The room',
    boards: SEATING_BOARDS.map(({ title, what, href }) => ({ title, what, href: href as Href })),
  },
  {
    page: 'Run of show · the night (sc-3895) · phone, tablet portrait and landscape',
    boards: NIGHT_BOARDS.map(({ title, what, href }) => ({ title, what, href: href as Href })),
  },
  {
    page: 'Run of show · the lock-screen card (sc-66580) · iPhone, iPad and Android, and Event day',
    boards: LOCK_CARD_BOARDS.map(({ title, what, href }) => ({ title, what, href: href as Href })),
  },
  {
    page: 'Run of show · the run view (sc-1404) · phone, tablet portrait and landscape',
    boards: [...RUN_BOARDS, ...RUN_READ_BOARDS].map(({ title, what, href }) => ({
      title,
      what,
      href: href as Href,
    })),
  },
  {
    page: 'Overview · All dates (sc-129079) · phone, tablet portrait and landscape',
    boards: [
      {
        title: 'All dates · live, 20:40',
        what: 'Pushed inside the event’s frame: Back to event above the title, as the night',
        href: '/demo/all-dates?state=liveOneDay' as Href,
      },
      {
        title: 'All dates · live, 21:15',
        what: 'Next up on Run of show begins, the rows before it passed',
        href: '/demo/all-dates?state=liveOneDaySpeeches' as Href,
      },
    ],
  },
  {
    page: 'Staffing · the event’s Staff, its roster in the app (sc-77903) · phone, tablet portrait and landscape',
    boards: STAFF_ROSTER_BOARDS.map(({ title, what, href }) => ({
      title,
      what,
      href: href as Href,
    })),
  },
  {
    page: 'Staffing · on a phone, the event controls stay fixed and the Staff title scrolls with the roster (sc-198028) · phone, tablet portrait and landscape',
    boards: STAFF_TOP_BOARDS.map(({ title, what, href }) => ({
      title,
      what,
      href: href as Href,
    })),
  },
  {
    page: 'Staffing · the briefing above the roster, house rules and everyone’s shift (sc-3917, on a phone sc-138190) · phone, tablet portrait and landscape',
    boards: BRIEFING_BOARDS.map(({ title, what, href }) => ({
      title,
      what,
      href: href as Href,
    })),
  },
  {
    page: 'Staffing · the reminder the day before and each person’s shift notices, on the Staff page (sc-4333) · phone, tablet portrait and landscape',
    boards: SHIFT_NOTICE_BOARDS.map(({ title, what, href }) => ({
      title,
      what,
      href: href as Href,
    })),
  },
  {
    page: 'Staffing · ShiftMessages-Phone, the change and reminder messages as a person on the staff gets them (sc-4333) · phone',
    boards: SHIFT_MESSAGE_BOARDS.map(({ title, what, href }) => ({
      title,
      what,
      href: href as Href,
    })),
  },
  {
    page: 'Staffing · the end-of-shift reminder, by push on iOS and Android and by SMS, to a person still clocked in (sc-12923) · phone',
    boards: END_OF_SHIFT_MESSAGE_BOARDS.map(({ title, what, href }) => ({
      title,
      what,
      href: href as Href,
    })),
  },
  {
    page: 'Staffing · one person’s own link, Share link first (sc-3912, sc-77903) · phone, tablet portrait and landscape',
    boards: [...STAFF_LINK_BOARDS, ...STAFF_TEXT_BOARDS].map(({ title, what, href, state }) => ({
      title,
      what,
      href: href as Href,
      testID: `demo.board.staff-link.${state}`,
    })),
  },
  {
    page: 'Staffing · clocking in and out, the clock card on a person’s own shift (sc-234) · phone (also the phone browser), tablet portrait and landscape',
    boards: SHIFT_CLOCK_BOARDS.map(({ title, what, href }) => ({
      title,
      what,
      href: href as Href,
    })),
  },
  {
    page: 'Staffing · the event’s hours, actual times and corrections (sc-234) · phone, tablet portrait and landscape',
    boards: STAFF_HOURS_BOARDS.map(({ title, what, href }) => ({
      title,
      what,
      href: href as Href,
    })),
  },
  {
    page: 'Staffing · Hours and Correct times, as the event’s forms are drawn (sc-190515) · phone, tablet portrait and landscape',
    boards: CORRECT_TIMES_BOARDS.map(({ title, what, href }) => ({
      title,
      what,
      href: href as Href,
    })),
  },
  {
    page: 'Staffing · Correct times, checking a save whose reply was lost (sc-203599) · phone, tablet portrait and landscape',
    boards: HOURS_RECOVERY_BOARDS.map(({ title, what, href }) => ({
      title,
      what,
      href: href as Href,
    })),
  },
  {
    page: 'Staffing · Who’s here, the floor lead’s live list, the door and Cover (sc-3918) · phone, tablet portrait and landscape',
    boards: WHOS_HERE_BOARDS.map(({ title, what, href }) => ({
      title,
      what,
      href: href as Href,
    })),
  },
  {
    page: 'Staffing · a staff member’s whole night on one page (sc-3915) · phone, tablet portrait and landscape',
    boards: MY_NIGHT_BOARDS.map(({ title, what, href }) => ({ title, what, href: href as Href })),
  },
  {
    page: 'Staffing · a person says from the reminder they can’t make their shift (sc-112423) · phone, tablet portrait and landscape',
    boards: CANT_BOARDS.map(({ title, what, href }) => ({ title, what, href: href as Href })),
  },
  {
    page: 'Service · the pass’s print controls, a ticket per table (sc-4018), superseded on 29 Nov 2026 by the Kitchen station Pass’s · tablet landscape',
    boards: PASS_BOARDS.map(({ title, what, href }) => ({ title, what, href: href as Href })),
  },
  {
    page: 'Service · the section’s queue (sc-36033) · phone, tablet portrait and landscape',
    boards: QUEUE_BOARDS.map(({ title, what, href }) => ({ title, what, href: href as Href })),
  },
  {
    page: 'Service · the waiter’s Next follows the queue (sc-36033) · phone',
    boards: NEXT_BOARDS.map(({ title, what, href }) => ({ title, what, href: href as Href })),
  },
  {
    page: 'Service · Team, the floor lead moves someone (sc-36034) · phone and tablet landscape',
    boards: TEAM_BOARDS.map(({ title, what, href }) => ({ title, what, href: href as Href })),
  },
  {
    page: 'Service · the moved person’s own screen (sc-36034) · phone',
    boards: MOVED_BOARDS.map(({ title, what, href }) => ({ title, what, href: href as Href })),
  },
  {
    page: 'Service · How it’s going (sc-34107) · phone from 320 px',
    boards: SERVICE_BOARDS.map(({ title, what, href }) => ({ title, what, href: href as Href })),
  },
  {
    page: 'Service · ‹ Aperçu above the Service title, in French at the default and the largest Font size (sc-210803) · Android phone',
    boards: SERVICE_BACK_BOARDS.map(({ title, what, href }) => ({
      title,
      what,
      href: href as Href,
    })),
  },
  {
    page: 'Service · the waiter’s Next, a tray the lead paused or gave (sc-34107) · phone',
    boards: SERVICE_NEXT_BOARDS.map(({ title, what, href }) => ({
      title,
      what,
      href: href as Href,
    })),
  },
  {
    page: 'Service · Floor, every table and what each one needs (sc-4021) · phone, tablet portrait and landscape',
    boards: FLOOR_BOARDS.map(({ title, what, href }) => ({ title, what, href: href as Href })),
  },
  {
    page: 'Service · guest requests from the table (sc-4023) · phone, tablet portrait and landscape',
    boards: REQUEST_BOARDS.map(({ title, what, href }) => ({ title, what, href: href as Href })),
  },
  {
    page: 'Menu and dietary · the event’s Menu and its picks (sc-3914) · phone, tablet portrait and landscape',
    boards: MENU_PICKS_BOARDS.map(({ title, what, href }) => ({ title, what, href: href as Href })),
  },
  {
    page: 'Give the kitchen final numbers from the app (sc-209019) · Overview, Menu and Kitchen sheet, phone, tablet portrait and landscape',
    boards: KITCHEN_SHEET_BOARDS.map(({ title, what, href }) => ({
      title,
      what,
      href: href as Href,
    })),
  },
  {
    page: 'Service · Kitchen station, the tray model (sc-4015) · tablet landscape, tablet portrait and phone',
    boards: STATION_BOARDS.map(({ title, what, href }) => ({ title, what, href: href as Href })),
  },
  {
    page: 'Service · Kitchen station · Pass, printing: a ticket is a tray (sc-4018) · tablet landscape, tablet portrait and phone',
    boards: PRINT_BOARDS.map(({ title, what, href }) => ({ title, what, href: href as Href })),
  },
  {
    page: 'Service · the way in to Kitchen station, from Overview and Your night (sc-95382), and a service level’s Overview (sc-96279) · phone, tablet portrait and landscape',
    boards: KITCHEN_WAY_IN_BOARDS.map(({ title, what, href }) => ({
      title,
      what,
      href: href as Href,
    })),
  },
  {
    page: 'Service · the way in to Floor, from Overview and Your night (sc-98893); Open Floor is on Your night’s section states above · phone, tablet portrait and landscape',
    boards: FLOOR_WAY_IN_BOARDS.map(({ title, what, href }) => ({
      title,
      what,
      href: href as Href,
    })),
  },
  {
    page: 'Service · the whole room as a plan or a list (sc-4026) · tablet landscape',
    boards: ROOM_BOARDS.map(({ title, what, href }) => ({ title, what, href: href as Href })),
  },
  {
    page: 'Service · starting service and firing each course (sc-4009) · phone from 320 px and tablet landscape',
    boards: FIRE_BOARDS.map(({ title, what, href }) => ({ title, what, href: href as Href })),
  },
  {
    page: 'How service went · each course’s waits, what ran out and what guests asked for (sc-4029) · phone from 320 px, tablet portrait and landscape',
    boards: HSW_BOARDS.map(({ title, what, href }) => ({ title, what, href: href as Href })),
  },
  {
    page: 'How service went · its row on Overview once service has ended (sc-4029)',
    boards: WENT_ROW_BOARDS.map(({ title, what, href }) => ({ title, what, href: href as Href })),
  },
  {
    page: 'Service · Next, the waiter’s tray from start to table (sc-1361) · phone from 320 px, tablet portrait and landscape',
    boards: NEXT_TRAY_BOARDS.map(({ title, what, href }) => ({ title, what, href: href as Href })),
  },
  {
    page: 'Service · Next and Floor at the accessibility text sizes: the Undo line docked above the tabs, the tabs whole (sc-126439) · phone, tablet portrait and landscape',
    boards: UNDO_DOCK_BOARDS.map(({ title, what, href }) => ({ title, what, href: href as Href })),
  },
  {
    page: 'Service · the Service title and a table’s seats at the accessibility text sizes, every word whole (sc-135108) · phone, tablet portrait and landscape',
    boards: WHOLE_WORDS_BOARDS.map(({ title, what, href }) => ({
      title,
      what,
      href: href as Href,
    })),
  },
  {
    page: 'Service · a table’s Flagged guests and its flag lines at the accessibility text sizes, every word whole (sc-136118, sc-142320) · phone, tablet portrait and landscape',
    boards: FLAGGED_WORDS_BOARDS.map(({ title, what, href }) => ({
      title,
      what,
      href: href as Href,
    })),
  },
  {
    page: 'Service · a table’s Requests at the accessibility text sizes: the heading, its count and Add request whole (sc-137720) · phone, tablet portrait and landscape',
    boards: REQUESTS_WORDS_BOARDS.map(({ title, what, href }) => ({
      title,
      what,
      href: href as Href,
    })),
  },
  {
    page: 'Service · the waiter’s tray when an item runs out (sc-59384) · phone, tablet portrait and landscape',
    boards: RUN_OUT_TRAY_BOARDS.map(({ title, what, href }) => ({
      title,
      what,
      href: href as Href,
    })),
  },
  {
    page: 'Service · the waiter asks at the table when an item runs out (sc-59426) · phone, tablet portrait and landscape',
    boards: ASK_AT_TABLE_BOARDS.map(({ title, what, href }) => ({
      title,
      what,
      href: href as Href,
    })),
  },
  {
    page: 'Guests · A Summary first',
    boards: GUESTS_BOARDS.map(({ title, what, href }) => ({ title, what, href: href as Href })),
  },
  ...CALENDAR_BOARDS.map(({ page, boards }) => ({
    page,
    boards: boards.map(({ title, what, href }) => ({ title, what, href: href as Href })),
  })),
  {
    page: 'Sign-in',
    boards: [
      { title: 'Welcome', what: 'The app opens here signed out', href: '/demo/welcome' },
      {
        title: 'Welcome · signed out',
        what: 'After a session ends',
        href: '/demo/welcome?notice=signedOut',
      },
      {
        title: 'Welcome · signed out by a rule',
        what: 'Ire Events signs people out after 30 days',
        href: '/demo/welcome?notice=byRule',
      },
      {
        title: 'Welcome · Language sheet',
        what: 'At the size set on the device: the title whole, Done beside it or under it',
        href: '/demo/welcome?state=language',
      },
      {
        title: 'Welcome · Language sheet in French',
        what: 'Langue and Terminé; from the eighth step the line opens the list',
        href: '/demo/welcome?state=languageFr',
      },
      {
        title: 'Welcome · Language sheet, Terminé under the title',
        what: 'The rule’s second row, shown whatever the row measures',
        href: '/demo/welcome?state=languageFrUnder',
      },
      {
        title: 'Welcome · Language sheet, the line goes on a turn',
        what: 'A tablet with TalkBack on the line: turned, its focus goes to the heading',
        href: '/demo/welcome?state=languageLineGoes',
      },
      {
        title: 'Welcome · Terms pressed',
        what: 'Under the last button; names what the in-app browser opens',
        href: '/demo/legal-link?doc=terms',
      },
      {
        title: 'Sign in with email',
        what: 'The checks, and the refused shake',
        href: '/demo/welcome?signIn=email',
      },
      {
        title: 'Sign in · that sign-in timed out',
        what: 'A two-factor sign-in ran out, email kept',
        href: '/demo/welcome?signIn=timedOut',
      },
      ...GOOGLE_BOARDS,
    ],
  },
  {
    page: 'Onboarding · sign-up closed (sc-202137)',
    boards: [
      {
        title: 'Welcome · sign-up closed',
        what: 'Create an account, Apple or Google with no account: the closed screen',
        href: '/demo/welcome?signUp=closed',
      },
      {
        title: 'A join link · sign-up closed',
        what: 'The same screen, from Ask to join Ire Events',
        href: '/demo/join?state=closed',
      },
      {
        title: 'Create an account · refused as closed',
        what: 'The form was already open: Create account opens the closed screen in its place',
        href: '/demo/create?state=closed',
      },
      {
        title: 'Sign-up closed',
        what: 'The support address and Sign in, in the app’s language',
        href: '/demo/sign-up-closed',
      },
      {
        title: 'Sign-up closed · French',
        what: 'The longest words, on the same screen',
        href: '/demo/sign-up-closed?lang=fr',
      },
      {
        title: 'Sign-up closed · Spanish',
        what: 'The same screen, in Spanish',
        href: '/demo/sign-up-closed?lang=es',
      },
      {
        title: 'Sign-up closed · Portuguese',
        what: 'The same screen, in Portuguese',
        href: '/demo/sign-up-closed?lang=pt',
      },
    ],
  },
  {
    page: 'Onboarding · a new account',
    boards: [
      {
        title: 'Create an account',
        what: 'Name, email and password, then the codes',
        href: '/demo/create',
      },
      {
        title: 'Create an account · invited',
        what: 'An invitation is waiting',
        href: '/demo/create?after=invited',
      },
      {
        title: 'The sign-up runs out',
        what: 'The code, or Send a new code, goes back',
        href: '/demo/email-code?state=runOut',
      },
      {
        title: 'Create an account · timed out',
        what: 'Name and email kept, not the password',
        href: '/demo/create?state=timedOut',
      },
      {
        title: 'Create an account · timed out, opened again',
        what: 'Only the email kept',
        href: '/demo/create?state=timedOutReopened',
      },
      { title: 'Apple, the first time', what: 'Apple didn’t share the name', href: '/demo/apple' },
      {
        title: 'Google, the first time',
        what: 'Two steps',
        href: '/demo/organisation?via=google',
      },
      {
        title: 'Your organisation · no country',
        what: 'The device names none: Choose a country.',
        href: '/demo/organisation?region=none',
      },
      {
        title: 'Your organisation · managed, nothing to join',
        what: 'The banner where the fields were; Continue, no organisation',
        href: '/demo/organisation?state=managed',
      },
      {
        title: 'Your organisation · managed, Ire Events listed',
        what: 'Ask to join, and the banner for Start my own',
        href: '/demo/organisation?state=managedOffer',
      },
      {
        title: 'Your mobile number · no code',
        what: 'The device names none: Choose a country.',
        href: '/demo/mobile?region=none',
      },
      {
        title: 'Your mobile number · we can’t text it',
        what: 'A US number refused: Carry on without it',
        href: '/demo/mobile?state=detailsNoText',
      },
      {
        title: 'Mobile code · WhatsApp only',
        what: 'No Text it to me instead',
        href: '/demo/phone-code?state=codeWhatsAppOnly',
      },
      {
        title: 'Mobile code · WhatsApp fails after 3 s',
        what: 'And again after each new code',
        href: '/demo/phone-code?state=codeWhatsAppFails',
      },
      {
        title: 'Mobile code · WhatsApp did not deliver',
        what: 'And we can’t text the number',
        href: '/demo/phone-code?state=codeWhatsAppFailed',
      },
      {
        title: 'Mobile code · texts close while it is open',
        what: 'Press Text it to me instead',
        href: '/demo/phone-code?state=codeTextCloses',
      },
      {
        title: 'Mobile code · a text refused',
        what: 'Text it to me instead has gone',
        href: '/demo/phone-code?state=codeTextRefused',
      },
      {
        title: 'Mobile code · a new code refused',
        what: 'After a text; the last code still works',
        href: '/demo/phone-code?state=codeResendRefused',
      },
      {
        title: 'Mobile code · a Canadian number',
        what: '+1 as well, and texted as usual',
        href: '/demo/phone-code?state=codeCanada',
      },
      { title: 'Join link · signed out', what: 'The same choices as welcome', href: '/demo/join' },
      {
        title: 'Join link · signed in',
        what: 'A message of up to 500 characters',
        href: '/demo/join-message',
      },
      {
        title: 'Join link · a short message',
        what: 'Folake introduces herself from the London team',
        href: '/demo/join-message?message=short',
      },
      {
        title: 'Join link · a long message',
        what: 'Longer than its box: it scrolls inside, under its label',
        href: '/demo/join-message?message=long',
      },
      {
        title: 'Join link · 40 short lines',
        what: 'One word a line: the label stays clear',
        href: '/demo/join-message?message=lines',
      },
      {
        title: 'Join link · past 500',
        what: '501 letters, keys up: Ask to join refuses above them',
        href: '/demo/join-message?message=over',
      },
      {
        title: 'Join link · past 500, French',
        what: 'The longest refusal, for the iPhone SE',
        href: '/demo/join-message?message=over&lang=fr',
      },
    ],
  },
  {
    page: 'Onboarding · two-factor',
    boards: [
      { title: 'Enter your code', what: 'The authenticator’s code', href: '/demo/two-factor' },
      {
        title: 'Use your passkey',
        what: 'The sheet over the waiting state',
        href: '/demo/passkey',
      },
      {
        title: 'Use your passkey · sheet cancelled',
        what: 'Back to waiting, no error',
        href: '/demo/passkey?sheet=closed',
      },
      {
        title: 'Use your passkey · refused',
        what: 'The server refused it',
        href: '/demo/passkey?refused=1',
      },
      {
        title: 'Use your passkey · passkeys only',
        what: 'A code instead is a recovery code',
        href: '/demo/passkey?only=1',
      },
      {
        title: 'Use your passkey · from sign-in',
        what: 'The password, then the passkey',
        href: '/demo/sign-in?after=passkey',
      },
      {
        title: 'Reset · use your passkey',
        what: 'The reset link’s code step',
        href: '/demo/passkey?step=reset',
      },
      {
        title: 'Enter a recovery code',
        what: 'The dash goes in by itself',
        href: '/demo/recovery',
      },
      { title: 'Lost the authenticator', what: 'Email and text', href: '/demo/lost' },
      {
        title: 'Lost the authenticator · email only',
        what: 'No verified mobile',
        href: '/demo/lost?emailOnly=1',
      },
      {
        title: 'Lost the authenticator · sending the code',
        what: 'Email only, held sending',
        href: '/demo/lost?emailOnly=1&state=sending',
      },
      {
        title: 'Enter the code · expired',
        what: 'Email only, one code',
        href: '/demo/lost-codes?emailOnly=1&state=expired',
      },
      {
        title: 'Enter the code · too many wrong tries',
        what: 'Email only, one code',
        href: '/demo/lost-codes?emailOnly=1&state=exhausted',
      },
      {
        title: 'Enter both codes · expired',
        what: 'With a verified mobile, as today',
        href: '/demo/lost-codes?state=expired',
      },
      {
        title: 'Enter both codes · too many wrong tries',
        what: 'With a verified mobile, as today',
        href: '/demo/lost-codes?state=exhausted',
      },
      {
        title: 'Waiting for Ire Events',
        what: 'Answer it from the demo',
        href: '/demo/waiting',
      },
      {
        title: 'Waiting · cancel your request?',
        what: 'Cancel the request asks first',
        href: '/demo/waiting?state=cancel',
      },
      {
        title: 'Waiting · not cancelled',
        what: 'Soirely could not be reached',
        href: '/demo/waiting?state=notCancelled',
      },
      {
        title: 'Waiting · nobody left to confirm',
        what: 'The approvers left; Email Soirely support',
        href: '/demo/waiting?state=nobody',
      },
      { title: 'Two-factor is off', what: 'Confirmed', href: '/demo/ending?kind=approved' },
      { title: 'Turned down', what: 'An ending', href: '/demo/ending?kind=turnedDown' },
      { title: 'Ended', what: 'Nobody answered in 7 days', href: '/demo/ending?kind=ended' },
      { title: 'Cancelled', what: 'An ending', href: '/demo/ending?kind=cancelled' },
      { title: 'Replaced', what: 'A newer request', href: '/demo/ending?kind=replaced' },
      {
        title: 'Nobody can confirm',
        what: 'Contact Soirely support, on opening: no reference',
        href: '/demo/ending?kind=nobody',
      },
      {
        title: 'Nobody can confirm · send refused',
        what: 'Reference A1B2-C3D4, Copy reference',
        href: '/demo/ending?kind=nobody&refused=send',
      },
      {
        title: 'Nobody can confirm · ask refused',
        what: 'Reference A1B2-C3D4, Copy reference',
        href: '/demo/ending?kind=nobody&refused=ask',
      },
      {
        title: 'Nobody can confirm · refused, no id',
        what: 'No reference line',
        href: '/demo/ending?kind=nobody&refused=send&reference=none',
      },
      {
        title: 'Set up two-factor again',
        what: 'After getting back in',
        href: '/demo/tfa-again',
      },
    ],
  },
  {
    page: 'Onboarding · the password',
    boards: [
      { title: 'Reset your password', what: 'Carries the email', href: '/demo/reset' },
      {
        title: 'Set a new password',
        what: 'From the link in the email',
        href: '/demo/new-password',
      },
      { title: 'This link has expired', what: 'One button', href: '/demo/link-expired' },
      {
        title: 'That did not work',
        what: 'Reading the link failed: Try again reads it again',
        href: '/demo/read-failed',
      },
    ],
  },
  {
    page: 'Onboarding · no connection',
    boards: [
      {
        title: 'Cannot reach Soirely · signed out',
        what: 'On the brand',
        href: '/demo/unreachable',
      },
      {
        title: 'Cannot reach Soirely · signed in',
        what: 'Says you still are',
        href: '/demo/unreachable?signedIn=1',
      },
    ],
  },
];

const VALUES = [
  ['Email', SAMPLE.email],
  ['Password', SAMPLE.password],
  ['Codes we send', SAMPLE.code],
  ['Authenticator', SAMPLE.authenticator],
  ['Recovery code', SAMPLE.recovery],
] as const;

function leaveDemo(): void {
  if (router.canGoBack()) router.back();
  else router.replace('/');
}

const NONE_FOUND = 'No demo has all of those words. Try its name or its story number.';

export default function DemoHome() {
  const [typed, setTyped] = useState('');
  const found = findDemos(PAGES, typed);
  useReadOut(found.length === 0 ? NONE_FOUND : null, { afterTyping: typed });

  return (
    <DemoScreen nav={<NavBar left="close" onLeft={leaveDemo} />}>
      <Heading
        title="Design demo"
        intro="Each board from the design, working on sample data. Nothing here reaches the API."
      />
      <View style={styles.find}>
        <SearchField
          typed={typed}
          off={false}
          width={null}
          onTyped={setTyped}
          onSearch={() => putKeysAway()}
          onClear={() => setTyped('')}
          label="Find a demo"
          testID="demo.find"
        />
      </View>
      {found.length === 0 && (
        <Text size={tokens.typeBody.size} style={styles.secondary}>
          {NONE_FOUND}
        </Text>
      )}
      <View style={styles.panel}>
        {VALUES.map(([name, value]) => (
          <View key={name} style={styles.value}>
            <Text size={tokens.typeBody.size} style={styles.secondary}>
              {name}
            </Text>
            <Text
              size={tokens.typeBody.size}
              weight="semibold"
              selectable
              style={styles.sampleValue}
            >
              {value}
            </Text>
          </View>
        ))}
        <Text size={tokens.typeSmall.size} style={styles.secondary}>
          Anything else is refused, so the errors can be tried.
        </Text>
      </View>
      {found.map(({ page, boards }) => (
        <View key={page} style={styles.page}>
          <Text
            size={tokens.typeSmall.size}
            weight="semibold"
            accessibilityRole="header"
            style={styles.secondary}
          >
            {page.toUpperCase()}
          </Text>
          <View style={styles.list}>
            {boards.map((board, index) => (
              <Pressable
                key={JSON.stringify([board.title, board.href])}
                style={({ pressed }) => [
                  styles.row,
                  index > 0 && styles.divided,
                  pressed && styles.pressed,
                ]}
                onPress={() => router.push(board.href)}
                accessibilityRole="button"
                accessibilityLabel={`${board.title}. ${board.what}`}
                testID={board.testID ?? `demo.board.${board.title}`}
              >
                <View style={styles.words}>
                  <Text size={tokens.typeRowTitle.size} weight="semibold" accessible={false}>
                    {board.title}
                  </Text>
                  <Text size={tokens.typeSmall.size} style={styles.secondary} accessible={false}>
                    {board.what}
                  </Text>
                </View>
                <Svg
                  width={14}
                  height={14}
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke={tokens.colorInkSecondary}
                  strokeWidth={2.4}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <Path d="m9 6 6 6-6 6" />
                </Svg>
              </Pressable>
            ))}
          </View>
        </View>
      ))}
    </DemoScreen>
  );
}

const styles = StyleSheet.create({
  find: { marginTop: tokens.space3xl, marginBottom: tokens.spaceSm, flexDirection: 'row' },
  panel: {
    marginTop: tokens.space3xl,
    padding: tokens.spaceXl,
    gap: tokens.spaceSm,
    borderWidth: 1,
    borderColor: tokens.colorBorder,
    borderRadius: tokens.radiusInset,
    backgroundColor: tokens.colorCard,
  },
  value: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    gap: tokens.spaceSm,
  },
  secondary: { color: tokens.colorInkSecondary },
  sampleValue: { fontVariant: ['tabular-nums'], letterSpacing: tokens.typeBody.size * 0.04 },
  page: { marginTop: tokens.space4xl, gap: tokens.spaceSm },
  list: {
    borderWidth: 1,
    borderColor: tokens.colorBorder,
    borderRadius: tokens.radiusInset,
    backgroundColor: tokens.colorCard,
    overflow: 'hidden',
  },
  row: {
    minHeight: tokens.sizeListRow,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceLg,
    paddingHorizontal: tokens.spaceXl,
    paddingVertical: tokens.spaceMd,
  },
  divided: { borderTopWidth: 1, borderTopColor: tokens.colorInsetBorder },
  pressed: { backgroundColor: tokens.colorInset },
  words: { flex: 1, gap: 2 },
});

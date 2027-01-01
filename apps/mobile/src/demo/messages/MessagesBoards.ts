import { MESSAGES_STATES, type MessagesState } from './MessagesModel.ts';
import { SAMPLE_EVENT_ID } from './MessagesSample.ts';
import { CANNOT_TEXT_BOARDS } from './CannotText.ts';
import { BELL_BOARDS } from './BellStates.ts';
import { BEFORE_SENT_BOARDS } from './BeforeSent.ts';
import { HELD_SENT_BOARDS } from './HeldSent.ts';
import { CREDITS_BOARDS } from './CreditsWarning.ts';
import { CANCELLED_AWAY_BOARDS, FOLLOW_UP_ON_REACHED_BOARD } from './CancelledAway.ts';
import { UNSURE_SEND_BOARDS } from './UnsureSend.ts';
import { UNSURE_FOLLOW_BOARDS } from './UnsureFollow.ts';
import { SLOW_COUNTDOWN_BOARDS } from './SlowCountdown.ts';
import { UNSURE_SCHEDULE_BOARDS } from './UnsureSchedule.ts';
import { FOLLOW_AUDIENCE_BOARDS, FOLLOW_NOBODY_BOARDS } from './FollowAudience.ts';

/** The demo home's Messages group: each state's board as spec §7 names it, deep-linked into the wedding. */
const BOARDS: Record<MessagesState, readonly [string, string]> = {
  ...BELL_BOARDS,
  ...CANNOT_TEXT_BOARDS,
  ...BEFORE_SENT_BOARDS,
  ...HELD_SENT_BOARDS,
  ...CREDITS_BOARDS,
  ...CANCELLED_AWAY_BOARDS,
  ...FOLLOW_UP_ON_REACHED_BOARD,
  ...FOLLOW_AUDIENCE_BOARDS,
  ...FOLLOW_NOBODY_BOARDS,
  ...UNSURE_SEND_BOARDS,
  ...UNSURE_FOLLOW_BOARDS,
  ...SLOW_COUNTDOWN_BOARDS,
  ...UNSURE_SCHEDULE_BOARDS,
  first: ['first time', 'No conversations; the composer waits'],
  numbersNotLoaded: [
    'Send with no connection',
    'Offline under the bar, and the numbers did not load, above the composer; the words kept. Every Send says so again, in a follow-up too',
  ],
  messagesStopped: [
    'stopped by Soirely',
    'Messages are stopped above the composer; Send refuses and keeps the message. On its side, a tapped Subject opens under the notice',
  ],
  messagesStoppedSent: [
    'stopped by Soirely, a sent message',
    'The notice over Write a follow-up. On its side, the page opens at its end with Write a follow-up whole',
  ],
  messagesStoppedAtSend: [
    'stopped by Soirely while sending',
    'No notice yet; the check’s Send refuses, then the notice shows',
  ],
  messagesStoppedCaught: [
    'stopped by Soirely, Who it reached',
    'Not sent: messages stopped · 2, a text and a WhatsApp message read alike',
  ],
  messagesStoppedWhole: [
    'stopped by Soirely, a scheduled message',
    'Not sent · Messages stopped; cancelled by Soirely, the credits back',
  ],
  heldList: [
    'waiting for credits',
    'Six held, in the order held; Credits cannot be added in the app',
  ],
  heldAsk: ['waiting for credits, Ask an owner', 'Bisi Okafor, Admin, without billing.manage'],
  heldAskSending: ['Ask an owner, sending', 'A second press sends nothing more'],
  heldAskSent: ['Ask an owner, sent', 'The owners have been sent the link to Plan and billing.'],
  heldAskSentOne: [
    'Ask an owner, one owner',
    'The owner has been sent the link to Plan and billing.',
  ],
  heldAskFailed: ['Ask an owner, not sent', 'Not sent. Try again in a moment., in an alert'],
  heldAskLimited: [
    'Ask an owner, past the hourly limit',
    'Not sent. Try again at the minute, in an alert',
  ],
  heldArrived: ['credits arrived, some went', '50 credits: the 18 went, the 124 is still first'],
  heldSent: ['after a send, held', '3 WhatsApp messages are waiting for credits'],
  heldSentOne: ['after a send, one held', '1 WhatsApp message is waiting for credits'],
  heldSentSms: ['after a send, SMS held', '2 SMS messages are waiting for credits'],
  heldSentSmsOne: ['after a send, one SMS held', '1 SMS message is waiting for credits'],
  heldSentBoth: ['after a send, both held', 'Two lines, SMS first, for three guests'],
  heldSentBothOne: ['after a send, one of each held', 'Two guests: The emails were sent.'],
  heldSentBothSame: ['after a send, one guest on both', 'One guest: The email was sent.'],
  heldNone: ['nothing waiting', 'No Waiting for credits row'],
  loading: ['loading', 'The list and the conversation as quiet shapes'],
  notLoaded: ['the list did not load', 'Automatic messages stays above Try again'],
  automaticSent: ['an automatic send', 'Automatic · Reminders to answer, its own row in Done'],
  automaticSentOpen: [
    'an automatic send, opened',
    'Reached 58 of 61, every guest’s delivery by name, no composer',
  ],
  automaticSentLoading: [
    'an automatic send, loading',
    'The head and its line, the receipt as quiet shapes',
  ],
  automaticSentBoth: [
    'an automatic send by email and SMS',
    'Email and SMS in the head, each guest’s text beside their email',
  ],
  automaticSentWhatsApp: [
    'Reminders to answer by WhatsApp too',
    'WhatsApp · Held: waiting for credits, and WhatsApp · Not sent: too late (sc-181859)',
  ],
  inUse: ['in use', 'Needs you · 5, Scheduled · 1, Done'],
  conversation: ['a conversation', 'Inês Duarte asked on their page'],
  replyArrived: ['a reply arriving', 'Lucía Ortega’s row arrives, the badge at 5'],
  answered: [
    'a reply answered',
    'On the guest’s page, told by email, seen; in Done with neither Mark as done nor Mark as waiting',
  ],
  answeredWritesAgain: [
    'an answered guest writing again',
    'Inês Duarte writes after the answer: back in Needs you, with Mark as done',
  ],
  manyNeedsYou: [
    'a message to many in Needs you',
    'Parking at The Ashcombe Rooms, Not reached: Mark as done moves it to Done',
  ],
  manyDone: [
    'a message to many marked done',
    'Done by Folake Adeyemi at 10:05. Mark as waiting puts it back in Needs you',
  ],
  manyDoneReadOnly: [
    'a message to many marked done, read-only',
    'Kofi Mensah reads Done by Folake Adeyemi at 10:05, with neither action',
  ],
  channelReply: ['a reply by a channel', 'Kwame Mensah answered the text by SMS'],
  noticeCost: ['the notice’s cost', 'Lucía Ortega, told by WhatsApp: 4 credits, 1,496 after'],
  noticeWaits: ['too few credits', '1 WhatsApp message will wait; tell them now by email'],
  noticeNotSent: ['a notice not sent', 'Held 48 hours: WhatsApp · Not sent: too late'],
  to: [
    'writing to many · To',
    'Saved audiences A to Z, then All guests, Coming, Hasn’t replied, Choose guests, Guests who…',
  ],
  toNoSaved: ['To, no saved audiences', 'The list starts at All guests'],
  toMenu: ['To, More actions', 'Rename and Delete… for Coming, with a mobile'],
  toOffline: [
    'To, offline',
    'Offline · as of 09:40; the list as loaded; Counting needs a connection.',
  ],
  toNotLoaded: [
    'To, offline, saved audiences not loaded',
    'Your saved audiences did not load., with Try again; the quick picks as loaded',
  ],
  choose: ['Choose guests', 'Nobody chosen yet: 142 guests A to Z, focus on Find a guest'],
  chooseFind: ['Choose guests, found', '“ade”: the guests whose name or address has it'],
  chooseNoMatch: ['Choose guests, no match', '“Zainab”: No guests match, with Clear'],
  chooseFlags: [
    'Choose guests, flagged',
    'Address is bouncing, Reported an earlier email as spam, No email address; still choosable',
  ],
  chooseNone: ['Choose guests, nobody chosen', 'Choose at least one guest. beside To, focus on To'],
  chooseNoAddresses: [
    'Choose guests, without guests.manage',
    'Names only; Find a guest matches names only',
  ],
  chooseNotLoaded: [
    'Choose guests, offline, not loaded',
    'The guests did not load., with Try again; To keeps Coming',
  ],
  whoCount: ['Guests who…, counted', 'Is coming and Has a mobile number: 31 guests'],
  whoCounting: ['Guests who…, counting', 'Counting… in place of the count, said politely'],
  whoNobody: ['Guests who…, nobody', 'Family and Work: Nobody matches'],
  whoDeleted: ['Guests who…, a deleted group', 'Is in group: Family (deleted) and why'],
  whoDeletedSend: ['Guests who…, Send refused', 'Nobody matches, because Family was deleted.'],
  whoNone: ['Guests who…, no condition', 'Save this audience refused: Add a condition first.'],
  whoNoneSend: ['Guests who…, Send with none', 'Send refused: Add a condition first.'],
  whoGroup: ['Guests who…, which group', 'Is in group: the groups A to Z, then No group'],
  seeWho: ['Guests who…, See who', 'Family who haven’t replied: the six, with their ways'],
  saveName: ['Save this audience', 'Name this audience: 0 of 60 characters and the hint'],
  saveBlank: ['Save this audience, blank', 'Enter a name for this audience.'],
  saveLong: ['Save this audience, too long', '61 of 60 characters: refused'],
  saveTaken: ['Save this audience, taken', '“élodie’s friends” against Elodie’s friends'],
  saveFull: ['Save this audience, twenty already', 'This event has 20 saved audiences…'],
  saved: ['saved', 'Saved as Reminder: Family, no reply. picked, in its place'],
  rename: ['Rename', 'Rename “Elodie’s friends”, the same field'],
  renamed: ['renamed', 'Renamed to Élodie’s friends.'],
  deleteAsk: ['Delete…', 'Delete the saved audience Coming, with a mobile? Keep it focused'],
  deleted: ['deleted', 'The message keeps its conditions under Guests who…'],
  write: ['writing to many', 'To, Let them know by, the subject and the words'],
  preview: ['the preview', 'Kwame Mensah’s page, and what Soirely sends'],
  check: ['the check', 'Sending to 96 people cannot be undone'],
  countdown: ['ten seconds', 'The bubble counts down, with Cancel'],
  cancelled: ['cancelled', 'Nothing was sent; the words back in the box'],
  checkWaiting: [
    'the check, waiting for Soirely',
    'Its buttons greyed; the ten seconds start once it answers',
  ],
  checkOffline: [
    'the check, not sent: no connection',
    'Not sent. Check your connection and try again.',
  ],
  checkRefused: ['the check, not sent: refused', 'Not sent. Try again in a moment.'],
  cancelHeld: [
    'Cancel on its way',
    'The countdown holds at 1 until Soirely answers, then cancelled',
  ],
  cancelThenSendFailed: [
    'web only, not reachable in the app: cancelled, then the next Send fails',
    'Its own bubble says Not sent, with Try again; the cancelled words stay in the box',
  ],
  cancelThenScheduleFailed: [
    'web only, not reachable in the app: cancelled, then the next Schedule fails',
    'Its own bubble names its time, with Try again; the cancelled words stay in the box',
  ],
  cancelThenSendFailedAgain: [
    'web only, not reachable in the app: cancelled, then the next Send and its Try again fail',
    'The line comes back for the second failure; the next Try again counts down',
  ],
  cancelThenScheduleFailedAgain: [
    'web only, not reachable in the app: cancelled, then the next Schedule and its Try again fail',
    'The line names its time again; the next Try again schedules it',
  ],
  cancelThenNewFailed: [
    'cancelled here, while a New failed elsewhere',
    'The New keeps its own row, Not sent, with its check; this box is untouched',
  ],
  cancelBesideSendOffline: [
    'cancelled, after the next Send failed offline',
    'Both lines over the box: Cancelled first, then Not sent. Check your connection',
  ],
  cancelBesideSendRefused: [
    'cancelled, after the next Send was refused',
    'Both lines over the box: Cancelled first, then Not sent. Try again in a moment.',
  ],
  cancelBesideScheduleOffline: [
    'cancelled, after the next Schedule failed offline',
    'Both lines over the box: Cancelled, then Not scheduled for its time',
  ],
  cancelBesideScheduleRefused: [
    'cancelled, after the next Schedule was refused',
    'Both lines over the box: Cancelled, then Not scheduled, try again in a moment',
  ],
  cancelBesideCleared: [
    'both lines, then Send and Change it',
    'The cancelled line alone over both messages’ words; the Not sent line is gone',
  ],
  cancelBesideNone: ['cancelled, nothing failed', 'The cancelled line alone, as sc-134137'],
  sending: ['sending', 'Reached 38 of 96 so far, Who it reached under it'],
  sentListFirst: [
    'sending here, already in Done',
    'The list has it in Done; the conversation keeps its subject and To line, sending, until its read lands',
  ],
  sent: ['sent', 'Reached 94 of 96, seen by 3 on their page'],
  failed: ['a failed send', 'No connection: nothing was sent, Try again'],
  reached: ['who it reached', 'Reached 131 of 142, and each person not reached'],
  fix: ['a fix', 'Fix email address for Tomás Ferreira'],
  resend: ['a resend', 'Resend to the 11 not reached'],
  tell: ['tell guests', 'The start now 17:30, over Overview'],
  untold: ['not told yet', 'The banner after Not now'],
  invited: ['invitations sent', 'Soirely’s invitation; 140 now Invited'],
  scheduled: ['scheduled', 'On the day: where to find us, dashed until it goes'],
  bell: ['the bell', 'The batched replies item, and the push'],
  invitedNote: [
    'invitations sent, with a note',
    'Sent from the web’s composer: A note from the hosts, under Soirely’s card',
  ],
  invitedPlain: [
    'invitations sent, no words to fill in',
    'The card reads Invitation alone, with no lines',
  ],
  invitedLoading: [
    'invitations sent, the card loading',
    'Soirely’s card keeps its mail mark and its place, quiet bars and no text',
  ],
  invitedReached: ['who it reached, an invitation', 'Reached 140 of 142; the two not reached'],
  invitedGone: [
    'invitations sent, nobody left',
    'Everyone it went to since removed: No recipients remain on the guest list',
  ],
  invitedGoneReached: [
    'who it reached, nobody left',
    'The same line, with no filter, no rows and no Resend',
  ],
  followFewer: [
    'a follow-up, two of its guests since gone',
    'A follow-up goes to the same 140 guests, under the composer',
  ],
  followGone: [
    'a follow-up, nobody left',
    'No recipients remain on the guest list; Write a follow-up and Send off',
  ],
  reachedFewer: [
    'who it reached, two guests since gone',
    'The count leaves out the two; the line under the title has no count',
  ],
  pageOnlyGoneReached: [
    'who it reached, no channel, nobody left',
    'To all guests · on their page · the day and time; then No recipients remain on the guest list',
  ],
  followLastSend: [
    'a follow-up, its last guest removed as Send is pressed',
    'Typed to 1 guest; Send is refused: There is nobody left to send a follow-up to.',
  ],
  followLastCheck: [
    'a follow-up, its last guest removed while the check is open',
    'Send to 1 person is refused; the check closes with no countdown',
  ],
  followRefused: [
    'a follow-up refused, nobody left',
    'The reason over the composer, the draft kept, Write a follow-up and Send off',
  ],
  unconfirmedCancelled: [
    'a follow-up, Cancel not yet confirmed, then cancelled',
    'Cancel held at Sending in 1…; We cannot yet confirm…; then Cancelled, the words back once',
  ],
  unconfirmedReread: [
    'a follow-up, Cancel not yet confirmed, then a reread confirms it',
    'We cannot yet confirm…; a reread finds it cancelled first; one banner, one draft',
  ],
  unconfirmedWent: [
    'a follow-up, Cancel not yet confirmed, then it went',
    'We cannot yet confirm…; then Not cancelled. It went…, with Who it reached',
  ],
  unconfirmedEs: [
    'a follow-up, Cancel not yet confirmed, in Spanish',
    'Aún no podemos confirmar si se ha cancelado el mensaje.',
  ],
  unconfirmedFr: [
    'a follow-up, Cancel not yet confirmed, in French',
    'Nous ne savons pas encore si le message a été annulé.',
  ],
  unconfirmedPt: [
    'a follow-up, Cancel not yet confirmed, in Portuguese',
    'Ainda não é possível confirmar se a mensagem foi cancelada.',
  ],
  twoReceipts: [
    'a message and its follow-up, each with its own receipt',
    'Reached 93 of 96, then 91 of 96; Who it reached opens the one it is under',
  ],
  twoReceiptsFirst: [
    'who it reached, from the first of two messages',
    'Tomás, Priyanka and Sophie; Fix email address, Send again, Resend to the 3',
  ],
  twoReceiptsFollowUp: [
    'who it reached, from the follow-up',
    'Tomás, Yuki, Amaka, Sophie and Joaquín; Resend to the 5',
  ],
  sentReached: ['who it reached, just sent', 'Reached 38 of 96 so far, filling in'],
  notMatched: ['a sender not matched', 'm.dubois@orange.fr, and Choose the guest'],
  matchPicker: ['who is this?', 'Camille Dubois picked, This is Camille Dubois'],
  matched: ['matched', 'Matched by hand; now the answer box'],
  later: ['later…: when it goes', 'Schedule for Thu, Nov 5, 09:00'],
  scheduledEdit: ['editing a scheduled message', 'Change when, Save; it still goes at its time'],
  sendNow: ['send now', 'The check set to now, or Keep it scheduled'],
  cancelAsk: ['cancel…, asked', 'Keep it first; Cancel message'],
  scheduledCancelled: ['cancelled, scheduled', 'Greyed; its row in Done reads Cancelled'],
  scheduledPaused: [
    'scheduled, the event paused',
    'The paused line where Goes… was; Edit, Send now, Cancel… stay',
  ],
  scheduledPausedLate: [
    'paused past its time',
    'Set for 08:00 today, still paused: the same line, no Goes…',
  ],
  scheduledPausedEdit: ['editing while paused', 'Editing., with no time'],
  scheduledFinished: [
    'cancelled by Soirely',
    'The event finished before this message was due; in Done',
  ],
  scheduledTooLate: ['not sent: too late', 'Not resumed or restored within 48 hours; in Done'],
  nobodyDue: ['nobody matched when it was due', 'Sent nothing; greyed, no actions; in Done'],
  fixed: ['after a fix', 'Bounced kept; Updated · not sent yet, and Send to Tomás Ferreira again'],
  sentAgain: ['sent again', 'Sent to Tomás Ferreira; Resend to the 10 not reached'],
  checkAll: ['the check, all guests', 'Sending to 142 people; 9 can’t be told'],
  checkNotReplied: ['the check, hasn’t replied', 'Sending to 25 people; 1 can’t be told'],
  checkChannels: ['the check, SMS off', 'Email · 92; 4 can’t be told; no credits'],
  checkNoTicks: [
    'the check, nothing ticked',
    'Soirely tells nobody; no counts, no credits; Send to 96 people',
  ],
  noSubject: ['no subject', 'Named by its first line, shortened'],
  followUp: ['a follow-up', 'Under the first message, to the same 96'],
  notCancelledOffline: [
    'a follow-up, Cancel refused offline',
    'Not cancelled. Check your connection and try again.',
  ],
  notCancelledRetry: [
    'a follow-up, Cancel refused for another reason',
    'Not cancelled. Try again in a moment.',
  ],
  notCancelledWent: [
    'a follow-up that went before its Cancel reached Soirely',
    'Not cancelled. It went before your Cancel reached Soirely.',
  ],
  tellPlace: ['tell guests, a new place', 'The venue is now Larkspur Hall'],
  added: [
    'after Add an email address',
    'Joaquín Ruiz: An email address has been added since; Send again or Not now',
  ],
  addedPhone: [
    'after Add a phone number',
    'Lars Johansson: A phone number has been added since; Send again or Not now',
  ],
  notNow: ['after Not now', 'Bounced kept, Updated · not sent yet; counted in the resend'],
  told: ['marked as told', 'Amaka Eze told in person, with Undo; Reached 132 of 142'],
  filterMenu: ['the filter', 'Everyone, Not reached, each group, Reached, Marked as told'],
  filtered: ['filtered: bounced', 'Bounced · 3, and only them'],
  resendInvited: ['a resend, an invitation', 'None of the 2 can be told yet'],
  resendSent: ['a resend, just sent', 'None of the 2 can be told yet'],
  resendLeftOut: [
    'a resend, one in progress and one held',
    'Leaves out one in progress and one held; the wait line, then Credits cannot be added in the app',
  ],
  resendShortAsk: [
    'a resend short of credits, Ask an owner',
    'Bisi Okafor, Admin: the wait line, then Ask an owner; no Send without',
  ],
  nobody: ['nobody matches', 'Coming · 0: Nobody matches, and Send opens no check'],
  longSubject: ['a subject too long', 'Shorten the subject to 150 characters or fewer'],
  longMessage: ['a message too long', 'Shorten the message to 10,000 characters or fewer'],
  closedDraft: ['new unavailable, a draft', 'This event is a draft; New is off'],
  closedDraftAnswer: [
    'a draft, a guest wrote first',
    'This event is a draft; Valentina wrote first, her answer off with the reason',
  ],
  closedEnded: [
    'new unavailable, long finished',
    'Finished more than 30 days ago; New and every answer off with the reason, no page line',
  ],
  titleFr: [
    'the title row in French',
    'Messages whole at 26; + Nouveau goes round beside the bell',
  ],
  titleFrDraft: ['the title row in French, a draft', 'Messages whole; the round + off, and why'],
  titleFrEnded: [
    'the title row in French, long finished',
    'Messages whole; the round + off, finished more than 30 days ago',
  ],
  noManage: [
    'reading without sending',
    'Kofi Mensah, Read-only: no New, no To; Only someone who can change Messages can send.',
  ],
  noManageDraft: ['reading without sending, a draft', 'The line alone, not the draft’s reason'],
  noManageEnded: [
    'reading without sending, long finished',
    'The line alone, not the finished event’s reason',
  ],
  forbidden: ['no access', 'Without messages.read: the refusal, no list, no count'],
  insert: ['Insert', 'A menu on the iPad, a sheet on the phone: four tokens, each with its line'],
  previewAs: ['Preview as', 'Open on the five people in To, A to Z'],
  previewGreetAs: ['previewed as Bisi Adewale', 'Greeted as “Auntie Bisi”, their Greet as'],
  previewChose: ['previewed as Camille Dubois', 'The Date in French, the language they chose'],
  previewLoading: ['filling it in', 'Filling it in for Camille Dubois… over the shapes'],
  previewFailed: [
    'could not fill it in, offline',
    'The band’s Try again is the only one; the alert in the page’s place has none',
  ],
  previewFailedNoBand: [
    'could not fill it in, no band',
    'A timeout or a server error: the alert in the page’s place, and its Try again',
  ],
  previewGone: [
    'no longer a guest',
    'Camille Dubois left Preview as; filled in for Amaka Eze, and the line says so',
  ],
  previewGoneLast: [
    'no longer a guest, nobody left',
    'The preview closed; Preview not offered, and the line says why',
  ],
  previewNobody: [
    'nobody to preview',
    'Coming · 0: Preview not offered, its tokens unfilled; Nobody matches is the reason',
  ],
  previewMarkup: ['a Greet as with markup', 'Kemi Bankole’s Greet as shown as text'],
  typedBraces: ['a typed {Greeting}', 'An inserted Greeting, and later {Greeting} typed'],
  previewBraces: ['typed braces, previewed', 'The typed {Greeting} as typed, and the braces line'],
  noTokens: ['nothing to fill in', 'No token: no Greeted line, the nothing-to-fill-in line'],
  editConflict: ['a refused save, changed', 'Bisi Okafor changed it; Reload shows 17:00'],
  editSent: ['a refused save, sent', 'Already sent; Reload shows it as sent at 09:00'],
  editCancelled: ['a refused save, cancelled', 'Cancelled; Reload shows Cancelled by Bisi Okafor'],
  editTooLate: ['a refused save, too late', 'Too late to send; Reload shows Not sent: too late'],
  whatsAppLine: [
    'WhatsApp ticked',
    'To All guests · 142: WhatsApp reaches 4 of 142, under the chips',
  ],
  checkWhatsApp: [
    'the check, with WhatsApp',
    'Email · 124, SMS · 35, WhatsApp · 4; the reach line; 48 credits',
  ],
  whatsAppRead: [
    'WhatsApp’s receipts',
    'Parking by email and WhatsApp: Sent 18:20, Delivered 18:21, Read 18:24, Failed',
  ],
  checkWaitsWa: [
    'too few credits, WhatsApp',
    '3 WhatsApp messages will wait; Send without WhatsApp',
  ],
  checkWaitsSms: ['too few credits, SMS', '31 SMS messages will wait; Send without SMS'],
  checkWaitsBoth: ['too few credits, both', 'WhatsApp · 3 and SMS · 28 wait; Send by email only'],
  checkWaitsNoEmail: ['too few credits, no email', 'SMS and WhatsApp wait; 65 can’t be told'],
  checkWaitsOnly: [
    'too few credits, WhatsApp only',
    '3 WhatsApp messages will wait; 93 can’t be told',
  ],
  askOwner: ['ask an owner', 'Bisi Okafor, Admin: Ask an owner where the app’s line was'],
  askSent: ['ask an owner, sent', 'The owners have been sent the link to Plan and billing'],
  askSentOne: ['ask an owner, one owner', 'The owner has been sent the link to Plan and billing'],
  askFailed: ['ask an owner, not sent', 'Not sent. Try again in a moment.'],
  askLimited: ['ask an owner, past the hourly limit', 'Not sent. Try again at the minute.'],
  sendWithout: ['after Send without SMS', 'The ten seconds, told by Email only'],
  noticeNoConsent: [
    'refused: has not agreed to WhatsApp',
    'Kwame Mensah: Has not agreed to WhatsApp; tell them now by Email or SMS',
  ],
  noticeNoTemplate: [
    'refused: the WhatsApp message can’t be used',
    'Lucía Ortega: cannot be sent in Spanish at the moment; Email or SMS',
  ],
  noticeStoppedWhatsApp: [
    'refused: stopped WhatsApp',
    'Lucía Ortega stopped WhatsApp; Email or SMS',
  ],
  noticeStopped: ['refused: texted STOP', 'Kwame Mensah stopped receiving SMS; Email'],
  noticeBouncing: [
    'refused: address bouncing, none left',
    'Inês Duarte: Address is bouncing; no other channel',
  ],
  noticeSpam: ['refused: reported as spam', 'Inês Duarte: Reported an earlier email as spam'],
  noticeUnsubscribed: ['refused: unsubscribed', 'Inês Duarte: Unsubscribed; no other channel'],
  noticeUnsubscribedSms: [
    'refused: unsubscribed, SMS can tell them',
    'Kwame Mensah: Unsubscribed; tell them now by SMS',
  ],
  noticeWindowClosed: [
    'the 24 hours ran out while writing',
    'Nothing was sent; Send again goes as the approved WhatsApp message',
  ],
  noticeWindowRefused: [
    'the 24 hours ran out, then refused',
    'Nothing was sent, then the refusal; Email or SMS',
  ],
  noticeQuiet: [
    'quiet hours: the notice waits',
    'Valentina Restrepo: This WhatsApp message waits until 09:00, their time.',
  ],
  noticeAskOwner: [
    'the notice waits: Ask an owner',
    'Bisi Okafor, Admin: Ask an owner where the app’s line was',
  ],
  noticeAskSent: [
    'the notice waits: owners asked',
    'The owners have been sent the link to Plan and billing',
  ],
  noticeAskFailed: ['the notice waits: asking failed', 'Not sent. Try again in a moment.'],
  noticeAskLimited: [
    'the notice waits: asking past the hourly limit',
    'Not sent. Try again at the minute.',
  ],
  textsBackOn: ['texts back on after START', 'Kwame Mensah started receiving SMS again'],
  attachmentsNotKept: [
    'attachments not kept',
    'Camille Dubois: a later email · 2 attachments not kept',
  ],
  sharedNumber: ['a number two guests share', '+44 7700 900412 · shared by 2 guests; Change guest'],
  severalSenders: [
    'two senders Change guest can move',
    'Change guest asks Which sender? first: kwame.mensah@outlook.com or +44 7700 900412',
  ],
  severalSendersNoAddresses: [
    'two senders, without guests.manage',
    'Tunde Bakare, messages.manage without guests.manage: Which sender? names Email address or Phone number, never the address',
  ],
  severalSendersAlike: [
    'two alike senders, without guests.manage',
    'Tunde Bakare: Which sender? reads Email address 1 or Email address 2, each with the time of its last message',
  ],
  severalSendersTimed: [
    'an email and an SMS sender, each with a last message time, without guests.manage',
    'Tunde Bakare: Which sender? reads Email address and Phone number, neither with a time, since channel tells them apart',
  ],
  severalSendersAlikeUntimed: [
    'two alike SMS senders, one with no last message time, without guests.manage',
    'Tunde Bakare: Which sender? reads Phone number 1 with the time of its last message, and Phone number 2 with none',
  ],
  readOnly: [
    'a Read-only member',
    'Kofi Mensah, Read-only: Only someone who can change Messages can send; Who it reached without actions',
  ],
  noChannel: [
    'a guest no channel can tell',
    'Marta Silva: No channel can tell them; after Send, no notice line',
  ],
  noChannelNotSeen: [
    'a guest no channel can tell, answered',
    'Marta Silva: On the guest’s page · Folake Adeyemi · 09:20 · Not seen yet, no notice line; in Done with neither Mark as done nor Mark as waiting',
  ],
  noChannelSeen: [
    'a guest no channel can tell, answer seen',
    'Marta Silva: On the guest’s page · Folake Adeyemi · 09:20 · Seen 09:31, no notice line; in Done with neither Mark as done nor Mark as waiting',
  ],
  unnamedGuest: [
    'a guest with no name',
    'Unnamed guest, +57 310 555 0142: Your answer goes on their page. Soirely tells them by WhatsApp.',
  ],
  unnamedNoChannel: [
    'a guest with no name no channel can tell',
    'Unnamed guest: Your answer goes on their page. No channel can tell them; after Send, no notice line',
  ],
  unnamedRefused: [
    'refused: a guest with no name',
    'Unnamed guest: Your answer goes on their page. Soirely cannot tell them by WhatsApp; Tell them now by email',
  ],
  longName: [
    'a guest with a long name',
    'Adébáyọ̀ Olúwaseun Ọlátúnjí-Fáṣọlá: whole under the bar on a phone, wrapping beside Mark as done on a tablet',
  ],
  noChannelLongName: [
    'a guest no channel can tell, a long name, answered',
    'Olúwadámiláre Adébáyọ̀ Olúwaseun Ọlátúnjí-Fáṣọlá Àjàyí-Bámidélé, in Done: on a phone the name wraps under the bar and More actions keeps the bar’s end beside Messages',
  ],
  noChannelMediumName: [
    'a guest no channel can tell, a name too wide to centre, answered',
    'Chidinma Okonkwo, in Done: on a phone the name runs from Messages and stops before More actions, which keeps the bar’s end, on one row',
  ],
  noChannelLongNameCrowded: [
    'the same long name where the actions cannot fit the bar',
    'Olúwadámiláre Adébáyọ̀ Olúwaseun Ọlátúnjí-Fáṣọlá Àjàyí-Bámidélé, before it is done, in a 280 pt phone layout: Messages stays in the bar, and Mark as done with More actions go below the whole name',
  ],
  tapNotComing: [
    'A tap: Not coming, with companions',
    'Kwame Mensah answered Not coming by WhatsApp. · 08:20; WhatsApp · Read; in Done',
  ],
  tapNotSure: [
    'A tap: Not sure yet',
    'Kwame Mensah answered Not sure yet by WhatsApp. · 08:20; WhatsApp · Delivered',
  ],
  tapNeedsYou: [
    'A tap under a question that waits',
    'Lucía Ortega answered Not sure yet; the message in Spanish; still in Needs you',
  ],
  tapFailed: ['A tap: the message failed', 'Kwame Mensah answered Not coming; WhatsApp · Failed'],
  tapNoCredits: [
    'A tap: not enough credits',
    'Kwame Mensah answered Not coming; Not sent · Not enough credits',
  ],
  tapStopped: [
    'A tap after stopping WhatsApp',
    'Lucía Ortega answered Not coming; Not sent · Stopped WhatsApp',
  ],
  tapComing: [
    'A Coming guest’s tap',
    'Kwame Mensah tapped Not coming in WhatsApp. Nothing changed.; WhatsApp · Read',
  ],
  tapComingNotSent: [
    'A Coming guest’s tap, not enough credits',
    'Kwame Mensah tapped Not coming; Not sent · Not enough credits',
  ],
  tapRepeat: [
    'A repeat tap, the first in 24 hours',
    'Not sure yet at 08:20, then tapped again at 08:31; WhatsApp · Delivered',
  ],
  tapRepeatAgain: ['A further repeat: no line', 'The conversation as the first repeat left it'],
  tapClosed: [
    'A tap after answers closed',
    'Kwame Mensah tapped Not sure yet; Answers closed on 2 November 2026.',
  ],
  tapFirst: [
    'A tap from a guest with no conversation: one starts in Done',
    'Valentina Restrepo answered Not coming by WhatsApp. · 08:20, under the invitation; first in Done, not unread, not counted',
  ],
  tapPaused: [
    'A tap while the event is paused',
    'Kwame Mensah tapped Not sure yet; Answers are closed while the event is paused.; WhatsApp · Read',
  ],
  tapPausedNeedsYou: [
    'A tap while paused, under a question that waits',
    'Lucía Ortega tapped Not coming; the message in Spanish; still in Needs you',
  ],
  tapPausedNoCredits: [
    'A tap while paused, not enough credits',
    'Kwame Mensah tapped Not coming; Not sent · Not enough credits',
  ],
  tapPausedFirst: [
    'A tap while paused from a guest with no conversation',
    'Valentina Restrepo tapped Not sure yet, under the invitation; first in Done, not unread, not counted',
  ],
  tapPausedStopped: [
    'A tap while paused, the guest stopped WhatsApp',
    'Lucía Ortega tapped Not coming; Not sent · Stopped WhatsApp; Lucía Ortega stopped WhatsApp',
  ],
  stopAction: [
    'the conversation’s actions, open',
    'Inês Duarte’s conversation, the menu or action sheet open',
  ],
  stopAsk: ['stop writing from their page, asked', 'Stop Inês Duarte writing from their page?'],
  stopFailed: ['stop writing, not saved', 'The confirm stays open: Not saved. Try again.'],
  stopped: [
    'stopped writing from their page',
    'Tunde Bakare stopped them writing from their page on Mon, Nov 2.',
  ],
  letAgainFailed: ['let them write again, not saved', 'The inset stays: Not saved. Try again.'],
  stoppedNoManage: [
    'stopped, without messages.manage',
    'No More actions; the inset without Let them write again',
  ],
  reasons: [
    'every reason',
    'Parking by Email only: Bounced, Failed, Opted out, Skipped; Try SMS instead by the person',
  ],
  trySms: ['try SMS instead', 'Olumide Bello: SMS · 1 part · GSM-7; 62 credits, 1,438 after'],
  trySmsQuiet: [
    'try SMS instead, at night for them',
    'Rafael Costa at 06:41: This text waits until 09:00, their time.',
  ],
  trySmsShort: [
    'try SMS instead, too few credits',
    'Yuki Tanaka: 1 SMS message will wait for credits.',
  ],
  trySmsSent: ['then send by SMS', 'Sent to Olumide Bello; Bounced · 1, Resend to the 8'],
  closedReached: [
    'who it reached, the sends off',
    'Finished more than 30 days ago: Try SMS instead, Send again and Resend off',
  ],
  reachedQuiet: [
    'a text waiting for the morning',
    'Valentina Restrepo: SMS · Waiting until 09:00, their time; In progress',
  ],
  sentPageOnly: [
    'sent with no channel ticked',
    'Reached 0 of 96 · 96 on their page only; each row reads On their page only, no fix',
  ],
  sentPageOnlyResent: [
    'sent with no channel, then resent by email',
    'Kwame Mensah and Marta Silva: Email · Sending…, in progress; 2 on their page only',
  ],
  smsLine: [
    'SMS ticked: who it reaches',
    'To All guests · 142: SMS reaches 39 of 142, under the chips',
  ],
  checkQuiet: [
    'the check, texts waiting for morning',
    'Coming · 96 by email and SMS: Texts to 4 people wait until 09:00, their time',
  ],
  checkQuietBoth: [
    'the check, texts and WhatsApp waiting',
    'Email · 92, SMS · 28, WhatsApp · 3; texts and WhatsApp messages to 4 people wait',
  ],
  checkNow: [
    'happening now at 23:00: nothing waits',
    'Thu, Nov 5 at 23:00 while the wedding is on: no wait line',
  ],
  reachedSmsFailed: [
    'who it reached, texts that failed',
    'Seven reached by email whose text failed, each with its reason, one to a country with no SMS price',
  ],
  sendNowQuiet: [
    'send now at 09:41: texts wait',
    'Send now on a scheduled message: Texts to 4 people wait until 09:00, their time',
  ],
  previewFirstText: [
    'preview: a first text',
    'Amaka Eze: SMS · 2 parts · GSM-7 · 177 characters, ending Reply STOP to opt out.',
  ],
  tellDates: [
    'tell guests, the dates',
    'The end moved to Sunday: the dates line, each side a range',
  ],
  tellAsked: [
    'tell guests, new dates: can they still come',
    'sc-219127: Can you still come? closes the message, with who is asked and what a text says',
  ],
  tellAskedOneLonger: [
    'tell guests, new dates: 1 text longer',
    'sc-219127: under the total, the date question makes 1 text use more parts',
  ],
  tellAskedLonger: [
    'tell guests, new dates: 22 texts longer',
    'sc-219127: under the total, 22 texts and 22 extra credits',
  ],
  tellAskedNoTexts: [
    'tell guests, new dates: nobody by text',
    'sc-219127: no line about texts, and none about longer ones',
  ],
  tellDateTime: [
    'tell guests, a date and a start time',
    'Cut to Friday evening: the date, then the start',
  ],
  tellVenueAdded: [
    'tell guests, a venue added',
    'The venue is now Larkspur Hall; the email adds its address',
  ],
  tellVenueGone: [
    'tell guests, a venue removed',
    'The venue is to be confirmed (was The Ashcombe Rooms)',
  ],
  tellAddress: ['tell guests, only the address changed', 'Both sides give the address'],
  tellAddressAdded: [
    'tell guests, an address added',
    'The Ashcombe Rooms is at 14 Wrenfield Square',
  ],
  tellPause: ['tell guests, Pause', 'Over the paused page: paused for now'],
  tellCallOff: ['tell guests, Call off', 'Everyone invited, 142: called off'],
  tellResume: ['tell guests, Resume', 'Everyone who was told it was paused: back on'],
  tellEndNow: [
    'tell guests, End now before the last day',
    'Ended early: what was still to come won’t go ahead',
  ],
  tellTables: [
    'tell guests, Share tables',
    'Coming guests who have a table, 96; each guest’s own table added',
  ],
  tellMenu: ['tell guests, a menu change', 'Six guests by email alone: no cost line'],
  tellLink: ['tell guests, Replace link', 'Tell Kwame Mensah? and no line saying who'],
  tellSeeWho: [
    'tell guests, See who',
    'Joaquín Ruiz and Sophie Laurent, each with why; pressed again it closes',
  ],
  tellHeld: [
    'tell guests, too few credits',
    '14 texts and WhatsApp messages will wait; Send still sends',
  ],
  tellHeldWhatsApp: [
    'tell guests, too few credits, WhatsApp only',
    '2 WhatsApp messages will wait; no texts in the audience',
  ],
  tellHeldWhatsAppNoEmail: [
    'tell guests, too few credits, WhatsApp only, no email',
    '4 guests by WhatsApp alone; 2 wait, and no email line',
  ],
  tellHeldTexts: [
    'tell guests, too few credits, texts only',
    '10 texts will wait; every email still goes',
  ],
  tellHeldTextsNoEmail: [
    'tell guests, too few credits, texts only, no email',
    '4 guests by text alone; 1 waits, and no email line',
  ],
  tellQuiet: ['tell guests, quiet hours', 'Texts to 3 people wait until 09:00, their time'],
  tellHeldQuiet: [
    'tell guests, too few credits in quiet hours',
    'The held line first, then the quiet-hours line, each with the clock',
  ],
  tellMerged: [
    'tell guests, two changes',
    'The start time and the venue, one message, a line a field',
  ],
  tellMixed: [
    'tell guests, changes for different guests',
    'New dates for 2 guests and the venue for all 3, each with how many it is for',
  ],
  tellMixedOne: [
    'tell guests, changes for different guests, one of them alone',
    'New dates for 1 guest and the venue for all 3: 1 guest affected',
  ],
  untoldEvent: [
    'not told yet, on the event’s page',
    'The banner under the cover card, above Details',
  ],
  untoldMerged: ['not told yet, two changes', 'New start time and New venue, an item to a line'],
  untoldPaused: [
    'not told yet, a pause',
    'Paused on the banner, over the paused page; Resume takes it off',
  ],
  untoldDismissed: ['not told yet, dismissed', 'Dismissed. Nothing was sent.'],
  changeSending: ['a change, sending', 'Sending to 130 guests.'],
  changeRow: ['a change, its row', 'Change · New start time, Not reached · 2, in Needs you'],
  changeSent: ['a change, opened', 'What Soirely sent, the note on their page, and the reach'],
  changeSentEmail: [
    'a change, opened, told by Email only',
    '2 guests · on their page · told by Email',
  ],
  changeSentSms: ['a change, opened, told by SMS only', '2 guests · on their page · told by SMS'],
  changeSentNoChannels: [
    'a change, opened, no recorded channels',
    '130 guests · on their page, with no told by',
  ],
  changeSentCallOff: ['a call-off, opened', 'Called off: and the call-off line'],
  changeSentEndNow: ['an early end, opened', 'Ended early: and the early end line'],
  changeSentLink: ['a new link, opened', 'Your new link: for Kwame Mensah'],
  changeSentGone: [
    'a new link, its guest since gone',
    'To · A guest no longer on the guest list, no recipients remain',
  ],
  changeSentGonePt: [
    'a new link, its guest since gone, pt on the narrowest phone',
    'Para stays whole; the audience chip beside it wraps',
  ],
  changeMerged: ['a change, several sent', 'Change · 2 changes'],
  changeDone: ['a change, everyone reached', 'Change · Menu choices to make again, in Done'],
  tellMenuOne: ['tell guests, one guest', 'Tell Lucía Ortega? over a menu change'],
  sendOffline: [
    'tell guests, Send with no connection',
    'Not sent. Check your connection and try again.',
  ],
  sendUnconfirmed: ['tell guests, Send not confirmed', 'Press Send again: nobody is told twice'],
  sendRefusedRole: [
    'tell guests, Send refused for the role',
    'Your role does not include the permission this needs',
  ],
  sendRefusedEvent: [
    'tell guests, Send refused, a draft',
    'This event is a draft. Make it live to write to your guests.',
  ],
  sendRefusedFinished: [
    'tell guests, Send refused, long finished',
    'Finished more than 30 days ago',
  ],
  sendRefusedDeleted: ['tell guests, Send refused, deleted', 'This event is not available.'],
  sendRefused: ['tell guests, Send refused', 'Not sent. Try again in a moment.'],
  allTold: [
    'tell guests, every change already told',
    'Your guests had already been told, so nothing was sent again.',
  ],
  figuresLoading: [
    'tell guests, the figures loading',
    'Tell guests? over quiet shapes; Send sends nothing',
  ],
  figuresPressedEarly: [
    'tell guests, Send pressed while loading',
    'Not sent yet. Check the numbers, then press Send.',
  ],
  figuresFailed: [
    'tell guests, the figures did not load',
    'Send loads them again, sending nothing',
  ],
};

export const MESSAGES_BOARDS = MESSAGES_STATES.map((state) => ({
  state,
  title: `Messages · ${BOARDS[state][0]}`,
  what: BOARDS[state][1],
  href: `/demo/events/${SAMPLE_EVENT_ID}?area=messages&state=${state}`,
}));

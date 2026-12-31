import type { DoorState, GuestsState } from './GuestsModel.ts';
import type { ScanState } from './ScanModel.ts';

type Board = readonly [string, string];

/** The demo home's Guests group: each state as guests-a-spec §15 names it, with the boards' caption. */
const GUESTS: Record<GuestsState, Board> = {
  first: ['first time', 'No guests yet, and Add guest as the card’s step'],
  inUse: [
    'in use',
    'The card, Find a guest with All · 156, the replies; each row with its group and Allergy',
  ],
  titlePt: [
    'the title in Portuguese',
    'sc-51444: Convidados whole; Adicionar convidado gives way to the round + where both do not fit',
  ],
  exportPt: [
    'Exportar in Portuguese',
    'sc-67659, sc-68417: Exportar and the + beside Convidados where all three fit; at the largest phone sizes they go together to the row under it',
  ],
  offlinePt: [
    'offline in Portuguese',
    'sc-67659, sc-68417: É preciso Internet para exportar in Exportar’s place, each word whole; with the + under Convidados where they do not fit beside it',
  ],
  refreshing: [
    'Refreshing… at any size',
    'sc-71821: Refreshing… held on screen at the size set, the default included; it keeps main’s place only where it fits once the controls are placed, else its own line under the heading',
  ],
  refreshingPt: [
    'A atualizar… in Portuguese',
    'sc-71821: as refreshing, in Portuguese: ‹ Vista geral whole, A atualizar… on its own line where the row has no room',
  ],
  filterOpen: ['the filter menu', 'All, Invited, the five replies and Not yet invited'],
  filtered: ['after a filter', 'No reply · 21: 21 of 156 shown, and Clear'],
  search: ['a search', '“okon”: 2 of 156 shown, the card aside'],
  searchNone: ['no guests match', '“kofi”: No guests match, and Clear'],
  filterNone: ['empty after a filter and a search', 'Held and “marta”: 0 of 156 shown'],
  changedRow: ['the menu, something changed', 'Changed since you looked · 5 first, set apart'],
  changed: ['changed since you looked', 'From the bell: 5 guests, newest first, with when'],
  changedMenu: ['changed since you looked, menu open', 'The menu shows that row as chosen'],
  changedNone: ['nothing changed since', 'Nothing has changed since you last looked.'],
  changedFails: [
    'changed since you looked, it fails',
    'Choose its row: the list stays, with Try again',
  ],
  changedFailed: [
    'changed since you looked, failed',
    'We could not load what changed, and Try again',
  ],
  loading: [
    'loading',
    'The card, the field and five rows in Sunk; on iPad landscape Export and the + too, with Assistant at the row’s end, where it stays (sc-200735)',
  ],
  listArriving: [
    'the list arriving',
    'sc-200735: loading, then the list after five seconds; on iPad landscape Export and the + take the place of their Sunk shapes',
  ],
  failed: ['failed', 'We could not load the guests, with Try again'],
  offline: ['offline', 'Offline · as of 09:32; the list as last loaded'],
  viewer: ['Can view', 'No step, no plus, no contact details; the group, and no Allergy'],
  draft: ['a Draft', 'Nobody can be invited yet, with Make live'],
  draftPast: [
    'a Draft whose end has passed',
    'sc-111057: Change its dates first, and no Make live',
  ],
  draftPastReader: [
    'a Draft whose end has passed, Can view',
    'sc-111057: someone who can edit this event can change its dates, and no button',
  ],
  draftLoading: [
    'a Draft while the list loads',
    'sc-185025: the circle beside the first line of Guests can’t be invited…, Make live under it from the accessibility sizes',
  ],
  draftLoadingFr: [
    'a Draft while the list loads, in French',
    'sc-185025: Invités, and « Vous ne pourrez inviter personne… » wrapping between words beside its circle, Publier under it',
  ],
  draftFailedFr: [
    'a Draft whose list failed, in French',
    'sc-185025: Invités, « Vous ne pourrez inviter personne… » and Publier above the failed list and its retry',
  ],
  paused: ['a Paused event', 'The card says why nobody new can be invited'],
  emptyDraft: ['first time on a Draft', 'Draft, No guests yet, the line, Add guest and Make live'],
  emptyDraftViewer: ['first time on a Draft, Can view', 'Draft, No guests yet and the line alone'],
  emptyPaused: ['first time on a Paused event', 'Paused, No guests yet, the line and Add guest'],
  emptyFinished: [
    'first time on a Finished event',
    'Finished, No guests yet, the line and Add guest',
  ],
  onTheDay: ['on the day', '41 of 98 arrived, Open check-in, a walk-in'],
  secondDay: ['the second day', 'Day 2 of 3: 87 of 99 arrived, Open check-in'],
  staffBefore: ['door staff, before the day', 'Read-only: no step, no plus'],
  staffDayBefore: ['door staff at 14:30 on the day', 'Check-in opens at 16:00, Open check-in'],
  staffDoorOpen: ['door staff at 16:05', 'The door open: 3 of 98 arrived'],
  newDates: [
    'who has confirmed the new dates',
    'sc-219127: 5 people coming, 2 guest parties confirmed; under the card, who is yet to confirm: one awaiting a reply, one not yet asked',
  ],
  newDatesAnswer: [
    'new dates, a guest confirms',
    'sc-219127: after three seconds Alhaji Musa Bello leaves the list and the figure goes from 2 to 3',
  ],
  newDatesMany: [
    'new dates, a long list',
    'sc-219127: two rows, then Show all; those awaiting a reply come first',
  ],
  newDatesAll: ['new dates, everyone confirmed', 'sc-219127: No guest parties left to confirm.'],
  newDatesNobody: [
    'new dates, nobody still coming',
    'sc-219127: 0 people coming, 0 guest parties confirmed, and nobody left to confirm',
  ],
  newDatesOneDay: ['a new date, one day', 'sc-219127: the new date, in the figure and the heading'],
  newDatesNotAsked: [
    'the dates moved, nobody asked yet',
    'sc-219127: the card reads as it does today, with no figure and no list',
  ],
  newDatesViewer: [
    'new dates, Can view',
    'sc-219127: the figure and the list, and nothing to change',
  ],
  newDatesLoading: ['new dates, loading', 'sc-219127: as Guests loads today'],
  newDatesFailed: [
    'new dates, failed',
    'sc-219127: Try again brings the card, the figure and the list',
  ],
  contactsAdded: ['23 guests added', 'They arrive in Not yet invited'],
  guest: [
    'a guest',
    'Dr Emeka Nwosu: No reply, Record a reply and Send reminder (sc-155983), which opens New message with him chosen',
  ],
  guestComing: ['a guest who replied', 'Kwame Mensah, Coming: the Reply block'],
  recorded: ['a reply recorded', 'By phone; the companion now comes'],
  notYetInvited: ['a guest not yet invited', 'Bisi Adewale: Mark as invited'],
  guestViewer: ['a guest, Can view', 'Names and replies, nothing else: no Send reminder'],
  guestLoading: ['a guest loading', 'The card and rows in Sunk'],
  notFound: ['a guest no longer there', 'This guest is not on this list'],
  repliesClosed: [
    'replies closed',
    'Let them change their reply is the step; Send reminder stays and reopens nothing (sc-155983)',
  ],
  repliesClosedViewer: [
    'replies closed, Can view',
    'Replies closed on Wed, Nov 4, 2026, and no step',
  ],
  reopened: ['one reply reopened', 'They can answer until the event starts'],
  saved: ['saved', 'Back on the guest, Saved'],
  guestNeeds: [
    'Group and Needs, details',
    'sc-5519: Inês Duarte, Work, Vegetarian; Rui Duarte’s Allergy',
  ],
  guestNeedsViewer: ['Group and Needs, Can view', 'sc-5519: the group only, no Needs, no Edit'],
  needsSaved: ['Group and Needs saved', 'sc-5519: Kwame Mensah, Family, Allergy · Milk, the note'],
  linkCopied: ['link copied', 'Link copied, then Mark as invited'],
  replaceAsk: ['Replace link…', 'The Ask: Keep it, Replace link'],
  replaced: [
    'link replaced, not sent',
    'sc-203099: after Not now, and each time the details open again until it is sent',
  ],
  replacedPending: [
    'link replaced, waiting to be sent',
    'sc-203099: after Send, while no channel has sent it and one still waits',
  ],
  replacedSent: ['link replaced, sent', 'sc-203099: one channel or more sent the new link'],
  replacedNotSent: [
    'link replaced, could not send',
    'sc-203099: Send was pressed, no channel sent it and none waits',
  ],
  replacedUnknown: [
    'link replaced before the record',
    'sc-203099: Oct 19, and no record of whether the new link was sent',
  ],
  replacedViewer: ['link replaced, Can view', 'sc-203099: no Link replaced row'],
  notReplaced: ['replace failed', 'The old link still works'],
  flagged: [
    'link reached the wrong person',
    'sc-55558: the notice under the card, with Replace link…',
  ],
  flaggedReplaceAsk: ['Replace link… from the notice', 'The Ask: Keep it leaves the notice'],
  flaggedReplaced: [
    'replaced from the notice',
    'The notice gone, Link replaced, focus on Replace link…',
  ],
  flaggedNotReplaced: ['replace from the notice failed', 'The line under the notice, which stays'],
  flaggedViewer: ['wrong person, Can view', 'No notice, no link rows'],
  copyFailed: ['copy failed', 'Not copied, under Copy invitation link, to try again'],
  copyFailedPt: [
    'copy failed, in Portuguese',
    'The longest line wraps under Copy invitation link and is never cut',
  ],
  draftLink: ['a Draft event’s guest', 'Invitation with Replace link… alone; no Send reminder'],
  pausedLink: [
    'a Paused event’s guest',
    'Why nobody can be invited, and Replace link…; replied, and no Record a reply (sc-203067)',
  ],
  pausedNotYet: [
    'a Paused event’s guest, not yet invited',
    'sc-203067: Ifeoma Obi, no Record a reply and no copy-and-mark line, on the card or in Invitation',
  ],
  pausedReopened: [
    'a Paused event’s guest, reply reopened',
    'sc-203067: Ayo Lawal, still no Record a reply; Send reminder stays',
  ],
  pausedClosed: [
    'a Paused event’s guest, replies closed',
    'sc-203670: Replies closed on Wed, Nov 4, 2026, the Reply by day, and Let them change their reply; no Record a reply, before or after',
  ],
  pausedClosedNow: [
    'a Paused event’s guest, after Close replies now',
    'sc-203670: Replies closed on Tue, Nov 3, 2026, the day the host closed them',
  ],
  pausedClosedViewer: [
    'a Paused event’s guest, replies closed, Can view',
    'sc-203670: the same sentence, and no step',
  ],
  markAsInvited: ['Mark as invited', 'How did you invite them?, nothing chosen'],
  markRefused: ['Mark as invited refused', 'Choose how you invited them'],
  marked: ['marked as invited', 'Invited by Folake Adeyemi, WhatsApp, Nov 3'],
  recordedNotYet: [
    'a reply that invited them',
    'sc-52829: Bisi Adewale, Coming, Invited when they replied, Nov 3',
  ],
  markNotSaved: ['Mark as invited failed', 'Still Not yet invited'],
  invitedByMessage: ['invited by Soirely’s message', 'Marta Silva: no Mark as not invited'],
  invitedWhenReplied: ['invited when they replied', 'Ngozi Eze: no Mark as not invited'],
  unmarked: ['marked as not invited', 'Dr Emeka Nwosu back to Not yet invited'],
  unmarkRefused: ['Mark as not invited refused', 'They replied first, so they stay invited'],
  unmarkNotSaved: ['Mark as not invited failed', 'Still invited, try again'],
  finished: ['a Finished event', 'Nobody can be invited: the line, no mark, no Copy'],
  languageNotSet: ['Language not set', 'Details: what the page and messages fall back to'],
  languageSet: ['Language set', 'Details: Sophie Laurent, Français'],
  languageGuestChose: ['the guest chose', 'Inês Duarte chose Português, and that wins'],
  greetAs: ['Greet as', 'Details: Bisi Adewale, Messages greet them as “Auntie Bisi”'],
  greetAsSpaces: ['Greet as, only spaces', 'Saved: Messages greet them by their full name'],
  greetAsViewer: ['Greet as, Can view', 'The Greet as row, and no Edit'],
  whatsAppNone: [
    'WhatsApp, not agreed',
    'Kwame Mensah: Has not agreed to WhatsApp, The guest agreed to WhatsApp',
  ],
  whatsAppRecorded: [
    'WhatsApp recorded',
    'Saved: Agreed to WhatsApp in person, recorded by Folake Adeyemi on Nov 3',
  ],
  whatsAppGuestAgreed: ['WhatsApp, agreed on their page', 'Lucía Ortega, Nov 2'],
  whatsAppOptedOut: ['WhatsApp, opted out', 'Sophie Laurent: Unsubscribed from WhatsApp on Nov 1'],
  whatsAppNoMobile: ['WhatsApp, no mobile number', 'Inês Duarte: no WhatsApp row'],
  whatsAppViewer: ['WhatsApp, Can view', 'Kwame Mensah: no contact details, no WhatsApp row'],
  optOutEmail: ['Opt-outs, email', 'Kwame Mensah: Unsubscribed from email on Oct 22'],
  optOutTexts: [
    'Opt-outs, texts',
    'Kwame Mensah: Unsubscribed from texts on Oct 29, then the WhatsApp row',
  ],
  optOutTextsWhatsApp: [
    'Opt-outs, texts and WhatsApp',
    'Sophie Laurent: two lines, one closing sentence',
  ],
  optOutAll: ['Opt-outs, all three', 'Sophie Laurent: email, texts and WhatsApp'],
  optOutNoMobile: ['Opt-outs, no mobile number', 'Inês Duarte: the email’s line only'],
  optOutViewer: ['Opt-outs, Can view', 'Kwame Mensah: no contact details, no opt-out line'],
  askAgain: [
    'Not sure yet, asked again',
    'sc-1363: Lucía Ortega will be asked again Nov 1, Folasade asked again Oct 23',
  ],
  askAgainWont: ['Not sure yet, not asked again', 'sc-1363: Lucía Ortega won’t be asked again'],
  receiptSending: [
    'Reply received: Sending…',
    'sc-4328: the row under Kwame Mensah’s answer as the receipt goes, at 09:41',
  ],
  receiptSent: ['Reply received: Sent', 'sc-4328: Sent, accepted with no report yet, its own tick'],
  receiptDelivered: [
    'Reply received: Delivered',
    'sc-4328: Delivered · Nov 3, 09:36, with no action and no answer',
  ],
  receiptRead: ['Reply received: Read', 'sc-4328: Read, the provider’s report, Delivered’s shape'],
  receiptSpam: [
    'Reply received: Reported as spam',
    'sc-4328: Reported as spam, the provider’s report, Delivered’s shape',
  ],
  receiptSpamFr: [
    'Reply received in French: Signalé comme spam',
    'sc-4328: the longest state line, Signalé comme spam · 3 nov., 09:39, as it wraps',
  ],
  receiptBounced: [
    'Reply received: Bounced',
    'sc-4328: Bounced, the provider’s reason under it, as Who it reached shows it',
  ],
  receiptFailed: ['Reply received: Failed', 'sc-4328: Failed, with Bounced’s shape'],
  receiptOptedOut: [
    'Reply received: Not sent, Unsubscribed',
    'sc-4328: Not sent with its reason, beside sc-3969’s Unsubscribed from email in Details',
  ],
  receiptNoEmail: [
    'Reply received: Not sent, No email address',
    'sc-4328: Lucía Ortega, who has no email address',
  ],
  receiptTwo: [
    'two receipts',
    'sc-4328: a change after the first went sends another; each its own row, newest first',
  ],
  receiptWaiting: [
    'a change in its 5 minutes',
    'sc-4328: no row for it yet, the earlier receipt’s row stays',
  ],
  receiptLoading: ['Kwame Mensah loading', 'sc-4328: the card and rows in Sunk'],
  receiptFr: [
    'Reply received in French',
    'sc-4328: Réponse reçue, Non envoyé and Rejeté at their length',
  ],
  receiptPt: [
    'Reply received in Portuguese',
    'sc-4328: Resposta recebida, Não enviado and Devolvido at their length',
  ],
  replyFromLink: [
    'where a reply came from',
    'sc-1291: Sophie Laurent from the email link, Camille Dubois from the page',
  ],
  replyFromWhatsApp: [
    'where a reply came from: WhatsApp',
    'sc-46343: Kwame Mensah from the WhatsApp button, his first tap starting his conversation; Sophie Laurent from the WhatsApp link',
  ],
  replyFromReminderButton: [
    'where a reply came from: the WhatsApp reminder button',
    'sc-187551: Kwame Mensah, Not coming · replied Nov 3 · from the WhatsApp reminder button',
  ],
  replyFromReminderLink: [
    'where a reply came from: the WhatsApp reminder link',
    'sc-187551: Sophie Laurent, Coming sent after the reminder’s Yes link · from the WhatsApp reminder link',
  ],
  replyFromReminderButtonEs: [
    'the WhatsApp reminder button, in Spanish',
    'sc-187551: No viene · respondió el 3 nov · desde el botón del recordatorio de WhatsApp, as it wraps',
  ],
  replyFromReminderLinkEs: [
    'the WhatsApp reminder link, in Spanish',
    'sc-187551: Viene · respondió el 12 oct · desde el enlace del recordatorio de WhatsApp, as it wraps',
  ],
  remindMaybe: [
    'no Send reminder: Not sure yet',
    'sc-155983: Chief Mrs Folasade Okonkwo-Williams replied, so her card has no Send reminder',
  ],
  remindNotComing: [
    'no Send reminder: Not coming',
    'sc-155983: Camille Dubois replied, so her card has no Send reminder',
  ],
  remindWalkIn: [
    'no Send reminder: a walk-in',
    'sc-155983: Kofi Asante arrived on the night and was never invited',
  ],
  remindPaused: [
    'Send reminder on a Paused event',
    'sc-155983: Ayo Lawal has no reply; a paused event can still send, and has no Record a reply (sc-203067). New message is drawn on the wedding',
  ],
  remindFinished: [
    'Send reminder, finished 30 days ago or less',
    'sc-155983: the wedding finished Nov 7; Dr Emeka Nwosu still has Send reminder',
  ],
  remindLongFinished: [
    'no Send reminder: finished over 30 days ago',
    'sc-155983: Dec 8, more than 30 days after the wedding; nothing can be sent, so no Send reminder',
  ],
  household: [
    'a household',
    'sc-5223: the Chief case, Answered as a household, Household · 3 of 4 coming, Chief Okonkwo-Williams first and Not coming',
  ],
  householdNotComing: ['a household, Not coming', 'sc-5223: everyone Not coming, 0 of 4 coming'],
  householdNotSure: [
    'a household, Not sure yet',
    'sc-5223: the invitation holder Not sure yet, the three Held',
  ],
  conversationWaiting: [
    'their conversation, their question waiting',
    'sc-3976: Inês Duarte, 3 messages; her question · Their page · Waiting',
  ],
  conversationStopped: [
    'their conversation, a STOP after their question',
    'sc-3976: Kwame Mensah, 2 messages; his question · SMS · Waiting, the STOP line not counted',
  ],
  conversationTold: [
    'their conversation, an answer told on two channels',
    'sc-3976: Lucía Ortega, 2 messages; the answer · Email and WhatsApp · Delivered',
  ],
  conversationMixed: [
    'their conversation, an answer: email bounced, WhatsApp delivered',
    'sc-3976: Lucía Ortega, 2 messages; the answer · WhatsApp · Delivered, the bounced email not named',
  ],
  guestAtRest: [
    'a guest’s page at rest, on a phone',
    'sc-215926: nothing reloading; where Refreshing… does not fit whole beside ‹ Guests, its line under the row is kept, empty',
  ],
  guestAtRestPt: [
    'a guest’s page at rest, in Portuguese',
    'sc-215926: as at rest, with ‹ Convidados and Assistente',
  ],
  guestRefreshing: [
    'a guest’s page, Refreshing…',
    'sc-215926: beside ‹ Guests where both fit whole, else on the line kept under the row; ‹ Guests, Assistant, the bell and the details stay where they are at rest',
  ],
  guestRefreshingPt: ['a guest’s page, A atualizar…', 'sc-215926: as Refreshing…, in Portuguese'],
  edit: ['Edit guest', 'sc-1468’s fields filled in, the keys up'],
  editErrors: ['Edit refused', 'A blank name and an email, under each field'],
  editDuplicate: ['Edit, a name on the list', 'Save anyway or Change the name'],
  editCompanions: ['Edit, companions', 'One named, one removed'],
  editMax: ['Edit, ten companions', 'Add a companion goes, and why'],
  editSeated: ['Edit, a seated companion', 'Remove Rui Duarte? The seat and the meal go'],
  editCompanionArrived: [
    'Edit, an arrived companion',
    'Rui Duarte has no Remove, and the line says why',
  ],
  editDiscard: ['Edit, Cancel with a change', 'Discard your changes?'],
  edit412: ['Edit, a colleague’s change', 'The 412: Use theirs or Keep mine'],
  editNotSaved: ['Edit failed', 'What was typed stays'],
  editOffline: ['Edit offline', 'Nothing saved, nothing lost: the new group and the needs kept'],
  languageEdit: ['Edit, the guest chose', 'Español kept and editable, the note under it'],
  greetAsEmpty: ['Edit, Greet as empty', '0 of 60 and the hint, the keys up'],
  greetAsEdit: ['Edit, Greet as', '“Auntie Bisi”, 11 of 60'],
  greetAsLong: ['Edit, Greet as too long', '61 of 60, Save refused under the field'],
  editGroup: [
    'Edit, the Group picker',
    'sc-5519: No group, the four with their people, the keys up',
  ],
  groupBlank: ['Edit, Group, return with nothing typed', 'Enter a name for the group.'],
  groupTooLong: ['Edit, Group, a name too long', 'Up to 60 characters, no Create'],
  groupNew: ['Edit, Group, a new group', 'Family is a new group. It’s made when you save.'],
  groupTaken: [
    'Edit, Group, taken on Save',
    'There is already a group called Family. Nothing saved',
  ],
  groupLimit: ['Edit, Group, 50 groups', 'Choose one, or use Soirely on the web to delete one'],
  needsEmpty: ['Edit, Needs, none recorded', 'The section closed: None recorded'],
  needsOpen: ['Edit, Needs, open', 'Allergies first, Diet, Access, the Private note'],
  needsFilled: ['Edit, Needs, recorded', 'Closed: the chips, Allergy first'],
  otherBlank: ['Edit, Other allergy with no words', 'Say which, and the section opens'],
  otherTooLong: ['Edit, Other over 100', 'Shorten it to 100 characters or fewer.'],
  noteTooLong: ['Edit, Private note over 500', 'Shorten the note to 500 characters or fewer.'],
  companionNeeds: ['Edit, a companion’s needs', 'Rui Duarte’s Their needs: Allergy · Sesame'],
  otherTick: [
    'Edit, ticking Other',
    'sc-190502: Needs and Rui Duarte’s Their needs open, no Other ticked; a tick of Other puts the cursor in its box',
  ],
  otherDrafts: [
    'Edit, two Other drafts',
    'sc-190502: Other allergy “Kiwi” ticked; Diet’s Other unticked, “No pork” kept for a retick',
  ],
  otherSaved: [
    'Edit, an Other already saved',
    'sc-190502: Other allergy “Kiwi” ticked as saved, the keys down until a tick or a tap',
  ],
  editHousehold: [
    'Edit, a household',
    'sc-5223: no Invited as a household here; remove two and the third is refused',
  ],
  editHouseholdRefused: [
    'Edit, a household, Remove refused',
    'sc-5223: Mrs Adaeze Okonkwo-Williams is the last on Coming; the refusal under her',
  ],
  record: ['Record a reply', 'Nothing chosen when it opens'],
  recordRefused: ['Record a reply refused', 'Choose their reply, and how they told you'],
  recordComing: ['Record a reply, Coming', 'By phone, with their companion'],
  recordReplace: ['replacing their own reply', 'Ngozi Eze replied themselves'],
  recordNotSaved: ['Record a reply failed', 'Nothing changed, the choices kept'],
  recordNotYet: ['Record a reply, not yet invited', 'sc-52829: Bisi Adewale, saving invites them'],
  recordAlone: [
    'Record a reply, no companions',
    'sc-203100: Nadia Haddad named at the top, without Invitation holder',
  ],
  recordLongName: [
    'Record a reply, a long name with a title',
    'sc-203100: Chief Mrs Folasade Okonkwo-Williams in full, wrapping',
  ],
  recordHousehold: [
    'Record a reply, a household',
    'sc-5223: Coming, Chief Okonkwo-Williams first and unticked, the three ticked',
  ],
  recordHouseholdRefused: [
    'Record a reply, a household, nobody ticked',
    'sc-5223: Tick who is coming, or choose Not coming. Nothing sent',
  ],
  recordHouseholdOffline: [
    'Record a reply, a household, offline',
    'sc-5223: You are offline. Nothing was saved. The ticks kept',
  ],
  whatsAppAgree: ['Agreed to WhatsApp', 'How?, nothing picked'],
  whatsAppAgreeBlank: ['Agreed to WhatsApp refused', 'Choose how they agreed, focus on In person'],
  whatsAppAgreePicked: ['Agreed to WhatsApp, picked', 'In person'],
  whatsAppNotSaved: ['Agreed to WhatsApp failed', 'Nothing changed, the pick kept'],
  add: ['Add guest', 'From contacts first, the keys up'],
  addRefused: ['Add guest refused', 'A blank name, a number too short'],
  addDuplicate: ['Add guest, a name on the list', 'Add anyway or Change the name'],
  addNameOne: [
    'Add guest, one person with the name',
    'sc-202199: View guest details opens Marta Silva; ‹ Add guest comes back to the warning and the whole draft',
  ],
  addNameCompanion: [
    'Add guest, one companion with the name',
    'sc-202199: Rui Duarte comes with Inês Duarte; View guest details opens hers',
  ],
  addNameSeveral: [
    'Add guest, two people with the name',
    'sc-202199: a guest and a companion are both Marta Silva; no way to open either',
  ],
  addNameRemoved: [
    'Add guest, the person with the name removed since',
    'sc-202199: View guest details finds This guest is not on this list; back to the draft with no warning',
  ],
  addNameEs: ['Add guest, a name on the list, in Spanish', 'sc-202199: the warning alone'],
  addNameFr: ['Add guest, a name on the list, in French', 'sc-202199: the warning alone'],
  addNamePt: ['Add guest, a name on the list, in Portuguese', 'sc-202199: the warning alone'],
  addMatchEmail: [
    'Add guest, an email address on the list',
    'sc-202200: Adjoa Mensah with an address already there; Back to editing or Add anyway',
  ],
  addMatchMobile: [
    'Add guest, a mobile number on the list',
    'sc-202200: 07700 900412 typed, +44 7700 900412 on the list; Mobile number alone is named',
  ],
  addMatchBoth: ['Add guest, both on the list', 'sc-202200: one guest has both; each field once'],
  addMatchSplit: [
    'Add guest, both on the list, two guests',
    'sc-202200: the address is one guest’s, the number another’s; the same warning',
  ],
  addMatchShared: [
    'Add guest, a number two guests share',
    'sc-202200: the same warning as one guest’s, with no count',
  ],
  addMatchName: [
    'Add guest, a name and an email address on the list',
    'sc-202200: one warning, Full name first',
  ],
  addMatchReturned: [
    'Add guest, back to editing',
    'sc-202200: companions, needs and the private note kept, the keys up on Email address',
  ],
  addMatchEs: ['Add guest, all three on the list, in Spanish', 'sc-202200: the warning alone'],
  addMatchFr: ['Add guest, all three on the list, in French', 'sc-202200: the longest heading'],
  addMatchPt: ['Add guest, all three on the list, in Portuguese', 'sc-202200: the warning alone'],
  added: ['added', 'Bimpe Adeyemi added; the form cleared'],
  addNotAdded: ['Add guest failed', 'Everything typed is kept'],
  addOffline: ['Add guest offline', 'Nothing saved, the form kept'],
  addDiscard: ['Add guest, Cancel with a name typed', 'Discard your changes?'],
  addChecking: [
    'Add guest, checking after a lost answer',
    'sc-190497: Bimpe Adeyemi and 2 companions held; Checking whether Bimpe Adeyemi was added',
  ],
  addUnconfirmed: [
    'Add guest, not confirmed',
    'sc-190497: Could not confirm; Check again, and Send again with the same details',
  ],
  addUnconfirmedNoResend: [
    'Add guest, not confirmed, no safe resend',
    'sc-190497: Could not confirm; Check again only',
  ],
  addCheckRefused: [
    'Add guest, the check found it refused',
    'sc-190497: Not added. Nothing was saved; the form back with both companions kept',
  ],
  addCheckRefusedSame: [
    'Add guest refused, a name on the list',
    'sc-190497: Marta Silva refused; the refusal shows, not Add anyway',
  ],
  addConfirmed: [
    'Guests, the check found it added',
    'sc-190497: Back on Guests; Bimpe Adeyemi added, listed once',
  ],
  addConfirmedSame: [
    'Guests, added beside a same name',
    'sc-190497: Back on Guests; a second Marta Silva, Full name only',
  ],
  picker: ['From contacts, iOS', 'The system picker, many at once'],
  androidPick: ['From contacts, Android', 'Choose people, after the permission'],
  androidNone: ['Choose people, nobody ticked', 'Tick at least one person'],
  androidRefused: ['contacts refused', 'One person at a time, never asked again'],
  languageAdd: ['Add guest, a language', 'Lucas Moreau, Français'],
  addGroupNeeds: ['Add guest, Group and Needs', 'sc-5519: Work, Allergy · Peanuts, Vegan'],
  addOtherTick: [
    'Add guest, ticking Other',
    'sc-190502: Needs and Kofi Owusu’s Their needs open, nothing ticked; a tick of Other puts the cursor in its box',
  ],
  review: ['the review list', '3 to fix: a number, an email, no name; 1 already on the list'],
  reviewPressed: ['Add pressed with rows to fix', 'Fix or remove 3 rows to continue'],
  chooseNumber: ['several numbers', 'Choose a number; only that one kept'],
  roomLeft: ['near the plan limit', 'Room for 6 more on your plan'],
  overLimit: ['past the plan limit', 'sc-3930’s block, before pressing; sc-181860: Solo named'],
  overLimitAsk: ['past the limit, no plan rights', 'Solo named above Ask an owner (sc-181860)'],
  ownerAsked: ['an owner asked', 'The owner has been sent the link to Compare plans'],
  limitRefused: ['pressed past the limit', 'Refused, nothing added, the list kept, Solo named'],
  overLimitRaised: [
    'past the limit raised by Soirely support',
    'sc-169213: 149 listed, 3 picked, raised to 150 until Friday 18 Dec; before pressing',
  ],
  limitRefusedRaised: [
    'pressed past the raised limit',
    'sc-169213: Not added, raised to 150 until Friday 18 Dec, Free’s 100 after',
  ],
  atCeiling: [
    'past the 10,000 ceiling',
    'sc-181860: 9,980 listed, 23 picked with 3 places; no plan named, no plan action, for any role',
  ],
  ceilingRefused: [
    'pressed past the ceiling',
    'sc-181860: event_capacity_reached, Not added, the list kept, no plan named',
  ],
  adding: ['adding', 'Adding 23 guests: every row or none'],
  contactsFailed: ['adding failed', 'Nothing created, the list as it was'],
  contactsOffline: ['adding offline', 'The list kept for later'],
  contactsDiscard: ['Cancel with people picked', 'Discard 23 picked people?'],
  allRemoved: ['every row removed', 'Nobody added, Pick from contacts'],
  over250: ['more than 250 picked', 'The first 250, and why'],
  pasteListNothing: [
    'Add guest, nothing to paste',
    'sc-171839: Nothing to paste beside Paste a list, read out; nothing opens',
  ],
  pasted: [
    'Pasted list',
    'sc-171839: the worked example’s seven rows: the greeting, Tunde Ade with 2 places, row 6 to fix, Uncle Segun joined',
  ],
  pastedTwo: [
    'Pasted list, a line with two numbers',
    'sc-171839: Aunty Bisi’s two numbers, the first kept until another is chosen',
  ],
  pastedDiscard: ['Pasted list, Cancel', 'Discard 7 pasted rows?'],
  pasted250: [
    'Pasted list, more than 250 lines',
    'sc-171839: the first 250, ending at Guest 250, and where to paste from next',
  ],
  pastedRemoved: [
    'Pasted list, every row removed',
    'Nobody was added; no Add button, Cancel goes back to Add guest',
  ],
  pastedOverLimit: [
    'Pasted list, past the plan limit',
    'sc-181860: 95 listed and 9 pasted, the wall names Solo; the plan cannot be changed in the app',
  ],
  pastedOverLimitAsk: [
    'Pasted list, past the limit, no plan rights',
    'sc-181860: Solo named above Ask an owner',
  ],
  pastedLimitRefused: [
    'Pasted list, pressed past the limit',
    'sc-181860: Not added, the list kept, Solo named',
  ],
  pastedAtCeiling: [
    'Pasted list, past the 10,000 ceiling',
    'sc-181860: 9,995 listed and 9 pasted; no plan named, no plan action',
  ],
  pastedCeilingRefused: [
    'Pasted list, pressed past the ceiling',
    'sc-181860: event_capacity_reached, Not added, the list kept, no plan named',
  ],
  reviewLongName: ['a name past 200 characters', 'Shorten the name to 200 characters or fewer'],
  overview: ['Overview, the counts', 'Six counts, each opening its guests'],
  overviewLoading: ['Overview, counts loading', 'The words stay, the numbers grey'],
  overviewFailed: ['Overview, counts failed', 'Guest numbers didn’t load'],
  overviewNone: ['Overview, nobody invited', 'One line, no zeros'],
  overviewViewer: ['Overview without guests.read', 'No guest numbers at all'],
  export: ['Export', 'sc-3784: This view and All guests both 156, Excel, then Share'],
  exportNarrowed: ['Export, a narrowed view', 'This view (21 people), Filter: No reply'],
  exportEmpty: ['Export, an empty view', 'Nothing in this view to export; All guests chosen'],
  exportCsv: ['Export, CSV', 'The file name ends .csv'],
  exportNoNeeds: ['Export without guests.manage', 'No Allergies, Diet or Access, and why'],
  exportPreparing: ['Export, preparing', 'Preparing the file…, busy'],
  exportFailed: ['Export failed', 'Nothing was shared; Share is the retry'],
  exportShare: ['Export, the share sheet', 'The system’s own sheet, with the file'],
  exportOffline: ['Export offline', 'Export needs a connection in its place'],
  exportDropped: ['Export, the connection dropped', 'Share refused: Nothing was exported.'],
  exportGrantView: ['Export, Can view grant', 'No Export, no Add guest'],
  exportSearched: [
    'Export after a search, at any size',
    'sc-72136: Export guests whole at its title size, Cancel beside it only where its longest word fits, else under it; from the eighth step the note and Share scroll',
  ],
  exportSearchedPt: [
    'Exportar after a search, in Portuguese',
    'sc-72136: as exportSearched, in Portuguese: Exportar convidados whole, Cancelar under it at the largest sizes, Filtro: Todos · pesquisa «okon»',
  ],
  exportLongName: [
    'Export, an event named with one long word',
    'sc-72136: #AdeolaAndKwameForever2026 in the file name continues on the next line at the largest sizes, never cut',
  ],
  exportLongNamePt: [
    'Exportar, an event named with one long word, in Portuguese',
    'sc-72136: as exportLongName, in Portuguese: the file name wraps inside the word, nothing cut',
  ],
  paste: [
    'Paste a reply',
    'sc-54450: iOS’s Paste, or Paste a reply on Android, under Find a guest',
  ],
  pasteNothing: [
    'Paste a reply, nothing to paste',
    'Android: Nothing to paste beside it, read out; iOS greys its own Paste',
  ],
  pasteClosed: [
    'Paste a reply, replies closed',
    'As Replies closed: no Paste; a guest offers Let them change',
  ],
  whose: [
    'Whose reply is this?',
    'Their message, Find a guest, the 5 waiting, newest invite first',
  ],
  whoseLong: ['Whose reply, a long message', 'Six lines and …, then Show all'],
  whoseAll: ['Whose reply, Show all', 'The whole message'],
  whoseSearch: ['Whose reply, a search', '“okon” finds Folasade, who said Not sure yet'],
  whoseNone: ['Whose reply, no guests match', '“bisi” is not yet invited, so not found'],
  whoseEveryone: ['Whose reply, nobody waiting', 'Everyone you invited has replied'],
  whoseOffline: ['Whose reply offline', 'The list as last loaded; Save is refused'],
  fromMessage: ['Record a reply from a message', 'The quote above, By message chosen, no reply'],
  fromMessageBlank: ['From a message, no reply', 'Choose their reply. on Save'],
  fromMessageOffline: ['From a message, offline', 'Nothing was saved; choices and quote kept'],
  fromMessageSaved: ['From a message, saved', 'Back on Guests: Reply recorded'],
};

const DOOR: Record<DoorState, Board> = {
  door: [
    'the door',
    '41 of 98 arrived; Arrived, or the time and Undo. sc-202680: each table seat with its chair, Marta’s with none saved',
  ],
  doorSearch: ['searching by name', '“okon fola” finds the guest and their companion'],
  doorSearchTable: [
    'searching, two chairs at one table',
    'sc-202680: “duarte” finds Inês in Table 4, seat 7 and Rui in seat 8',
  ],
  doorArrived: ['arrived', 'Not sure yet: 42 of 99'],
  doorUndone: ['Undo arrival', 'Arrived offered again, nothing asked'],
  doorNoMatch: ['nobody matches', 'Add walk-in'],
  walkIn: ['Add walk-in', 'The typed name in its one field'],
  walkInBlank: ['a walk-in with no name', 'Enter their full name'],
  walkInDuplicate: ['the walk-in is on the list', 'Mark them arrived, or Add as someone new'],
  walkInAdded: ['walk-in added', 'Walk-in · Arrived at 18:43'],
  notRecorded: ['an arrival not sent', 'Not recorded. Try again.'],
  beforeOpen: ['before it opens', '15:20: search works, nobody marked yet'],
  ended: ['after the event', '93 of 99 arrived, read-only'],
  doorEmpty: ['nobody on the list', 'Walk-ins only'],
  mixedErased: [
    'some guests erased',
    'sc-213108: Erased guest, arrived or not, with no Arrived or Undo; Rui, whose host is erased, keeps his',
  ],
  allErased: [
    'everybody erased',
    'sc-213108: Erased guest on every row; the times stay, the names go',
  ],
  accessEnded: [
    'the event refused, with nothing else open',
    'sc-202680: This event is not available, and Continue; no list, card or ‹',
  ],
  accessEndedOther: [
    'the event refused, another event still open',
    'sc-202680: Back to the congress, the event they can still work',
  ],
  accessEndedMember: [
    'the event refused, for a member of an organisation',
    'sc-202680: Back to Events',
  ],
};

const SCAN: Record<ScanState, Board> = {
  scanning: ['scanning', 'The camera, the count, Point at the code; press the code to read it'],
  valid: [
    'a valid code',
    'Inês Duarte and Rui Duarte, each with Arrived; sc-202680: Table 4, seats 7 and 8',
  ],
  arrivedFromScan: ['Arrived pressed', 'Arrived at 18:41, Undo arrival; 42 of 98'],
  validHeld: ['a held companion', 'Held · until their host is coming'],
  validNoSection: ['a table chair in no section', 'sc-202680: Kwame Mensah, Table 7, seat 4'],
  validNoChair: [
    'a table with no chair saved',
    'sc-202680: Marta Silva, Table 6 · Garden side, no seat number',
  ],
  alreadyArrived: ['scanned twice', 'Arrived at 18:12 · Ana Souza; nothing new recorded'],
  notComingNow: ['now Not coming', 'Camille Dubois, Not coming, Arrived still there'],
  notOnList: ['not on the list', 'One answer, with Search by name'],
  offline: ['offline', 'Offline since 18:31 · 12 arrivals waiting to sync'],
  offlineValid: [
    'offline, the downloaded chair',
    'sc-202680: Inês in seat 3 as last downloaded, though the plan now has seat 7',
  ],
  offlineNotOnList: ['offline, not on the list', 'The same answer from the list on the device'],
  offlineNoList: ['offline, no list', 'Connect once to scan codes; no button'],
  cameraOff: ['the camera not allowed', 'Open Settings, or Search by name'],
  erasedScanning: [
    'some guests erased',
    'sc-213108: an erased guest’s code is not on the list; the rest scan as before',
  ],
  erasedHost: [
    'the open result’s guest erased',
    'sc-213108: Erased guest with no arrival and no action; Rui keeps Arrived',
  ],
  erasedArrived: [
    'an erased guest with a saved arrival',
    'sc-213108: Arrived at 18:12, for the guest and their companion, and no Undo arrival',
  ],
  allErasedScanning: ['everybody erased', 'sc-213108: no code is on the list'],
  accessEnded: [
    'access ended mid-shift',
    'sc-202680: This event is not available; no organisation and no other event, so Continue',
  ],
  accessEndedOther: [
    'access ended, another event still open',
    'sc-202680: Back to the congress, the event they can still work',
  ],
  accessEndedMember: ['access ended, for a member of an organisation', 'sc-202680: Back to Events'],
};

const EVENTS: readonly (readonly [string, string, string])[] = [
  [
    'events',
    'Events · the two tiles',
    'People invited and Replies in as figures; each row adds its guests',
  ],
  ['eventsFirst', 'Events · first run', 'The first-run card, no tiles'],
  ['eventsZero', 'Events · only drafts', '0, never blank'],
  ['eventsOffline', 'Events · offline', 'The last figures fetched'],
];

const UNSYNCED_REFUSALS: readonly (readonly [string, string, string])[] = [
  [
    'state=accessEnded&unsynced=1',
    '1 arrival not confirmed',
    'sc-203584: 1 offline arrival could not be confirmed as synced; ask the organiser. Continue',
  ],
  [
    'state=accessEnded&unsynced=2',
    '2 arrivals not confirmed',
    'sc-203584: 2 offline arrivals could not be confirmed as synced; ask the organiser. Continue',
  ],
  [
    'state=accessEndedOther&unsynced=2',
    '2 arrivals not confirmed, another event still open',
    'sc-203584: the same warning, over Back to the congress',
  ],
  [
    'state=accessEndedMember&unsynced=2',
    '2 arrivals not confirmed, for a member of an organisation',
    'sc-203584: the same warning, over Back to Events',
  ],
];

const ERASED_REFUSALS: readonly (readonly [string, string, string])[] = [
  ['check-in?state=mixedErased', 'Check-in · some guests erased', 'over the list'],
  ['check-in?state=allErased', 'Check-in · everybody erased', 'over the list'],
  ['scan?state=erasedScanning', 'Scan a code · scanning', 'under the count'],
  ['scan?state=erasedHost', 'Scan a code · the open result’s guest erased', 'over the result'],
  [
    'scan?state=erasedArrived',
    'Scan a code · an erased guest with a saved arrival',
    'over the result',
  ],
];

export const GUESTS_BOARDS: readonly { title: string; what: string; href: string }[] = [
  ...Object.entries(GUESTS).map(([state, [title, what]]) => ({
    title: `Guests · ${title}`,
    what,
    href: `/demo/guests?state=${state}`,
  })),
  ...Object.entries(DOOR).map(([state, [title, what]]) => ({
    title: `Check-in · ${title}`,
    what,
    href: `/demo/guests/check-in?state=${state}`,
  })),
  ...Object.entries(SCAN).map(([state, [title, what]]) => ({
    title: `Scan a code · ${title}`,
    what,
    href: `/demo/guests/scan?state=${state}`,
  })),
  {
    title: 'Guests · the list arriving, with Assistant',
    what: 'sc-200735: on iPad landscape, Assistant stands beside Export’s and the +’s Sunk shapes and does not move as the list arrives after five seconds',
    href: '/demo/events/evt-wed-4?area=guests&state=listArriving',
  },
  {
    title: 'Guests · no guests yet, with Assistant',
    what: 'sc-200735: on iPad landscape, Assistant stands at the row’s end, under the bell, where it stood while the list loaded',
    href: '/demo/events/evt-wed-4?area=guests&state=first',
  },
  {
    title: 'Guests · failed, with Assistant',
    what: 'sc-200735: on iPad landscape, Assistant stands in the same place, and stays there as Try again brings the list',
    href: '/demo/events/evt-wed-4?area=guests&state=failed',
  },
  {
    title: 'Scan a code · offline, 1 waiting',
    what: '1 arrival waiting to sync',
    href: '/demo/guests/scan?state=offline&waiting=1',
  },
  {
    title: 'Scan a code · offline, nothing waiting',
    what: 'Offline since 18:31 alone',
    href: '/demo/guests/scan?state=offline&waiting=0',
  },
  {
    title: 'Check-in · nobody seated yet',
    what: 'No seat line on any row, as before seating (sc-60684)',
    href: '/demo/guests/check-in?state=door&seats=none',
  },
  {
    title: 'Scan a code · nobody seated yet',
    what: 'Inês and Rui with no seat line (sc-60684)',
    href: '/demo/guests/scan?state=valid&seats=none',
  },
  ...UNSYNCED_REFUSALS.flatMap(([query, title, what]) => [
    { title: `Check-in refused · ${title}`, what, href: `/demo/guests/check-in?${query}` },
    { title: `Scan a code refused · ${title}`, what, href: `/demo/guests/scan?${query}` },
  ]),
  ...ERASED_REFUSALS.flatMap(([path, title, where]) => [
    {
      title: `${title}, 1 arrival refused`,
      what: `sc-213108: 1 offline arrival was not recorded, ${where} until Got it`,
      href: `/demo/guests/${path}&refused=1`,
    },
    {
      title: `${title}, 2 arrivals refused`,
      what: `sc-213108: 2 offline arrivals were not recorded, ${where} until Got it`,
      href: `/demo/guests/${path}&refused=2`,
    },
  ]),
  ...EVENTS.map(([state, title, what]) => ({ title, what, href: `/demo/events?state=${state}` })),
];

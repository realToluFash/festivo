/** sc-3976's refusals, waits and conversation lines, in l10n's English (#45411 to #45428, #45485). */
export const NW = {
  cannotTell: 'Your answer goes on {{name}}’s page. Soirely cannot tell them by {{channel}}.',
  tellNowBy: 'Tell them now by:',
  noOther:
    'No other channel can tell them now. They see your answer when they next open their page.',
  textedStopOn: 'Texted STOP on {{date}} at {{time}}. Texting START brings texts back.',
  noTemplate: 'Soirely’s WhatsApp message cannot be sent in {{language}} at the moment.',
  reportedSpam: 'Reported an earlier email as spam',
  reportedAsSpam: 'Reported as spam',
  unavailableIn: 'WhatsApp message unavailable in {{language}}',
  windowRanOut:
    'Nothing was sent. The 24 hours after their last WhatsApp message ran out while you were writing.',
  sendAgainTemplate: 'Send again to tell them with Soirely’s approved WhatsApp message.',
  whatsAppWaitsUntil: 'This WhatsApp message waits until {{time}}, their time.',
  textWaitsUntil: 'This text waits until {{time}}, their time.',
  waitingUntil: 'Waiting until {{time}}, their time',
  stoppedTexts: '{{guest}} stopped receiving SMS',
  startedTexts: '{{guest}} started receiving SMS again',
  textedStop: 'Texted STOP',
  stoppedWhatsApp: '{{guest}} stopped WhatsApp',
  attachmentsNotKept_one: '{{count, number}} attachment not kept',
  attachmentsNotKept_other: '{{count, number}} attachments not kept',
  sharedBy: '{{number}} · shared by {{count, number}} guests',
  sendersToMove: '{{count, number}} senders matched by hand or shared',
  whichSender: 'Which sender?',
  senderByHand: '{{channel}} · matched by hand',
  senderShared: '{{channel}} · shared by {{count, number}} guests',
  moveHint:
    'Existing and future messages from {{address}} will move to {{name}} in this event. The guest’s contact details stay the same.',
  moveHintEmail:
    'Existing and future messages from this email address will move to {{name}} in this event. The guest’s contact details stay the same.',
  moveHintNumber:
    'Existing and future messages from this phone number will move to {{name}} in this event. The guest’s contact details stay the same.',
  senderEmail: 'Email address',
  senderNumber: 'Phone number',
  senderEmailNth: 'Email address {{n, number}}',
  senderNumberNth: 'Phone number {{n, number}}',
  senderLast: '{{line}} · last message at {{time}}',
  matchHintNoAddress:
    'Future emails from this sender will go to {{name}}’s conversation in this event. The guest’s contact details stay the same.',
  matchedLineNoAddress: 'Matched to {{name}} by {{by}}. Later emails from this sender land here.',
  shareNumberLast:
    '{{count, number}} guests share this number. Soirely matched it to {{guest}}, the one it last messaged there.',
  shareNumberNewest:
    '{{count, number}} guests share this number. Soirely matched it to {{guest}}, the guest added most recently.',
  unknownSender: 'Unknown sender',
  unnamedGuest: 'Unnamed guest',
  answerOnPage: 'Your answer goes on {{name}}’s page.',
  noChannel: 'No channel can tell them. They see your answer when they next open their page.',
  answerLineNoName: 'Your answer goes on their page. Soirely tells them by {{channel}}.',
  answerOnPageNoName: 'Your answer goes on their page.',
  cannotTellNoName: 'Your answer goes on their page. Soirely cannot tell them by {{channel}}.',
  couldNotMatch: 'Soirely could not match this sender to a guest.',
  today: 'Today',
  changeGuestFr: 'Changer d’invité',
  markAsDoneFr: 'Marquer comme terminée',
} as const;

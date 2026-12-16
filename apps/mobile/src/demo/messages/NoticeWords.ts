/** sc-3976's refusals, waits and conversation lines, in l10n's English (#45411 to #45428, #45485), beside the web demo's. */
export const NW = {
  tellNowBy: 'Tell them now by:',
  noOther:
    'No other channel can tell them now. They see your answer when they next open their page.',
  reportedSpam: 'Reported an earlier email as spam',
  reportedAsSpam: 'Reported as spam',
  windowRanOut:
    'Nothing was sent. The 24 hours after their last WhatsApp message ran out while you were writing.',
  sendAgainTemplate: 'Send again to tell them with Soirely’s approved WhatsApp message.',
  unknownSender: 'Unknown sender',
  couldNotMatch: 'Soirely could not match this sender to a guest.',
  onlyManage: 'Only someone who can change Messages can send.',
  noChannel: 'No channel can tell them. They see your answer when they next open their page.',
  unnamedGuest: 'Unnamed guest',
};

export const sayNotice = {
  answerLineNoName: (channel: string) =>
    `Your answer goes on their page. Soirely tells them by ${channel}.`,
  goesOnPage: (name: string) => `Your answer goes on ${name}’s page.`,
  goesOnTheirPage: 'Your answer goes on their page.',
  cannotTell: (name: string, channel: string) =>
    name === NW.unnamedGuest
      ? `Your answer goes on their page. Soirely cannot tell them by ${channel}.`
      : `Your answer goes on ${name}’s page. Soirely cannot tell them by ${channel}.`,
  textedStopOn: (date: string, time: string) =>
    `Texted STOP on ${date} at ${time}. Texting START brings texts back.`,
  noTemplate: (language: string) =>
    `Soirely’s WhatsApp message cannot be sent in ${language} at the moment.`,
  unavailableIn: (language: string) => `WhatsApp message unavailable in ${language}`,
  waitsUntil: (whatsApp: boolean, time: string) =>
    whatsApp
      ? `This WhatsApp message waits until ${time}, their time.`
      : `This text waits until ${time}, their time.`,
  waitingUntil: (time: string) => `Waiting until ${time}, their time`,
  stoppedTexts: (guest: string, time?: string) =>
    time == null ? `${guest} stopped texts` : `${guest} stopped texts · ${time}`,
  stoppedWhatsApp: (guest: string, time?: string) =>
    time == null ? `${guest} stopped WhatsApp` : `${guest} stopped WhatsApp · ${time}`,
  startedTexts: (guest: string, time: string) => `${guest} started texts again · ${time}`,
  attachmentsNotKept: (count: number) =>
    count === 1 ? '1 attachment not kept' : `${count} attachments not kept`,
  sendersToMove: (count: number) => `${count} senders matched by hand or shared`,
  whichSender: 'Which sender?',
  senderByHand: (channel: string) => `${channel} · matched by hand`,
  senderShared: (channel: string, count: number) => `${channel} · shared by ${count} guests`,
  moveHint: (address: string, guest: string) =>
    `Messages from ${address}, and later ones, move to ${guest} in this event. Their own contact details don’t change.`,
  moveHintEmail: (guest: string) =>
    `Existing and future messages from this email address will move to ${guest} in this event. The guest’s contact details stay the same.`,
  moveHintNumber: (guest: string) =>
    `Existing and future messages from this phone number will move to ${guest} in this event. The guest’s contact details stay the same.`,
  senderEmail: 'Email address',
  senderNumber: 'Phone number',
  senderEmailNth: (n: number) => `Email address ${n}`,
  senderNumberNth: (n: number) => `Phone number ${n}`,
  senderLast: (line: string, time: string) => `${line} · last message at ${time}`,
  matchHintNoAddress: (guest: string) =>
    `Later emails from this sender land on ${guest} in this event. Their own contact details don’t change.`,
  matchedLineNoAddress: (guest: string, name: string) =>
    `Matched to ${guest} by ${name}. Later emails from this sender land here.`,
  sharedBy: (number: string, count: number) => `${number} · shared by ${count} guests`,
  shareNumberLast: (count: number, guest: string) =>
    `${count} guests share this number. Soirely matched it to ${guest}, the one it last messaged there.`,
};

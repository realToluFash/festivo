/** The app's To in the web's Who gets it words (sc-3957's and sc-3942's, apps/web/src/demo messagesToWords, messagesChooseWords, messagesWords); the offline lines are proposals for [en] (sc-31556). */
export const TW = {
  to: 'To',
  closeTo: 'Close To',
  allGuests: 'All guests',
  coming: 'Coming',
  hasntReplied: 'Hasn’t replied',
  chooseGuests: 'Choose guests',
  guestsWho: 'Guests who…',
  isComing: 'Is coming',
  hasReplied: 'Has replied',
  hasRepliedLine: 'Any reply: Coming, Not sure yet or Not coming',
  hasntRepliedLine: 'Invited, with no reply yet',
  isComingLine: 'Replied Coming',
  isntComing: 'Isn’t coming',
  isntComingLine: 'Replied Not coming',
  notSureYet: 'Not sure yet',
  notSureYetLine: 'Replied Not sure yet',
  isInGroup: 'Is in group',
  isInGroupLine: 'One of this event’s groups, or No group',
  inGroup: 'Is in group: {group}',
  whichGroup: 'Is in group: which group?',
  noGroup: 'No group',
  deletedGroup: '{group} (deleted)',
  deletedNote: '{group} was deleted from this event’s groups, so this condition matches nobody.',
  invited: 'Invited',
  invitedLine: 'Sent an invitation',
  notYetInvited: 'Not yet invited',
  notYetInvitedLine: 'No invitation sent yet',
  hasEmail: 'Has an email address',
  hasEmailLine: 'An email address on their record',
  hasMobile: 'Has a mobile number',
  hasMobileLine: 'A mobile number on their record',
  addCondition: 'Add a condition',
  matchEvery: 'A guest must match every condition.',
  removeCondition: 'Remove condition: {condition}',
  fromSaved: 'From your saved audience “{name}”',
  thisMessageOnly: 'Changing a condition here changes this message only.',
  counting: 'Counting…',
  guestsOne: '{count} guest',
  guestsOther: '{count} guests',
  nobodyMatches: 'Nobody matches',
  seeWho: 'See who',
  emailAddress: 'Email address',
  mobileNumber: 'Mobile number',
  noChannels: 'No email address or mobile number',
  saveThisAudience: 'Save this audience',
  noCondition:
    'Add a condition first. With none, Guests who… matches nobody, so there is nothing to send or save.',
  nobodyLine: 'Nobody matches these conditions, so there is no one to send it to.',
  deletedSend:
    'Nobody matches, because {group} was deleted. Remove that condition or choose another audience to send it.',
  chooseOne: 'Choose at least one guest.',
  nameAudience: 'Name this audience',
  nameCount: '{count} of {most} characters',
  nameHint:
    'It is saved for this event and appears first in To. The conditions are saved, not the people.',
  saveAudience: 'Save audience',
  save: 'Save',
  cancel: 'Cancel',
  nameBlank: 'Enter a name for this audience.',
  nameLong: 'A saved audience’s name can be up to 60 characters.',
  nameTaken: 'There is already a saved audience called {name}.',
  full: 'This event has 20 saved audiences, the most it can have. Delete one to save another.',
  savedSaid: 'Saved as {name}. It is with your saved audiences, at the top of To.',
  moreActions: 'More actions for {name}',
  rename: 'Rename',
  deleteEllipsis: 'Delete…',
  renameField: 'Rename “{name}”',
  renamedSaid: 'Renamed to {name}.',
  deleteAsk: 'Delete the saved audience {name}?',
  deleteLine:
    'Messages that used it keep their own conditions. No sent, scheduled or automatic message changes.',
  deleteAudience: 'Delete saved audience',
  keepIt: 'Keep it',
  deletedSaid: '{name} deleted.',
  offline: 'Offline · as of {time}',
  countOffline: 'Counting needs a connection.',
  notSavedOffline: 'Not saved. Check your connection and try again.',
  notDeletedOffline: 'Not deleted. Check your connection and try again.',
  savedNotLoaded: 'Your saved audiences did not load.',
  checkConnection: 'Check your connection and try again.',
  tryAgain: 'Try again',
  loading: 'Loading…',
} as const;

export const CHW = {
  back: 'Back to To',
  find: 'Find a guest',
  shown: '{shown} of {total} shown',
  noMatch: 'No guests match',
  clear: 'Clear',
  clearSearch: 'Clear the search',
  chosen: '{count} chosen',
  done: 'Done',
  change: 'Change',
  noEmail: 'No email address',
  bouncing: 'Address is bouncing',
  complained: 'Reported an earlier email as spam',
  notLoaded: 'The guests did not load.',
} as const;

const NUMBER = new Intl.NumberFormat('en-US');

/** A template's {names} filled in, numbers in the reader's grouping. */
export function filled(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/gu, (whole, key: string) => {
    const value = values[key];

    if (value == null) return whole;

    return typeof value === 'number' ? NUMBER.format(value) : value;
  });
}

export function guests(count: number): string {
  return filled(count === 1 ? TW.guestsOne : TW.guestsOther, { count });
}

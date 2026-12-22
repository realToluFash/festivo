export interface BandHoldsBoard {
  title: string;
  what: string;
  href: string;
}

/** sc-188919: the Offline band comes and goes with the control in use, or the row in view, held where it was; open each on a phone and a tablet, each way up, at the default text size and at one where the band's copy wraps. */
export const BAND_HOLDS_BOARDS: readonly BandHoldsBoard[] = [
  {
    title: 'Settings › Organisation · Leave Ire Events…',
    what: 'Scroll to Leave, set Soirely silent, tap Leave: the band comes and Leave stays put; Stay, then Try again with Soirely answering, and the band goes with Leave still put',
    href: '/demo/settings/organisation?as=member&reach=on',
  },
  {
    title: 'Settings › Organisation · Refreshing… moves nothing',
    what: 'At the top of the page, Airplane mode for the band, then Connection on: Refreshing… shows at the end of the title’s row, or, where the two do not fit, on the line kept for it under the title. The title keeps its size and nothing under it moves as Refreshing… comes and goes; the page moves only as the band goes',
    href: '/demo/settings/organisation?as=member&reach=on',
  },
  {
    title: 'Settings › Members › Priya · Remove from Ire Events…',
    what: 'The same on a member’s page, from Remove. Upright, where the page is too short to scroll, it starts below the band instead: ‹ Members and the bell stay clear and work, Remove moves down with the page, and all of it goes back as the band goes',
    href: '/demo/settings/members?state=priya&reach=on',
  },
  {
    title: 'Events, scrolled · airplane mode',
    what: 'Scroll partway, Airplane mode: the band comes with the rows held; Connection on, the list loads again by itself and the band goes, the rows held',
    href: '/demo/events?reach=on',
  },
  {
    title: 'Events · Try again',
    what: 'Soirely silent, pull to refresh for the band; Try again keeps the band and its time; Soirely answers, Try again clears it and moves focus to Events',
    href: '/demo/events?reach=on',
  },
  {
    title: 'Events › Drafts · reopened during an outage',
    what: 'Open Drafts and let it load, then Today, and Soirely silent there; Events, then Drafts: the drafts stay, and once the reload goes unanswered the band comes as of the first load, with Search needs a connection. Soirely answers: the list loads again by itself and the band and message go, the rows held',
    href: '/demo/events?reach=reopen',
  },
];

/** sc-197443: for 500 ms after the band goes, a tap that starts where it last showed opens nothing; the dashed dock counts the taps it ignored and says when that area takes taps again. */
export const BAND_CLEARED_BOARDS: readonly BandHoldsBoard[] = [
  {
    title: 'Settings › Members › Priya · cleared by itself',
    what: 'Phone upright. Soirely silent, tap Remove from Ire Events…, and once the check fails dismiss the Ask with the band still showing. Soirely answers: the band goes by itself about a second later. Tap the bell, where Try again was, at once: Notifications stays closed and the dock counts the tap. Once the dock says open again, tap the bell: Notifications opens',
    href: '/demo/settings/members?state=priya&reach=reopen',
  },
  {
    title: 'Settings › Members › Priya · cleared by Try again',
    what: 'The same, with Soirely answers and then Try again: the band goes about a second later. Tap the bell at once: nothing opens. Hold a finger on Try again until the band goes and lift it: nothing opens. Remove, outside the band’s area, works from the first clear frame',
    href: '/demo/settings/members?state=priya&reach=on',
  },
  {
    title: 'Events · inside and outside',
    what: 'At the top of the list, Airplane mode for the band, then Connection on: the band goes by itself about a second later. Inside: the control now where Try again was (the bell on a phone, on its side as upright; New event on a tablet upright; the bell at the title row’s end on a tablet on its side) opens nothing until the dock says open again. Outside: the first event’s card opens it from the first clear frame',
    href: '/demo/events?reach=on',
  },
];

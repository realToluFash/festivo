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

export interface BarsAndTabsBoard {
  title: string;
  what: string;
  href: string;
}

/** sc-190505's states: the phone's shared top bar at the top and scrolled, its bottom tab bar, and the iPad's event tab row fitting and overflowing at each end. */
export const BARS_AND_TABS_BOARDS: readonly BarsAndTabsBoard[] = [
  {
    title: 'Top bar, at the top',
    what: 'Phone: Today, Assistant and the bell over the page with no backdrop; the first card starts 16 below the bar',
    href: '/demo/bars-and-tabs?state=top',
  },
  {
    title: 'Top bar, scrolled',
    what: 'Phone: the page under the bar; one backdrop across it with a hairline under, nothing showing between the buttons; scroll back up and it goes',
    href: '/demo/bars-and-tabs?state=scrolled',
  },
  {
    title: 'Bottom tab bar',
    what: 'Phone: the highlight inset 4 inside the bar, its corners following the bar’s, labels at 11; the bar sits nearer the home indicator and clears it',
    href: '/demo/bars-and-tabs?state=tabs',
  },
  {
    title: 'iPad event tabs, fitting',
    what: 'iPad upright: a member’s four areas fit, every label whole, no cue; switch the language',
    href: '/demo/bars-and-tabs?state=fits',
  },
  {
    title: 'iPad event tabs, start',
    what: 'iPad upright: all ten areas, at the start; a cue at the right edge, the tab under it faded rather than cut',
    href: '/demo/bars-and-tabs?state=start',
  },
  {
    title: 'iPad event tabs, end',
    what: 'iPad upright: scrolled to the end; the cue at the left edge only. Swipe or press a cue to move a view’s width',
    href: '/demo/bars-and-tabs?state=end',
  },
];

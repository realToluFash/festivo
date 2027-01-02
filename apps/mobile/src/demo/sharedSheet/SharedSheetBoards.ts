export interface SharedSheetBoard {
  title: string;
  what: string;
  href: string;
}

/** sc-190499's states, each on a phone upright and an iPad either way, Group docked at the right on an iPad held sideways: the shared sheet opens at the current choice, pins its head, and owns the caret while it is open. */
export const SHARED_SHEET_BOARDS: readonly SharedSheetBoard[] = [
  {
    title: 'Current choice below the fold · Time zone',
    what: 'Tokyo chosen, far down 43 zones: the sheet opens with it whole under the pinned head, selected, no swipe',
    href: '/demo/shared-sheet?state=below&picker=zone',
  },
  {
    title: 'Current choice below the fold · Event type',
    what: 'Corporate event chosen, 13th of 14: open at it, its search box pinned with the title',
    href: '/demo/shared-sheet?state=below&picker=type',
  },
  {
    title: 'Current choice below the fold · Currency',
    what: 'XOF chosen, near the end of 155: open at it, the search box pinned',
    href: '/demo/shared-sheet?state=below&picker=currency',
  },
  {
    title: 'Current choice below the fold · Group',
    what: 'Table 9 friends chosen, near the end of 51 rows: open at it, Choose or type pinned',
    href: '/demo/shared-sheet?state=below&picker=group',
  },
  {
    title: 'Group docked on iPad landscape',
    what: 'On an iPad held sideways, Group keeps its full-height panel docked at the right: open at Table 9 friends, the head and Choose or type pinned, Cancel and focus return as the sheet',
    href: '/demo/shared-sheet?state=below&picker=group',
  },
  {
    title: 'No matching selection · unset',
    what: 'Currency with no value: opens at the first row, nothing selected; the field stays unset',
    href: '/demo/shared-sheet?state=none',
  },
  {
    title: 'No matching selection · absent',
    what: 'Currency holding VEF, not in the list: opens at the first row, nothing selected; the field keeps VEF',
    href: '/demo/shared-sheet?state=absent',
  },
  {
    title: 'Empty list · Currency',
    what: 'A search that matches none: its existing No currency matches line and Clear search; Cancel closes',
    href: '/demo/shared-sheet?state=empty&picker=currency',
  },
  {
    title: 'Empty list · Group',
    what: 'An event with no groups yet: No group and Choose or type, as today; Cancel closes',
    href: '/demo/shared-sheet?state=empty&picker=group',
  },
  {
    title: 'Long list scrolled',
    what: 'Time zone at its last row: title and Cancel pinned; scroll back, the first row starts under the head, clear of the corners',
    href: '/demo/shared-sheet?state=scrolled',
  },
  {
    title: 'Keyboard up, no text box',
    what: 'Event name holds the caret and a draft; open Time zone: the keys go down and the field lets go of the caret',
    href: '/demo/shared-sheet?state=keysNoBox',
  },
  {
    title: 'Keyboard up, with a text box',
    what: 'Full name holds the caret; open Group: the caret moves to Choose or type, the keys stay, the head stays, the last row reachable',
    href: '/demo/shared-sheet?state=keysBox',
  },
  {
    title: 'Keyboard up, Event type',
    what: 'Event name holds the caret and a draft; open Event type: the caret moves to its Search box, the keys stay, typing filters the types and leaves the draft as it was',
    href: '/demo/shared-sheet?state=keysType',
  },
  {
    title: 'Keyboard up, Currency',
    what: 'Event name holds the caret and a draft; open Currency: the caret moves to its search box and XOF, near the end, shows whole above the keys; type rupee and Indian Rupee is first',
    href: '/demo/shared-sheet?state=keysCurrency',
  },
  {
    title: 'Keyboard down, with a text box',
    what: 'Nothing holds the caret; open Event type, Currency or Group: the keys stay down and no box takes the caret; tap the box and the keys come up',
    href: '/demo/shared-sheet?state=keysDown&picker=type',
  },
  {
    title: 'Closing',
    what: 'Choose a row, or Cancel: focus returns to the control that opened the sheet, the draft keeps its words; Android Back closes the keys, then the sheet',
    href: '/demo/shared-sheet?state=closing',
  },
];

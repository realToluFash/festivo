export interface SharedSheetBoard {
  title: string;
  what: string;
  href: string;
}

/** sc-190499's states, each on a phone upright and an iPad either way (Group docked on the right in landscape): the shared sheet opens at the current choice, pins its head, and owns the caret while it is open. */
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
    what: 'Table 9 friends chosen, near the end of 51 rows: open at it, Choose or type pinned; on iPad landscape in its full-height panel docked on the right',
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
    what: 'Full name holds the caret; open Group: the caret moves to Choose or type, the keys stay, the head stays, the last row reachable; on iPad landscape the docked panel ends above the keys',
    href: '/demo/shared-sheet?state=keysBox',
  },
  {
    title: 'Keyboard up, Event type',
    what: 'Event name holds the caret and a draft; open Event type: the caret moves to its Search box, the keys stay for typing, the draft behind keeps its words',
    href: '/demo/shared-sheet?state=keysType',
  },
  {
    title: 'Keyboard down, with a text box · Event type',
    what: 'Nothing holds the caret; Event type opens at its choice with the keys down and no box focused; tap Search and the keys come up',
    href: '/demo/shared-sheet?state=keysDown&picker=type',
  },
  {
    title: 'Keyboard down, with a text box · Currency',
    what: 'Currency opens at its choice, the keys down, its search unfocused until tapped',
    href: '/demo/shared-sheet?state=keysDown&picker=currency',
  },
  {
    title: 'Keyboard down, with a text box · Group',
    what: 'Group opens at its choice, the keys down, Choose or type unfocused until tapped; on iPad landscape in its panel docked on the right',
    href: '/demo/shared-sheet?state=keysDown&picker=group',
  },
  {
    title: 'Closing',
    what: 'Choose a row, or Cancel: focus returns to the control that opened the sheet, the draft keeps its words; Android Back closes the keys, then the sheet',
    href: '/demo/shared-sheet?state=closing',
  },
];

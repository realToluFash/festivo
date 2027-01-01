export interface RepeatingListBoard {
  title: string;
  what: string;
  href: string;
}

/** sc-190504's two lists, each empty, with one item, with several and at its limit, on a phone upright and an iPad either way. */
export const REPEATING_LIST_BOARDS: readonly RepeatingListBoard[] = [
  {
    title: 'Hosted by · empty',
    what: 'New event with no hosts: the card, its help line and Add a host as its only row; add one and it takes the keys, remove it blank and the strip says Host removed.',
    href: '/demo/repeating-list?list=hosts&state=empty',
  },
  {
    title: 'Hosted by · one host',
    what: 'One plain name field with its remove icon and no handle; remove it, then Undo under the card brings it back',
    href: '/demo/repeating-list?list=hosts&state=one',
  },
  {
    title: 'Hosted by · three hosts',
    what: 'Handles to drag, or tap one for Move up and Move down; swipe a row left on iOS for Remove, tap the row to keep it',
    href: '/demo/repeating-list?list=hosts&state=many',
  },
  {
    title: 'Hosted by · six hosts, the most',
    what: 'The add row gives way to the limit; remove a host and Undo shows, then Add a host fills the sixth place and Undo goes',
    href: '/demo/repeating-list?list=hosts&state=full',
  },
  {
    title: 'Hosted by · three hosts, in Spanish',
    what: 'The same list in Spanish: its field, moves, removal and Undo, and what a screen reader hears of each',
    href: '/demo/repeating-list?list=hosts&state=many&words=es',
  },
  {
    title: 'Hosted by · three hosts, in French',
    what: 'The same list in French: its field, moves, removal and Undo, and what a screen reader hears of each',
    href: '/demo/repeating-list?list=hosts&state=many&words=fr',
  },
  {
    title: 'Hosted by · three hosts, in Portuguese',
    what: 'The same list in Portuguese: its field, moves, removal and Undo, and what a screen reader hears of each',
    href: '/demo/repeating-list?list=hosts&state=many&words=pt',
  },
  {
    title: 'Companions · empty',
    what: 'Add guest with no companions: None yet · 0 of 10 and Add a companion, which opens their own sheet with the name taking the keys; Done adds the row, Cancel adds nothing',
    href: '/demo/repeating-list?list=companions&state=empty',
  },
  {
    title: 'Companions · one companion',
    what: 'One companion row: the name with their needs under it, and the remove icon; the row opens their sheet, and Undo restores the name and the needs',
    href: '/demo/repeating-list?list=companions&state=one',
  },
  {
    title: 'Companions · three companions',
    what: 'Three companions, one still nameless and called as the form calls them, with no handle; swipe, remove and undo',
    href: '/demo/repeating-list?list=companions&state=many',
  },
  {
    title: 'Companions · ten companions, the most',
    what: 'Remove one, then Add a companion: Cancel keeps nine and Undo, and only Done takes the tenth place and ends Undo',
    href: '/demo/repeating-list?list=companions&state=full',
  },
  {
    title: 'Companions · three companions, in Spanish',
    what: 'The same list in Spanish: its rows, sheet, removal and Undo, and what a screen reader hears of each',
    href: '/demo/repeating-list?list=companions&state=many&words=es',
  },
  {
    title: 'Companions · three companions, in French',
    what: 'The same list in French: its rows, sheet, removal and Undo, and what a screen reader hears of each',
    href: '/demo/repeating-list?list=companions&state=many&words=fr',
  },
  {
    title: 'Companions · three companions, in Portuguese',
    what: 'The same list in Portuguese: its rows, sheet, removal and Undo, and what a screen reader hears of each',
    href: '/demo/repeating-list?list=companions&state=many&words=pt',
  },
];

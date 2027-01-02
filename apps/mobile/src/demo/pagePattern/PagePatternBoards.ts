export interface PagePatternBoard {
  title: string;
  what: string;
  href: string;
}

export const PAGE_PATTERN_BOARDS: readonly PagePatternBoard[] = [
  {
    title: 'Populated',
    what: 'Title, status and key line; key facts; two groups of section cards',
    href: '/demo/page-pattern?state=populated',
  },
  {
    title: 'Without optional details',
    what: 'Title only; plain rows; one group in one column',
    href: '/demo/page-pattern?state=sparse',
  },
  {
    title: 'Empty',
    what: 'An icon, one sentence and one primary action',
    href: '/demo/page-pattern?state=empty',
  },
  {
    title: 'Populated · the … menu open after scrolling',
    what: 'The top bar stays, and … opens the page actions',
    href: '/demo/page-pattern?state=populated&menu=open',
  },
  {
    title: 'Another event · the … menu open after scrolling',
    what: 'The same date and venue: the menu names the event it acts on',
    href: '/demo/page-pattern?state=populated&menu=open&event=lunch',
  },
];

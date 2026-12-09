/** A table's Flagged guests at the accessibility sizes (sc-136118): ?flag=peanut gives Yemi Cole, served Pounded yam at Table 2's seat 1, a Peanut allergy; open each on an iPhone, on an iPad upright and on its side, and on Android. */
export const FLAGGED_WORDS_BOARDS: readonly { title: string; what: string; href: string }[] = [
  {
    title: 'Floor · Flagged guests · AX5',
    what: 'Yemi Cole, Seat 1, Pounded yam and To serve each word whole, as in the seat’s row below; Peanut allergy keeps its own growth',
    href: '/demo/floor?state=table&flag=peanut&size=ax5',
  },
  {
    title: 'Floor · Flagged guests · AX5 · French',
    what: 'Invités signalés: Place 1, Pounded yam and À servir, each word whole; every flag in French, Allergie à l’arachide, aux fruits à coque, au gluten',
    href: '/demo/floor?state=table&flag=peanut&size=ax5&lang=fr',
  },
  {
    title: 'Floor · Flagged guests · AX5 · the dish renamed',
    what: 'Internationalisationsorganisationsgesellschaft at 14, the default size, broken only at the line’s end: no “…”, nothing smaller',
    href: '/demo/floor?state=table&flag=peanut&size=ax5&dish=long',
  },
  {
    title: 'Floor · Flagged guests · Android 200% · French',
    what: 'Open on an Android phone: the flagged guest’s row at twice its size, each word whole',
    href: '/demo/floor?state=table&flag=peanut&size=android200&lang=fr',
  },
  {
    title: 'Floor · Flagged guests · default size',
    what: 'As on main, with no flag added: the frame the regression check compares, in English and with &lang=fr',
    href: '/demo/floor?state=table&size=default',
  },
  {
    title: 'Floor · Flagged guests · default size · flagged',
    what: 'Yemi Cole’s row added at the default size, nothing else in the pane moved',
    href: '/demo/floor?state=table&flag=peanut&size=default',
  },
  {
    title: 'Floor · Flagged guests · iPad upright and on its side · AX5',
    what: 'The same row in the table’s pane, each word whole',
    href: '/demo/floor?state=table&flag=peanut&size=ax5',
  },
];

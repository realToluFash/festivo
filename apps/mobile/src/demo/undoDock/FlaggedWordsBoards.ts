/** A table's Flagged guests at the accessibility sizes (sc-136118): ?flag=peanut gives Yemi Cole, served Pounded yam at Table 2's seat 1, a Peanut allergy; open each on an iPhone, on an iPad upright and on its side, and on Android. */
export const FLAGGED_WORDS_BOARDS: readonly { title: string; what: string; href: string }[] = [
  {
    title: 'Floor · Flagged guests · AX5',
    what: 'Yemi Cole, Seat 1, Pounded yam and To serve each word whole, as in the seat’s row below; Peanut allergy whole at its full size in both parts (sc-142320)',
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
  {
    title: 'Floor · a flag under Seats · AX5 · French (sc-142320)',
    what: 'On the iPad on its side: Allergie à l’arachide under Places stepped down until l’arachide fits whole, never l’arachid / e; the same flag in Invités signalés stays at its full size',
    href: '/demo/floor?state=table&flag=peanut&size=ax5&lang=fr',
  },
  {
    title: 'Floor · the longest flag words · AX5 · French (sc-142320)',
    what: 'Tari Briggs at Place 2: Allergie aux mollusques and Repas pescétarien each step down alone, every word whole',
    href: '/demo/floor?state=table&flag=more&size=ax5&lang=fr',
  },
  {
    title: 'Floor · an other allergy too wide · AX5 · French (sc-142320)',
    what: 'Autre allergie · Internationalisationsorganisationsgesellschaft: at 14 under Places, broken only at the line’s end; whole and smaller in Invités signalés',
    href: '/demo/floor?state=table&flag=long&size=ax5&lang=fr',
  },
  {
    title: 'Floor · a flag that fits · AX5 · English (sc-142320)',
    what: 'Peanut allergy under Seats as large as in Flagged guests: nothing steps down',
    href: '/demo/floor?state=table&flag=peanut&size=ax5',
  },
  {
    title: 'Floor · flags · Android 200% · French (sc-142320)',
    what: 'Open on an Android phone: Allergie à l’arachide, aux mollusques and Repas pescétarien whole under Places',
    href: '/demo/floor?state=table&flag=more&size=android200&lang=fr',
  },
  {
    title: 'Floor · flags · default size (sc-142320)',
    what: 'Every flag line at main’s 14 in both parts, in English and with &lang=fr',
    href: '/demo/floor?state=table&flag=more&size=default',
  },
];

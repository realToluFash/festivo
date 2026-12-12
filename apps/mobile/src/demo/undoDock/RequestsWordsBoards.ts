/** A table's Requests at the accessibility sizes (sc-137720): ?requests=2 gives Table 2 two open requests; open each on an iPhone, on an iPad upright and on its side, and on Android. */
export const REQUESTS_WORDS_BOARDS: readonly { title: string; what: string; href: string }[] = [
  {
    title: 'Floor · Requests · AX5',
    what: 'Requests whole on the first line at 71, then 2 open, then Add request, each on a line of its own',
    href: '/demo/floor?state=table&requests=2&size=ax5',
  },
  {
    title: 'Floor · Requests · AX5 · French',
    what: 'Demandes steps down to 66 to stay whole on the first line, never Demande / s; 2 ouvertes, then Ajouter une demande on two lines between words',
    href: '/demo/floor?state=table&requests=2&size=ax5&lang=fr',
  },
  ...(['ax1', 'ax2', 'ax3', 'ax4'] as const).map((size) => ({
    title: `Floor · Requests · ${size.toUpperCase()} · French`,
    what: 'The three wrap onto lines of their own once they do not fit one, the heading first, every word whole',
    href: `/demo/floor?state=table&requests=2&size=${size}&lang=fr`,
  })),
  {
    title: 'Floor · Requests · Android 200% · French',
    what: 'Open on an Android phone: Demandes whole at 40, the count and Ajouter une demande below',
    href: '/demo/floor?state=table&requests=2&size=android200&lang=fr',
  },
  {
    title: 'Floor · Requests · default size',
    what: 'As on main: Requests, 2 open and Add request on one line, the two request cards below',
    href: '/demo/floor?state=table&requests=2&size=default',
  },
  {
    title: 'Floor · Requests · default size · French',
    what: 'As on main: Demandes and 2 ouvertes on the first line, Ajouter une demande wrapping below',
    href: '/demo/floor?state=table&requests=2&size=default&lang=fr',
  },
  {
    title: 'Floor · Requests · none open · AX5',
    what: '0 open with its tick, Add request, and Nothing open at this table.',
    href: '/demo/floor?state=table&requests=0&size=ax5',
  },
  {
    title: 'Floor · Requests · iPad upright and on its side · AX5 · French',
    what: 'The same part in the table’s pane, each word whole',
    href: '/demo/floor?state=table&requests=2&size=ax5&lang=fr',
  },
];

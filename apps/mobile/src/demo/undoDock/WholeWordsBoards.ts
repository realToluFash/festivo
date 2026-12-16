/** The Service title and a table's seats at the accessibility sizes (sc-135108): open each on an iPhone, on an iPad upright and on its side, and on Android; ?size= stands in for the text size on the title, the tabs and the seats. */
export const WHOLE_WORDS_BOARDS: readonly { title: string; what: string; href: string }[] = [
  ...(['ax1', 'ax2', 'ax3', 'ax4', 'ax5'] as const).map((size) => ({
    title: `Service · ${size.toUpperCase()}`,
    what: 'The title at iOS’s Title 1 for the size, Service whole on one line; it steps down only if the word is wider than its line, never under 30',
    href: `/demo/how-its-going?size=${size}`,
  })),
  {
    title: 'Service · AX5 · French',
    what: 'Service whole, the tabs Suivant, Salle and Service as sc-126439 left them',
    href: '/demo/how-its-going?size=ax5&lang=fr',
  },
  {
    title: 'Service · Android 200% · French',
    what: 'Open on an Android phone: the title at 43, whole',
    href: '/demo/how-its-going?size=android200&lang=fr',
  },
  {
    title: 'Service · default size',
    what: 'As on main: the title at 30',
    href: '/demo/how-its-going?size=default',
  },
  {
    title: 'Floor · a table · AX5',
    what: 'Seat 1, Yemi Cole, Pounded yam and To serve, every word whole on as many lines as the row needs; the number stays in its disc',
    href: '/demo/floor?state=table&size=ax5',
  },
  {
    title: 'Floor · a table · AX5 · French',
    what: 'Places, Place 4, À servir, En attente de la cuisine: each word whole, a word too wide for its line stepping down',
    href: '/demo/floor?state=table&size=ax5&lang=fr',
  },
  {
    title: 'Floor · a table · AX5 · the dish renamed',
    what: 'Internationalisationsorganisationsgesellschaft at 15, the default size, broken only at the line’s end: no “…”, nothing smaller',
    href: '/demo/floor?state=table&size=ax5&dish=long',
  },
  {
    title: 'Floor · a table · Android 200% · French',
    what: 'Open on an Android phone: the seats at twice their size, each word whole',
    href: '/demo/floor?state=table&size=android200&lang=fr',
  },
  {
    title: 'Floor · a table · default size',
    what: 'As on main, Pounded yam at seat 1',
    href: '/demo/floor?state=table&size=default',
  },
  {
    title: 'Floor · iPad upright and on its side · AX5',
    what: 'The seats in the table’s pane, two or three to a row, each word whole; on its side the list pane is unmoved',
    href: '/demo/floor?state=table&size=ax5',
  },
];

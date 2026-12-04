/** Next and Floor at the accessibility sizes (sc-126439): open each on an iPhone, then on an iPad upright and on its side; ?size= stands in for the text size on the Undo line and the tabs. */
export const UNDO_DOCK_BOARDS: readonly { title: string; what: string; href: string }[] = [
  {
    title: 'Next · AX5 · no Undo, then the first',
    what: 'Start the tray: the line docks above the tabs, its words full width and Undo under them; nothing above it moves',
    href: '/demo/next-tray?state=nextTray&size=ax5',
  },
  {
    title: 'Next · AX5 · a later Undo',
    what: 'Check the tray, then Take to the table, then All served: each line takes the same band',
    href: '/demo/next-tray?state=route&size=ax5',
  },
  {
    title: 'Next · AX5 · French tabs',
    what: 'Suivant, Salle and Service whole at one size, stepped down until Suivant fits',
    href: '/demo/next-tray?state=nextTray&size=ax5&lang=fr',
  },
  {
    title: 'Next · seventh step',
    what: 'The line docks from this step; the tabs at their chosen size',
    href: '/demo/next-tray?state=nextTray&size=seventh',
  },
  {
    title: 'Next · default size',
    what: 'As on main: the line in its room under the strip',
    href: '/demo/next-tray?state=nextTray&size=default',
  },
  {
    title: 'Floor · AX5 · a table, before Send back',
    what: 'Send back with Not right: the line docks above the tabs, scrolling inside past half the room',
    href: '/demo/floor?state=table&size=ax5',
  },
  {
    title: 'Floor · AX5 · after Send back',
    what: 'Sent back: Kemi Oke’s Goat curry · Not right, then Undo',
    href: '/demo/floor?state=undo&size=ax5',
  },
  {
    title: 'Floor · AX5 · French tabs',
    what: 'Salle selected, the three labels whole',
    href: '/demo/floor?state=undo&size=ax5&lang=fr',
  },
  {
    title: 'Next · iPad on its side · AX5 and seventh step',
    what: 'Open on an iPad on its side: the line docks at the foot of the left pane, the tray pane beside it unmoved',
    href: '/demo/next-tray?state=nextTray&size=ax5',
  },
  {
    title: 'Floor · iPad upright and on its side · AX5',
    what: 'Upright the line docks above the tabs; on its side at the foot of the table pane, the list pane unmoved',
    href: '/demo/floor?state=table&size=ax5',
  },
];

export interface NoticeButtonSizeBoard {
  title: string;
  what: string;
  href: string;
}

/** The two states sc-204108 names, as proposed and as the app's shared parts draw them. */
export const NOTICE_BUTTON_SIZE_BOARDS: readonly NoticeButtonSizeBoard[] = [
  {
    title: 'Saved · Français',
    what: 'The notice’s whole sentence, wrapped between words',
    href: '/demo/notice-button-size?state=saved&lang=fr',
  },
  {
    title: 'Unconfirmed · Français',
    what: 'The button grown to its label, enregistrées whole',
    href: '/demo/notice-button-size?state=unconfirmed&lang=fr',
  },
  {
    title: 'Saved · English',
    what: 'At the default size, as on main',
    href: '/demo/notice-button-size?state=saved&lang=en',
  },
  {
    title: 'Unconfirmed · English',
    what: 'At the default size, as on main; a tap says the check was pressed',
    href: '/demo/notice-button-size?state=unconfirmed&lang=en',
  },
  {
    title: 'Saved · Français · the app’s shared parts',
    what: 'The Notice the app uses, to check once it is corrected',
    href: '/demo/notice-button-size?state=saved&lang=fr&as=app',
  },
  {
    title: 'Unconfirmed · Français · the app’s shared parts',
    what: 'The PrimaryButton the app uses, to check once it is corrected',
    href: '/demo/notice-button-size?state=unconfirmed&lang=fr&as=app',
  },
];

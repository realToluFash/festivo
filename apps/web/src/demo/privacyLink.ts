import type { DemoLink } from './settings.ts';

/** Every signed-out form that offers Privacy before it takes a name, a number or a code (sc-206779), in the order each is reached. */
export const PRIVACY_LINK_PAGES: readonly { name: string; states: readonly DemoLink[] }[] = [
  {
    name: 'Privacy under the main button, before anything is sent',
    states: [
      { to: '/demo/staff-sign-in?state=confirm', name: 'Staff link · Confirm it’s you' },
      { to: '/demo/redeem?state=enter', name: 'Door code · Enter a door code' },
      { to: '/demo/redeem?state=event', name: 'Door code · the name and number' },
      { to: '/demo/cue/kemi-adebayo?text=off', name: 'Your cues · before Text me' },
      { to: '/demo/cue/kemi-adebayo?text=entering', name: 'Your cues · entering a number' },
      { to: '/demo/cue/kemi-adebayo?text=change', name: 'Your cues · changing the number' },
      {
        to: '/demo/cue/kemi-adebayo?text=change&lang=fr',
        name: 'Your cues · changing the number, Privacy in French',
      },
    ],
  },
];

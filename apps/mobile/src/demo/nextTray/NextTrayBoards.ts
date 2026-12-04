import { TRAY_STATES, TRAY_STATE_WHAT } from './nextTrayModel.ts';

export const NEXT_TRAY_BOARDS = TRAY_STATES.map((state) => ({
  title: `Next, the tray · ${TRAY_STATE_WHAT[state][0]}`,
  what: TRAY_STATE_WHAT[state][1],
  href: `/demo/next-tray?state=${state}`,
})).concat({
  title: 'Next, the tray · 320 dp, Spanish words',
  what: 'Check the tray with something left, in Spanish: below a 128 dp name, Puesto / No puesto goes under the name and no word breaks',
  href: '/demo/next-tray?state=checkLeft&words=es',
});

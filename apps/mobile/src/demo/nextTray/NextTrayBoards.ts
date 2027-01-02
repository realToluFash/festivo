import { TRAY_STATES, TRAY_STATE_WHAT } from './nextTrayModel.ts';

export const NEXT_TRAY_BOARDS = TRAY_STATES.map((state) => ({
  title: `Next, the tray · ${TRAY_STATE_WHAT[state][0]}`,
  what: TRAY_STATE_WHAT[state][1],
  href: `/demo/next-tray?state=${state}`,
})).concat(
  {
    title: 'Next, the tray · 320 dp, Spanish words',
    what: 'Plantain, A elección del chef, Por ver, Pendiente de enviar and Supercalifragilisticexpialidocious: where a word would break, Puesto / No puesto goes under the name',
    href: '/demo/next-tray?state=narrow&words=es',
  },
  {
    title: 'Next, the tray · 320 dp, at the table, Spanish words',
    what: 'Oluwaseun Adeyemi-Okonkwo beside En camino: the stage goes under the name before a word breaks',
    href: '/demo/next-tray?state=atTable&words=es',
  },
);

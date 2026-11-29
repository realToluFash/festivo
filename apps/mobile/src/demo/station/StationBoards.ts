import { PRINT_STATES, PRINT_STATE_WHAT } from './printModel.ts';
import { STATION_STATES, STATION_STATE_WHAT } from './stationModel.ts';

export const STATION_BOARDS = STATION_STATES.map((state) => ({
  title: `Kitchen station · ${STATION_STATE_WHAT[state][0]}`,
  what: STATION_STATE_WHAT[state][1],
  href: `/demo/kitchen-station?state=${state}`,
}));

/** PassPrinting.dc.html and TrayTicket.dc.html's states (sc-4018), at the Pass. */
export const PRINT_BOARDS = [
  {
    title: 'Kitchen station · Pass with its print controls',
    what: 'Print on each tray As you face it; Print tickets and Printing in the header',
    href: '/demo/kitchen-station?state=pass',
  },
  ...PRINT_STATES.map((state) => ({
    title: `Kitchen station · ${PRINT_STATE_WHAT[state][0]}`,
    what: PRINT_STATE_WHAT[state][1],
    href: `/demo/kitchen-station?state=${state}`,
  })),
];

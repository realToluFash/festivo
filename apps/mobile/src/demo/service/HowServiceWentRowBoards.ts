import { type InsideLevel } from '../doorCode/RedeemModel.ts';
import { opensFloor } from '../floor/floorWayIn.ts';
import { type MyNightState } from '../myNight/myNightModel.ts';
import { opensStations } from '../station/wayIn.ts';
import {
  type ServiceLink,
  type WayInOverview,
  floorLinkOf,
  stationLinkOf,
} from '../station/wayInShown.ts';
import { overviewLine, rowShown, summaryOf } from './HowServiceWentModel.ts';

export const WENT_ROW_STATES = [
  'ended',
  'finished',
  'view',
  'checkIn',
  'viewOutside',
  'runFloor',
  'workFloor',
  'workPass',
  'notEnded',
] as const;

export type WentRowState = (typeof WENT_ROW_STATES)[number];

export const WENT_HREF = '/demo/how-service-went';

type Sample = (
  { page: 'rows'; role: InsideLevel } | { page: 'organiser'; role: InsideLevel | 'Lead' }
) & {
  who: string;
  rostered: boolean;
  night: MyNightState;
  now: Date;
  ended: boolean;
  finished: boolean;
  station: { own: string | null; lastPick: string | null; on: string } | null;
  floor: 'section' | 'all' | null;
};

const TONIGHT = new Date('2026-11-28T21:20:00Z');
const ORGANISER_NIGHT = new Date('2026-11-05T22:20:00Z');

const SAMPLES: Record<WentRowState, Sample> = {
  ended: {
    page: 'organiser',
    role: 'Lead',
    who: 'Ronke Alade',
    rostered: true,
    night: 'kitchen_checkin',
    now: ORGANISER_NIGHT,
    ended: true,
    finished: false,
    station: { own: 'Pass', lastPick: null, on: 'pass' },
    floor: 'all',
  },
  finished: {
    page: 'rows',
    role: 'Can edit',
    who: 'Ngozi Obi',
    rostered: false,
    night: 'night',
    now: new Date('2026-11-29T10:00:00Z'),
    ended: true,
    finished: true,
    station: null,
    floor: null,
  },
  view: {
    page: 'organiser',
    role: 'Can view',
    who: 'Ngozi Obi',
    rostered: false,
    night: 'night',
    now: ORGANISER_NIGHT,
    ended: true,
    finished: false,
    station: null,
    floor: null,
  },
  checkIn: {
    page: 'organiser',
    role: 'Can check guests in',
    who: 'Bola Ade',
    rostered: true,
    night: 'section_door',
    now: ORGANISER_NIGHT,
    ended: true,
    finished: false,
    station: null,
    floor: null,
  },
  viewOutside: {
    page: 'rows',
    role: 'Can view',
    who: 'Ngozi Obi',
    rostered: false,
    night: 'night',
    now: TONIGHT,
    ended: true,
    finished: false,
    station: null,
    floor: null,
  },
  runFloor: {
    page: 'rows',
    role: 'Can run the floor',
    who: 'Kunle Adeyemi',
    rostered: false,
    night: 'kitchen',
    now: TONIGHT,
    ended: true,
    finished: false,
    station: { own: null, lastPick: 'Grill', on: 'picked-grill' },
    floor: 'all',
  },
  workFloor: {
    page: 'rows',
    role: 'Can work the floor',
    who: 'Grace Okon',
    rostered: true,
    night: 'app',
    now: TONIGHT,
    ended: true,
    finished: false,
    station: null,
    floor: 'section',
  },
  workPass: {
    page: 'rows',
    role: 'Can work the pass',
    who: 'Gbenga Salami',
    rostered: true,
    night: 'kitchen',
    now: TONIGHT,
    ended: true,
    finished: false,
    station: { own: 'Fryer', lastPick: null, on: 'fryer' },
    floor: null,
  },
  notEnded: {
    page: 'organiser',
    role: 'Lead',
    who: 'Ronke Alade',
    rostered: true,
    night: 'kitchen_checkin',
    now: new Date('2026-11-05T20:40:00Z'),
    ended: false,
    finished: false,
    station: { own: 'Pass', lastPick: null, on: 'pass' },
    floor: 'all',
  },
};

export function wentRowStateOf(raw: string | undefined): WentRowState {
  return WENT_ROW_STATES.find((state) => state === raw) ?? 'ended';
}

export function wentLinkOf(state: WentRowState): ServiceLink | null {
  const sample = SAMPLES[state];
  if (!rowShown(sample.role, sample.ended, sample.page === 'rows')) return null;
  const sameDay = !sample.finished;

  return { line: overviewLine(summaryOf('populated'), sameDay), href: WENT_HREF };
}

function floorOf(sample: Sample): ServiceLink | null {
  if (sample.floor == null || sample.finished || !opensFloor(sample.role)) return null;
  const on =
    sample.floor === 'all'
      ? { sections: [], manages: true, course: null }
      : { sections: ['Section B'], manages: false, course: null };

  return floorLinkOf({ on, opens: sample.floor === 'all' ? 'manage' : 'yours' }, 'en');
}

function stationOf(sample: Sample): ServiceLink | null {
  const at = sample.station;
  if (at == null || sample.finished || !opensStations(sample.role)) return null;

  return stationLinkOf({ own: at.own, lastPick: at.lastPick, course: null }, 'here', at.on);
}

export function wentOverviewOf(state: WentRowState): WayInOverview {
  const sample = SAMPLES[state];
  const shown = {
    who: sample.who,
    rostered: sample.rostered,
    night: sample.night,
    now: sample.now,
    station: stationOf(sample),
    floor: floorOf(sample),
    went: wentLinkOf(state),
  };

  return sample.page === 'organiser'
    ? { ...shown, page: 'organiser', role: sample.role }
    : { ...shown, page: 'rows', role: sample.role };
}

const WHAT: Record<WentRowState, readonly [string, string]> = {
  ended: [
    'Service ended, a Lead',
    'The organiser’s Overview: Your night, Kitchen station, Floor, then How service went · Service ended at 22:05 · 3 of 4 courses fired',
  ],
  finished: [
    'Finished, the next day',
    'Can edit: the service rows gone, How service went alone · Service ended Saturday, Nov 28 · 3 of 4 courses fired',
  ],
  view: ['Can view, a member', 'reports.read: the member’s Overview with How service went'],
  checkIn: [
    'Can check guests in, a member',
    'reports.read: the member’s Overview, Your night, then How service went',
  ],
  viewOutside: [
    'Can view, from outside',
    'No row: from outside, Can view does not open Reports (sc-71), and the API answers 403',
  ],
  runFloor: ['Can run the floor', 'service.manage: Kitchen station, Floor, then How service went'],
  workFloor: ['Can work the floor', 'No row: neither service.manage nor reports.read'],
  workPass: ['Can work the pass', 'No row: neither service.manage nor reports.read'],
  notEnded: ['During service, a Lead', 'No row until service has ended'],
};

export const WENT_ROW_BOARDS = WENT_ROW_STATES.map((state) => ({
  title: `How service went on Overview · ${WHAT[state][0]}`,
  what: WHAT[state][1],
  href: `/demo/how-service-went-row?state=${state}`,
}));

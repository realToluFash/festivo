import {
  NEXT_STATES,
  NEXT_STATE_WHAT,
  SERVICE_STATES,
  SERVICE_STATE_WHAT,
  type ServiceStateName,
} from './HowItsGoingModel.ts';

const TITLE: Record<ServiceStateName, string> = {
  populated: 'How it’s going',
  noTeam: 'Before Team lands',
  paused: 'The lead paused a tray',
  giveTo: 'Give to…',
  given: 'Given',
  giveNobody: 'Give to… · nobody else',
  giveTaken: 'Give to… · given first',
  offline: 'No connection',
  notStarted: 'Before service starts',
  firstCourse: 'The first course · nothing earlier',
  noManage: 'Without service.manage',
  sectionServed: 'A section all served, one with no tables',
  nobodyDue: 'Nobody due in a section',
  runOutAlert: 'Chicken has run out',
  runOutPanel: 'Run out · the choice panel',
  runOutConfirm: 'Run out · Serve Beef to 4 guests?',
  runOutConfirmLater: 'Run out · for guests still to come',
  runOutStands: 'Run out · Serve Beef stands',
  runOutWithout: 'Run out · Serve without Chicken',
  runOutChooseFor: 'Run out · Choose for Funke Adeyemi',
  runOutChanged: 'Run out · already changed',
  runOutNobodyWaiting: 'Run out · nobody waiting',
  runOutAvailable: 'Run out · available again',
  runOutNoManage: 'Run out · without service.manage',
  runOutOffline: 'Run out · no connection',
  runOutOfflineUnloaded: 'Run out · no connection, nothing loaded',
  runOutEarlier: 'Run out · an earlier course’s item',
  runOutAskConfirm: 'Run out · Ask 9 guests at their tables?',
  runOutAskOne: 'Run out · Ask one guest',
  runOutAsking: 'Run out · Ask each guest stands',
  runOutAskAnswered: 'Run out · guests chose at the table',
  runOutAskLeadChose: 'Run out · the lead chose for an asked guest',
  runOutAskLater: 'Run out · ask guests still to come',
  runOutServeWhileAsked: 'Run out · Serve Beef while guests are asked',
  runOutAskOffline: 'Run out · asking with no connection',
};

export const SERVICE_BOARDS = SERVICE_STATES.map((state) => ({
  title: `Service · ${TITLE[state]}`,
  what: SERVICE_STATE_WHAT[state],
  href: `/demo/how-its-going?state=${state}`,
}));

export const SERVICE_NEXT_BOARDS = NEXT_STATES.map((state) => ({
  title: NEXT_STATE_WHAT[state][0],
  what: NEXT_STATE_WHAT[state][1],
  href: `/demo/how-its-going-next?state=${state}`,
}));

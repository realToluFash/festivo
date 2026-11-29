export const FEATURE_KEYS = [
  'rfPlan',
  'rfAddMenu',
  'rfAreaName',
  'rfAreaBlank',
  'rfAreaLong',
  'rfAddedCentre',
  'rfAddedNearest',
  'rfBar',
  'rfArea',
  'rfExit',
  'rfTooWide',
  'rfOutside',
  'rfTurnRefused',
  'rfDeleteAsk',
  'rfAreaDeleteAsk',
  'rfExitDeleteAsk',
  'rfExitDeleted',
  'rfNotASeat',
  'rfChair',
  'rfSpace',
  'rfSpaceRefused',
  'rfNotes',
  'rfTag',
  'rfNoExits',
  'rfGuest',
  'rfLive',
  'rfTables',
  'rfReadOnly',
] as const;

export type FeatureState = (typeof FEATURE_KEYS)[number];

export function isFeatureState(value: string | null): value is FeatureState {
  return FEATURE_KEYS.some((key) => key === value);
}

export const FEATURE_GROUP = 'Room features and access needs (sc-4010)';

export const FEATURE_STATES: Readonly<Record<FeatureState, string>> = {
  rfPlan: 'The room with its stage, dance floor, bar, two exits, a pillar and an area',
  rfAddMenu: 'Add to the room: the six kinds',
  rfAreaName: 'Area: Name the area first',
  rfAreaBlank: 'Name the area left blank, refused',
  rfAreaLong: 'Name the area over 40 characters, refused',
  rfAddedCentre: 'A stage added at the centre of an empty room',
  rfAddedNearest: 'A bar added at the nearest free space',
  rfBar: 'The Bar chosen: its panel',
  rfArea: 'An Area chosen: Name is required',
  rfExit: 'An Exit chosen: what counts as near',
  rfTooWide: 'A width wider than the room, refused beside the field',
  rfOutside: 'A turn that would push it outside the room, refused under Rotation',
  rfTurnRefused: 'R on the plan refused at the wall',
  rfDeleteAsk: 'Delete the Bar?',
  rfAreaDeleteAsk: 'Delete Cake table?',
  rfExitDeleteAsk: 'Delete the Exit?',
  rfExitDeleted: 'Exit deleted: the notes recount',
  rfNotASeat: 'Seating a guest: a feature picked is not a seat',
  rfChair: 'A chair chosen: Make a wheelchair space',
  rfSpace: 'A wheelchair space chosen: Put a chair back',
  rfSpaceRefused: 'A taken chair: the change refused',
  rfNotes: 'Notes: the two broken needs beside sc-1364’s notes',
  rfTag: 'Table 9 chosen: the Needs tag in its panel',
  rfNoExits: 'No exits drawn: the note says so',
  rfGuest: 'A guest’s notes: Elena’s need',
  rfLive: 'A colleague moves an exit: the note mends',
  rfTables: 'The Tables view: the need on Table 6 and Table 9',
  rfReadOnly: 'Without Manage seating: features shown, nothing changes',
};

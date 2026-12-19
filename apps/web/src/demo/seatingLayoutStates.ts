export const LAYOUT_KEYS = [
  'layCard',
  'layCardNone',
  'layCardReadOnly',
  'layFrom',
  'layFromChosen',
  'layFromNothing',
  'layFromNone',
  'layFromFeet',
  'layFromUsed',
  'layConflict',
  'layList',
  'layListEmpty',
  'laySave',
  'laySaveVenueOnly',
  'laySaveRoomOnly',
  'laySaveRoomLong',
  'laySaveNeither',
  'laySaveBlank',
  'laySaveTaken',
  'laySaveLimit',
  'laySaved',
  'layRename',
  'layRenameTaken',
  'layDeleteAsk',
  'layReadOnly',
  'layHeadEs',
  'layHeadFr',
] as const;

export type LayoutState = (typeof LAYOUT_KEYS)[number];

export function isLayoutState(value: string | null): value is LayoutState {
  return LAYOUT_KEYS.some((key) => key === value);
}

export const LAYOUT_GROUP = 'Layouts (sc-4718)';

export const LAYOUT_STATES: Readonly<Record<LayoutState, string>> = {
  layCard: 'No seating plan yet: Start the plan and Start from a layout',
  layCardNone: 'No seating plan yet, no layout saved in the organisation',
  layCardReadOnly: 'No seating plan yet, without Manage seating: neither start',
  layFrom: 'Start from a layout: three layouts, sorted by name',
  layFromChosen: 'Start from a layout: Garden room chosen, its room previewed',
  layFromNothing: 'Use this layout with nothing chosen: Choose a layout.',
  layFromNone: 'Start from a layout with none saved: only Close',
  layFromFeet: 'Start from a layout in an organisation in the US: feet and inches',
  layFromUsed: 'A plan made from Garden room: nobody seated',
  layConflict: 'A colleague started the plan meanwhile: the 409',
  layList: 'Layouts beside Room settings: the list',
  layListEmpty: 'Layouts with none saved yet',
  laySave: 'Save as a layout: Name is room and venue',
  laySaveVenueOnly: 'Save as a layout: the room has no name, the venue alone',
  laySaveRoomOnly: 'Save as a layout: the event has no venue, the room alone',
  laySaveRoomLong: 'Save as a layout: room and venue over 80, the room alone',
  laySaveNeither: 'Save as a layout: no room name and no venue, blank',
  laySaveBlank: 'Save as a layout: a blank Name, refused',
  laySaveTaken: 'Save as a layout: a taken name, refused beside Name',
  laySaveLimit: 'Save as a layout: the 51st layout, refused',
  laySaved: 'Saved as a layout: Long gallery listed (Save itself shows the toast)',
  layRename: 'Layouts: Rename open',
  layRenameTaken: 'Layouts: a rename to a taken name, refused',
  layDeleteAsk: 'Layouts: Delete asks first',
  layReadOnly: 'A plan, without Manage seating: no Layouts',
  layHeadEs: 'The Room heading in Spanish: its links on a line below it',
  layHeadFr: 'The Room heading in French: its links on a line below it',
};

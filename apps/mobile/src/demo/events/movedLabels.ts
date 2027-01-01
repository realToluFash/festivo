import { stateHref as partHref } from '../editPart/EditPartBoards.ts';
import { stateHref as formHref } from '../newEvent/NewEventBoards.ts';

/** sc-190508's states began on the older New event and event page. Each link to one opens the same case on the form that took its place. */
const NEW_EVENT: Readonly<Record<string, string>> = {
  newLagos: formHref('lagos'),
  newLagosZone: formHref('lagos-zone'),
  newLagosCurrency: formHref('lagos-currency'),
  newAden: formHref('aden-start'),
  newZoneUnlisted: formHref('zone-unlisted'),
  newNewYork: formHref('new-york'),
  newNewYorkZone: formHref('new-york-zone'),
  newClockChange: formHref('new-york-clocks'),
  newNoStart: formHref('new-york-no-start'),
  newNoStartZone: formHref('new-york-no-start-zone'),
};

const EVENT: Readonly<Record<string, string>> = {
  lagos: partHref('lagos'),
  lagosDates: partHref('dates-lagos'),
  lagosCurrency: partHref('currency-lagos'),
  zoneUnlisted: partHref('dates-unlisted'),
  currencyNoMatch: partHref('currency-none'),
};

const at = (moved: Readonly<Record<string, string>>, state: string | undefined) =>
  state != null && Object.hasOwn(moved, state) ? (moved[state] ?? null) : null;

export const movedNewEvent = (state: string | undefined): string | null => at(NEW_EVENT, state);

export const movedEvent = (state: string | undefined, area: string | undefined): string | null =>
  area == null ? at(EVENT, state) : null;

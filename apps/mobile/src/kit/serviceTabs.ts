export type ServiceTabId = 'floor' | 'service';

/** The service's tabs (sc-4009): Floor, then Service, for service.manage, and no bar without it; Next (sc-1361) and Team (sc-36034) join when their stories land. */
export function serviceTabs(manage: boolean): readonly ServiceTabId[] {
  return manage ? ['floor', 'service'] : [];
}

/** Floor's way in (sc-98893) opens the service on Floor; an audit log entry of Service (sc-114856) names Service in this route param. */
export const OPENS_ON: ServiceTabId = 'floor';

export const SERVICE_TAB = 'tab';

export function opensOn(param: string | undefined): ServiceTabId {
  return param === 'service' ? 'service' : OPENS_ON;
}

/** The title at Floor's top (sc-110934): none until the floor is read, the table open in front of the list on a phone, and Floor otherwise. */
export function floorTitle(
  at: { read: boolean; wide: boolean; table: string | null },
  floor: string,
): string | null {
  if (!at.read) return null;

  return !at.wide && at.table != null ? at.table : floor;
}

/** The title the service shows (sc-110934): Service on its own tab, and Floor's otherwise. */
export function serviceTitle(
  at: { tabs: readonly ServiceTabId[]; tab: ServiceTabId; floor: string | null },
  service: string,
): string | null {
  return at.tabs.includes('service') && at.tab === 'service' ? service : at.floor;
}

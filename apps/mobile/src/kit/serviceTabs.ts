export type ServiceTabId = 'next' | 'floor' | 'service' | 'team';

export const SERVICE_TABLET_PAGE = 'service.tablet.page';
export const SERVICE_TABLET_PANEL_HEADING = 'service.tablet.panel.heading';

/** Next (sc-1361), Floor, Service, which has no controls without service.manage (sc-4026), and Team, service.manage's alone (sc-36034). */
export const SERVICE_TABS: readonly ServiceTabId[] = ['next', 'floor', 'service', 'team'];

/** A phone draws Service only for service.manage; a tablet, either way up, for anyone on the floor (sc-34107, Decided 9 Dec). Team is drawn only for service.manage, on every layout. */
export function serviceTabsFor(at: { phone: boolean; manage: boolean }): readonly ServiceTabId[] {
  if (at.manage) return SERVICE_TABS;

  return SERVICE_TABS.filter((tab) => tab !== 'team' && (!at.phone || tab !== 'service'));
}

/** Floor's way in (sc-98893) opens the service on Floor; an audit log entry of Service (sc-114856) names Service in this route param. */
export const OPENS_ON: ServiceTabId = 'floor';

export const SERVICE_TAB = 'tab';

/** The tab a link names, or null to choose once the floor is read. */
export function opensOn(param: string | undefined): ServiceTabId | null {
  return param === 'service' ? 'service' : null;
}

/** The tab last chosen that night on that device; before any, Service with service.manage (sc-34107), Next for a person on a section (sc-1361), and Floor for anyone else. */
export function firstTab(at: {
  named: ServiceTabId | null;
  onSection: boolean;
  manage: boolean;
  last: ServiceTabId | null;
  tabs: readonly ServiceTabId[];
}): ServiceTabId {
  if (at.named != null && at.tabs.includes(at.named)) return at.named;
  if (at.manage) return at.last != null && at.tabs.includes(at.last) ? at.last : 'service';
  if (!at.onSection) return OPENS_ON;

  return at.last != null && at.tabs.includes(at.last) ? at.last : 'next';
}

/** A night runs past midnight, so its date is the one six hours earlier. */
export function nightOf(now: Date): string {
  const earlier = new Date(now.getTime() - 6 * 60 * 60 * 1000);
  const pad = (n: number) => String(n).padStart(2, '0');

  return `${earlier.getFullYear()}-${pad(earlier.getMonth() + 1)}-${pad(earlier.getDate())}`;
}

/** The title at Floor's top (sc-110934): none until the floor is read, the table open in front of the list on a phone, and Floor otherwise. */
export function floorTitle(
  at: { read: boolean; wide: boolean; table: string | null },
  floor: string,
): string | null {
  if (!at.read) return null;

  return !at.wide && at.table != null ? at.table : floor;
}

/** The title the service shows (sc-110934): Service or Next on their own tabs, and Floor's otherwise. */
export function serviceTitle(
  at: { tabs: readonly ServiceTabId[]; tab: ServiceTabId; floor: string | null },
  words: { service: string; next: string },
): string | null {
  if (at.tabs.includes(at.tab) && at.tab === 'service') return words.service;
  if (at.tabs.includes(at.tab) && at.tab === 'next' && at.floor != null) return words.next;

  return at.floor;
}

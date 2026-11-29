export type ServiceTabId = 'floor' | 'service';

/** The service's tabs (sc-4009): Floor, then Service, for service.manage, and no bar without it; Next (sc-1361) and Team (sc-36034) join when their stories land. */
export function serviceTabs(manage: boolean): readonly ServiceTabId[] {
  return manage ? ['floor', 'service'] : [];
}

/** Floor's way in (sc-98893) always opens the service on Floor. */
export const OPENS_ON: ServiceTabId = 'floor';

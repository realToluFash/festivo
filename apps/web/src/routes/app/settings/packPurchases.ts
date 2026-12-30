/** A pack paid from this tab that the provider's webhook has not confirmed yet (sc-3932). */
export interface PackPurchase {
  transactionId: string;
  credits: number;
  paidAt: number;
}

const keyOf = (organisationId: string) => `soirely.packPurchases.${organisationId}`;

/** Session storage is the tab's own, so the waiting line outlives a reload and shows in no other tab. */
export function readPackPurchases(organisationId: string): PackPurchase[] {
  try {
    const raw: unknown = JSON.parse(window.sessionStorage.getItem(keyOf(organisationId)) ?? '[]');

    return Array.isArray(raw)
      ? raw.filter(
          (one): one is PackPurchase =>
            typeof one === 'object' &&
            one != null &&
            typeof (one as PackPurchase).transactionId === 'string' &&
            typeof (one as PackPurchase).credits === 'number' &&
            typeof (one as PackPurchase).paidAt === 'number',
        )
      : [];
  } catch {
    return [];
  }
}

export function keepPackPurchases(
  organisationId: string,
  purchases: readonly PackPurchase[],
): void {
  try {
    if (purchases.length === 0) window.sessionStorage.removeItem(keyOf(organisationId));
    else window.sessionStorage.setItem(keyOf(organisationId), JSON.stringify(purchases));
  } catch {
    // Storage refused: the line lasts until a reload.
  }
}

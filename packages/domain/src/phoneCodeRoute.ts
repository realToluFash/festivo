export type CodeRoute =
  'whatsapp' | 'sms_fallback' | 'sms_chosen' | 'sms_preferred' | 'sms_only' | null;

/** Whether a text may follow the newest code, and whether WhatsApp failed to deliver it (sc-201615). */
export interface CodeReach {
  textAvailable: boolean;
  whatsAppFailed: boolean;
}

export const FULL_REACH: CodeReach = { textAvailable: true, whatsAppFailed: false };

export interface CodeWording {
  /** The one line saying where the code went, which changes in place as the route does. */
  line: 'whatsapp' | 'fallback' | 'chosen' | 'texted';
  /** The field and its messages speak of WhatsApp only while the code is only there. */
  fromWhatsApp: boolean;
  /** "Text it to me instead", offered only while the code is on WhatsApp alone. */
  offerText: boolean;
  /** Keep reading the route: WhatsApp may still hand over to SMS. */
  watch: boolean;
  /** WhatsApp failed and no text may follow: the screen says so in the line's place. */
  undelivered: boolean;
}

/** How the phone code screen words the code's route (sc-750), the same on web and in the app. */
export function codeWording(route: CodeRoute, reach: CodeReach = FULL_REACH): CodeWording {
  if (route === 'whatsapp')
    return {
      line: 'whatsapp',
      fromWhatsApp: true,
      offerText: reach.textAvailable && !reach.whatsAppFailed,
      watch: true,
      undelivered: reach.whatsAppFailed,
    };
  const texted = { fromWhatsApp: false, offerText: false, watch: false, undelivered: false };
  if (route === 'sms_fallback') return { line: 'fallback', ...texted };
  if (route === 'sms_chosen') return { line: 'chosen', ...texted };

  return { line: 'texted', ...texted };
}

/** What waits for credits after a send (sc-3932): its texts, its WhatsApp messages, and the guests they are for, each counted once. */
export interface HeldCounts {
  sms: number;
  whatsapp: number;
  guests: number;
}

interface HeldDelivery {
  guestId: string;
  channel: string;
  state: string;
  held?: string | null;
}

export function heldCountsOf(deliveries: readonly HeldDelivery[]): HeldCounts {
  const held = deliveries.filter(
    (one) =>
      one.state === 'queued' &&
      one.held === 'credits' &&
      (one.channel === 'sms' || one.channel === 'whatsapp'),
  );

  return {
    sms: held.filter((one) => one.channel === 'sms').length,
    whatsapp: held.filter((one) => one.channel === 'whatsapp').length,
    guests: new Set(held.map((one) => one.guestId)).size,
  };
}

/**
 * The sender's line, under eventMessages.held: one channel's whole sentence, or two lines, SMS first, with the email sentence once at the end of the second, its form by the guests (At 0 credits, Decided 6 Dec).
 */
export function heldSentLines(
  { sms, whatsapp, guests }: HeldCounts,
  t: (key: string, options: { count: number }) => string,
): string[] {
  if (sms > 0 && whatsapp > 0)
    return [
      t('eventMessages.held.smsAlone', { count: sms }),
      `${t('eventMessages.held.whatsAppAlone', { count: whatsapp })} ${t('eventMessages.held.emailsSent', { count: guests })}`,
    ];
  if (sms > 0) return [t('eventMessages.held.sms', { count: sms })];
  if (whatsapp > 0) return [t('eventMessages.held.whatsApp', { count: whatsapp })];

  return [];
}

/** Waiting for credits' row line: each channel with what waits on it, SMS first. */
export function heldListLine(
  held: readonly { channel: string }[],
  t: (key: string, options: Record<string, number>) => string,
): string {
  const sms = held.filter((one) => one.channel === 'sms').length;
  const whatsapp = held.filter((one) => one.channel === 'whatsapp').length;

  if (sms > 0 && whatsapp > 0) return t('eventMessages.held.lineBoth', { sms, whatsapp });

  return sms > 0
    ? t('eventMessages.held.lineSms', { count: sms })
    : t('eventMessages.held.lineWhatsApp', { count: whatsapp });
}

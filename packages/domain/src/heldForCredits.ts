/** What waits for credits after a send (sc-3932): its texts, its WhatsApp messages, and the guests they are for that it emailed, each counted once. */
export interface HeldCounts {
  sms: number;
  whatsapp: number;
  emailed: number;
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

  const emailed = new Set(
    deliveries
      .filter((one) => one.channel === 'email' && one.state !== 'not_sent')
      .map((one) => one.guestId),
  );

  return {
    sms: held.filter((one) => one.channel === 'sms').length,
    whatsapp: held.filter((one) => one.channel === 'whatsapp').length,
    emailed: new Set(held.map((one) => one.guestId).filter((guest) => emailed.has(guest))).size,
  };
}

/**
 * The sender's line, under eventMessages.held: a line a channel, SMS first, with the email sentence once at the end of the last, only when the send emailed a held guest, its form by those guests (At 0 credits, Decided 7 Dec).
 */
export function heldSentLines(
  { sms, whatsapp, emailed }: HeldCounts,
  t: (key: string, options: { count: number }) => string,
): string[] {
  const lines = [
    ...(sms > 0 ? [t('eventMessages.held.smsAlone', { count: sms })] : []),
    ...(whatsapp > 0 ? [t('eventMessages.held.whatsAppAlone', { count: whatsapp })] : []),
  ];
  const last = lines.length - 1;

  if (last < 0 || emailed === 0) return lines;

  return lines.map((line, at) =>
    at === last ? `${line} ${t('eventMessages.held.emailsSent', { count: emailed })}` : line,
  );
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

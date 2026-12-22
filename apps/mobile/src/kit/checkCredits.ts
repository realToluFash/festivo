import type { GuestMessageChannel, GuestMessageCheck } from '@soirely/api-client';
import { creditsUseKey, tellHold } from '@soirely/domain';

export type CreditLine =
  | { kind: 'emailFree' }
  | {
      kind: 'uses';
      key: 'textsUse' | 'whatsAppUse' | 'textsAndWhatsAppUse';
      count: number;
      after: number | null;
    }
  | { kind: 'emailEitherWay' }
  | { kind: 'waits'; key: 'whatsAppHeld' | 'smsHeld'; count: number };

/** What the check says of credits, as the web's: what goes now uses them, what the balance does not cover waits with WhatsApp's line first, and nothing promises the balance after while anything waits (sc-3946, sc-3963). */
export function creditLines(
  check: Pick<
    GuestMessageCheck,
    'credits' | 'textsHeld' | 'whatsAppHeld' | 'toldByTexts' | 'toldByWhatsApp'
  >,
  channels: readonly GuestMessageChannel[],
): CreditLine[] {
  if (check.credits == null) return [];
  const sms = channels.includes('sms');
  const whatsApp = channels.includes('whatsapp');

  if (!sms && !whatsApp) return [{ kind: 'emailFree' }];

  const textsHeld = sms ? check.textsHeld : 0;
  const whatsAppHeld = whatsApp ? check.whatsAppHeld : 0;
  const waiting = textsHeld + whatsAppHeld > 0;
  const lines: CreditLine[] = [];

  if (check.credits.used > 0)
    lines.push({
      kind: 'uses',
      key: creditsUseKey(check, channels),
      count: check.credits.used,
      after: waiting ? null : check.credits.after,
    });
  if (waiting && channels.includes('email')) lines.push({ kind: 'emailEitherWay' });
  if (whatsAppHeld > 0) lines.push({ kind: 'waits', key: 'whatsAppHeld', count: whatsAppHeld });
  if (textsHeld > 0) lines.push({ kind: 'waits', key: 'smsHeld', count: textsHeld });

  return lines;
}

type TellCreditLine =
  | Extract<CreditLine, { kind: 'uses' }>
  | ({ kind: 'tellWaits' } & NonNullable<ReturnType<typeof tellHold>>);

export function tellCreditLines(
  figures: Pick<
    GuestMessageCheck,
    'credits' | 'textsHeld' | 'whatsAppHeld' | 'toldByEmail' | 'toldByTexts' | 'toldByWhatsApp'
  >,
  channels: readonly GuestMessageChannel[],
): TellCreditLine[] {
  if (!channels.includes('sms') && !channels.includes('whatsapp')) return [];

  const lines = creditLines(figures, channels).filter((line) => line.kind === 'uses');
  const hold = tellHold(figures);
  if (hold == null) return lines;

  return [...lines, { kind: 'tellWaits', ...hold }];
}

/** Also send Reminders to answer by SMS (sc-163997): in the reminders line's place while their SMS is off, with the credit lines, and never at 0. */
export function remindersTextsOffer(
  check: Pick<GuestMessageCheck, 'remindersTexts'>,
  lines: readonly CreditLine[],
): { credits: number; noEmail: number } | null {
  const offer = check.remindersTexts;
  const shown = lines.some((line) => line.kind === 'uses' || line.kind === 'waits');

  return shown && offer != null && offer.credits > 0 ? offer : null;
}

/** Also send Reminders to answer by WhatsApp (sc-181859): its checkbox while off, its figure alone once on; with the credit lines, and never at 0. */
export function remindersWhatsAppOffer(
  check: Pick<GuestMessageCheck, 'remindersWhatsApp'>,
  lines: readonly CreditLine[],
): { credits: number; noEmail: number; on: boolean } | null {
  const offer = check.remindersWhatsApp;
  const shown = lines.some((line) => line.kind === 'uses' || line.kind === 'waits');

  return shown && offer != null && offer.credits > 0 ? offer : null;
}

/** What Reminders to answer would then take for the guests an invitation texts, if nobody answers (sc-5937): the last of the credit lines, so only with them, and never at 0. */
export function remindersFigure(
  check: Pick<GuestMessageCheck, 'reminders'>,
  lines: readonly CreditLine[],
): number | null {
  const reminders = check.reminders ?? 0;
  const shown = lines.some((line) => line.kind === 'uses' || line.kind === 'waits');

  return shown && reminders > 0 ? reminders : null;
}

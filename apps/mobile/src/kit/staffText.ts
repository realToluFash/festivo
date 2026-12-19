import type { StaffEntry, StaffTextCheck, StaffTextResult } from '@soirely/api-client';
import type { BriefingNote } from '@soirely/domain';
import type { TFunction } from 'i18next';

import { clockAt } from './myNight.ts';
import { acts } from './staffRoster.ts';

/** Text the link: a person who can be given a link, whose number has not stopped texts, with no text of the link sending or waiting. */
export function offersText(entry: StaffEntry, manages: boolean, asking: boolean): boolean {
  return acts(entry, manages) && !asking && !entry.textsStopped && entry.linkText == null;
}

export function showsStopped(entry: StaffEntry, manages: boolean): boolean {
  return acts(entry, manages) && entry.textsStopped;
}

/** Who Text links to {n} counts: No link yet, Copied or Shared, with a number texts can be sent to, texts not stopped and no text waiting. */
export function owedText(entry: StaffEntry): boolean {
  return (
    entry.mobile != null &&
    !entry.contactsErased &&
    !entry.textsStopped &&
    entry.linkText == null &&
    entry.linkTextNotDeliveredReason !== 'no_country_price' &&
    (entry.link === 'none' || entry.link === 'copied' || entry.link === 'shared')
  );
}

export function owedCount(staff: readonly StaffEntry[]): number {
  return staff.filter(owedText).length;
}

export interface TextNote {
  kind: 'sending' | 'held' | 'waits' | 'notDelivered';
  line: string;
}

/** The line a person's text adds under their link: sending, held, waiting for the morning, or not delivered. */
export function textNote(t: TFunction, entry: StaffEntry, locale: string): TextNote | null {
  if (entry.mobile == null || entry.contactsErased) return null;
  const text = entry.linkText;
  if (text?.state === 'sending') return { kind: 'sending', line: t('staffText.sending') };
  if (text?.state === 'held') return { kind: 'held', line: t('staffText.held') };
  if (text?.state === 'waits')
    return { kind: 'waits', line: t('staffText.waits', { time: text.until ?? '' }) };
  if (entry.linkTextNotDeliveredReason != null)
    return {
      kind: 'notDelivered',
      line: t('notices.failed', {
        reason: t(`notices.reason.${entry.linkTextNotDeliveredReason}`),
      }),
    };
  if (entry.linkTextNotDeliveredAt != null)
    return {
      kind: 'notDelivered',
      line: t('staffText.notDelivered', { time: clockAt(entry.linkTextNotDeliveredAt, locale) }),
    };

  return null;
}

/** The roster row's link word, with the text's line or Stopped texts after it. */
export function rowLinkWord(
  t: TFunction,
  word: string,
  entry: StaffEntry,
  locale: string,
  shownInBriefing?: BriefingNote,
): string {
  const note =
    textNote(t, entry, locale) ??
    (entry.mobile != null && !entry.contactsErased && entry.textsStopped
      ? { kind: 'stopped', line: t('staffText.stopped') }
      : null);

  return note == null || note.kind === shownInBriefing ? word : `${word} · ${note.line}`;
}

export interface CheckLine {
  kind: 'uses' | 'sms' | 'total' | 'after' | 'waits' | 'quiet';
  words: string;
}

/** sc-3931's check with sc-3963's credit lines: what the texts use, the balance after only while nothing waits, what waits for credits, and the night's wait. */
export function checkLines(t: TFunction, check: StaffTextCheck, one: boolean): CheckLine[] {
  const waiting = check.waitForCredits > 0;
  const uses = one
    ? t('staffText.thisTextUses', { count: check.credits.used })
    : t('eventMessages.textsUse', { count: check.credits.used });
  const after = t('eventMessages.creditsAfter', { count: check.credits.after });
  const lines: CheckLine[] = [];

  if (check.credits.used > 0)
    lines.push(
      one && !waiting ? { kind: 'uses', words: `${uses} ${after}` } : { kind: 'uses', words: uses },
    );
  if (!one && !waiting) lines.push({ kind: 'after', words: after });
  if (waiting)
    lines.push({
      kind: 'waits',
      words: t('eventMessages.smsHeld', { count: check.waitForCredits }),
    });
  if (check.quiet != null)
    lines.push({
      kind: 'quiet',
      words: t('eventMessages.smsWaits', {
        count: check.quiet.people,
        time: check.quiet.until ?? '',
      }),
    });

  return lines;
}

/** The briefing's check (sc-95657) with sc-3963's lines: the SMS that go and what they use, the total, the balance after, what waits for credits, and the night's wait. */
export function briefingCheckLines(t: TFunction, check: StaffTextCheck): CheckLine[] {
  const lines: CheckLine[] = [];

  if (check.messages > 0)
    lines.push({
      kind: 'sms',
      words: `${t('briefing.smsLine', { count: check.messages })} · ${t('briefing.credits', { count: check.credits.used })}`,
    });
  lines.push({ kind: 'total', words: t('briefing.total', { count: check.credits.used }) });
  lines.push({
    kind: 'after',
    words: t('eventMessages.creditsAfter', { count: check.credits.after }),
  });
  if (check.waitForCredits > 0)
    lines.push({
      kind: 'waits',
      words: t('eventMessages.smsHeld', { count: check.waitForCredits }),
    });
  if (check.quiet != null)
    lines.push({
      kind: 'quiet',
      words: t('eventMessages.smsWaits', {
        count: check.quiet.people,
        time: check.quiet.until ?? '',
      }),
    });

  return lines;
}

/** Who the many's check passes by: no mobile number, and numbers that stopped texts unless `stopped` is false, as for the briefing, which counts those only in its result (sc-95657, Decided 26 Nov). */
export function skipLines(t: TFunction, check: StaffTextCheck, stopped: boolean): string[] {
  return [
    ...(check.noMobile > 0 ? [t('staffText.noMobileCount', { count: check.noMobile })] : []),
    ...(stopped && check.stopped > 0
      ? [t('staffText.stoppedCount', { count: check.stopped })]
      : []),
  ];
}

/** Each sentence only above 0, each with its full stop. */
export function resultLines(t: TFunction, result: StaffTextResult): string[] {
  const time = result.until ?? '';

  return [
    ...(result.sending > 0 ? [t('staffText.sendingToCount', { count: result.sending })] : []),
    ...(result.noMobile > 0 ? [t('staffText.noMobileCount', { count: result.noMobile })] : []),
    ...(result.stopped > 0 ? [t('staffText.stoppedCount', { count: result.stopped })] : []),
    ...(result.held > 0 ? [t('staffText.heldCount', { count: result.held })] : []),
    ...(result.waits > 0 ? [t('staffText.waitCount', { count: result.waits, time })] : []),
  ];
}

/** One person's press: the link sending to them by name, or the line their row now reads, with a full stop. Null when nothing went and the row has no line to say. */
export function resultLine(
  t: TFunction,
  result: StaffTextResult,
  entry: StaffEntry,
  locale: string,
): string | null {
  if (result.held > 0) return t('staffText.heldSaid');
  if (result.waits > 0) return t('staffText.waitsSaid', { time: result.until ?? '' });
  if (result.sending > 0) return t('staffText.sendingTo', { name: entry.fullName });

  return textNote(t, entry, locale)?.line ?? null;
}

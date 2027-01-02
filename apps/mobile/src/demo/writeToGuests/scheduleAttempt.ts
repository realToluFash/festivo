import { laterAllowed } from '../../kit/scheduledMessages.ts';
import { type Line, goesWhen, laterDate, laterTime, reachedSaid } from './writeLines.ts';
import type { Ending, Message } from './writeFlow.ts';
import { type SendAttempt, sendLine } from './sendAttempt.ts';
import { type Say, type Speech, story } from './writeWords.ts';

/** What Check status finds of a schedule whose reply was lost (sc-219202). */
export type Finds =
  | 'scheduled'
  | 'sent'
  | 'cancelled'
  | 'nobody'
  | 'tooLate'
  | 'finished'
  | 'nothing'
  | 'refused'
  | 'noAccess';

/** A Schedule that may have reached Soirely, from its press until what became of it is known. */
export interface ScheduleAttempt {
  state: 'waiting' | 'unsure' | 'looking';
  goesAt: string;
  /** How many checks could not tell. */
  tries: number;
  finds: Finds;
  /** Which check is under way, so that it goes on wherever the host is. */
  look?: number;
}

/** A Schedule (sc-219202), or with no time of its own a Send (sc-224837). */
export type Attempt = ScheduleAttempt | SendAttempt;

/** A Schedule known not to have gone: the check says so until it is left, and Later opens on its time. */
export interface Missed {
  why: 'offline' | 'refused';
  goesAt: string;
  /** A Send was refused since: the check says that instead, and only the time is kept. */
  passed?: true;
}

const TOO_LATE_HOURS = 48;

export function attemptLine(t: Say, attempt: Attempt): string | null {
  if (attempt.goesAt == null) return sendLine(t, attempt);
  const { state, tries } = attempt;
  if (state === 'waiting') return null;
  if (state === 'looking') return t('eventMessages.checkingStatus');

  return story(t, tries > 0 ? 'scheduleStillUnsure' : 'scheduleUnsure');
}

/** The time asked for. It never says that the message is scheduled. */
export function chosenLine(speech: Speech, goesAt: string): Line {
  const shown = goesWhen(speech, goesAt);

  return { shown, said: `${speech.t('eventMessages.dateAndTime')}. ${shown}` };
}

/** The line of an attempt's row in the list: the time alone while its reply may still come. */
export function attemptRow(speech: Speech, attempt: ScheduleAttempt): Line {
  const line = attemptLine(speech.t, attempt);

  return line == null ? chosenLine(speech, attempt.goesAt) : { shown: line, said: line };
}

export function missedLine(speech: Speech, { why, goesAt }: Missed): string {
  return speech.t(
    why === 'offline' ? 'eventMessages.scheduleOffline' : 'eventMessages.scheduleRefused',
    { date: laterDate(speech, goesAt), time: laterTime(speech, goesAt) },
  );
}

/** A kept time that has become too soon, or is past the event, is said to be wrong as Later opens on it. */
export function missedIsWrong({ event }: Pick<Speech, 'event'>, missed: Missed | null): boolean {
  return (
    missed != null && !laterAllowed(Date.parse(missed.goesAt), event.endsAt, Date.parse(event.now))
  );
}

export function endedLines(speech: Speech, { why, at, by }: Ending): readonly string[] {
  const { t } = speech;
  const time = laterTime(speech, at);
  if (why === 'nobody') return [t('eventMessages.nobodyDueLine', { time })];
  if (why === 'tooLate')
    return [
      `${t('eventMessages.notSentTooLate')}.`,
      t('eventMessages.tooLateWhy', { count: TOO_LATE_HOURS }),
    ];
  const line = t('eventMessages.cancelledBy', { name: by ?? t('eventMessages.soirely'), time });

  return why === 'finished' ? [line, t('eventMessages.finishedWhy')] : [line];
}

export function endedRow(speech: Speech, { why, at, by }: Ending): string {
  const { t } = speech;
  const time = laterTime(speech, at);
  if (why === 'nobody') return t('eventMessages.nobodyDueRow', { time });
  if (why === 'tooLate') return t('eventMessages.notSentTooLate');

  return t('eventMessages.cancelledByRow', { name: by ?? t('eventMessages.soirely'), time });
}

export function foundSaid(speech: Speech, message: Message): string {
  const { t } = speech;
  if (message.ended != null) return endedLines(speech, message.ended).join(' ');
  if (message.sending != null) return t('eventMessages.queued', { count: message.people });
  if (message.state !== 'scheduled' || message.goesAt == null) return reachedSaid(t, message);

  return t('eventMessages.scheduledSaid', {
    date: laterDate(speech, message.goesAt),
    time: laterTime(speech, message.goesAt),
  });
}

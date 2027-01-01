import { type RunOutPanelRead, type ServiceRoom, nextCourse } from '@soirely/domain';

import { type BulkRow, bulkRows, confirmNote, confirmTitle } from '../../kit/runOutWords.ts';
import { AskDialog } from '../serviceNext/AskDialog.tsx';
import type { Speech } from '../writeToGuests/writeWords.ts';
import { useSpeech } from '../writeToGuests/WriteSpeech.tsx';
import { type Bulk, type Now, isOnline } from './leadNow.ts';
import type { LeadActs } from './leadScreen.ts';
import { courseWord, leavesOut } from './leadWords.ts';
import { isCourse, isFlagged } from './leadWorld.ts';

/** Moving the room on, and ending service, each ask first. */
export function StepQuestion({
  step,
  room,
  now,
  asked,
  acts,
}: {
  step: 'next' | 'end';
  room: ServiceRoom;
  now: Now;
  asked: number;
  acts: LeadActs;
}) {
  const speech = useSpeech();
  const { t } = speech;
  const word = (course: { id: string } | null) =>
    course != null && isCourse(course.id) ? courseWord(speech, course.id) : '';
  const current = word(room.course);
  const next = word(nextCourse(room));
  const asks = {
    asked,
    state:
      now.sent != null ? ('waits' as const) : isOnline(now) ? ('on' as const) : ('off' as const),
    onGo: acts.confirm,
    onStay: acts.close,
    testID: 'lead.question',
  };

  return step === 'next' ? (
    <AskDialog
      {...asks}
      title={t('service.run.nextTitle', { course: next })}
      lines={[t('service.run.nextLine', { current })]}
      go={t('service.run.nextMove', { course: next })}
      stay={t('service.run.nextStay', { current })}
    />
  ) : (
    <AskDialog
      {...asks}
      kind="second"
      title={t('service.run.endTitle')}
      lines={[t('service.run.endLine')]}
      go={t('service.run.endGo')}
      stay={t('service.run.endKeep')}
    />
  );
}

/** Whom a choice for everyone leaves as they are: who has a flag, by name, then who was asked at the table. Serve without leaves out only who was asked. */
function leftAsTheyAre(speech: Speech, panel: RunOutPanelRead, row: BulkRow): string[] {
  const flagged = row.ask
    ? []
    : panel.waiting
        .filter(({ flags, askedAt }) => isFlagged(flags) && (row.with != null || askedAt != null))
        .map(({ name }) => name);

  return [leavesOut(speech, flagged) ?? '', confirmNote(speech.i18n.t, panel, row)].filter(
    (line) => line !== '',
  );
}

/** A choice for everyone who waits, and for guests still to come. */
export function BulkQuestion({
  panel,
  choice,
  asked,
  acts,
}: {
  panel: RunOutPanelRead;
  choice: Bulk;
  asked: number;
  acts: LeadActs;
}) {
  const speech = useSpeech();
  const { t, i18n } = speech;
  const row = bulkRows(i18n.t, panel).find(
    (one) => one.ask === choice.ask && (one.ask || one.with === choice.with),
  );
  if (row == null) return null;

  return (
    <AskDialog
      asked={asked}
      title={confirmTitle(i18n.t, panel, row)}
      lines={leftAsTheyAre(speech, panel, row)}
      go={row.label}
      stay={t('service.going.runOut.cancel')}
      onGo={acts.chooseAll}
      onStay={acts.close}
      testID="lead.question"
    />
  );
}

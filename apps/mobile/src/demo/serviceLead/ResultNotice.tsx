import type { ServiceRoom } from '@soirely/domain';

import { serviceRefusalTitle } from '../../components/serviceRefusalTitle.ts';
import { useReadOut } from '../../components/ReadOut.tsx';
import { NoticeCard } from '../guestPage/GuestPageParts.tsx';
import { spoken } from '../serviceNext/nextWords.ts';
import type { Speech } from '../writeToGuests/writeWords.ts';
import { useSpeech } from '../writeToGuests/WriteSpeech.tsx';
import type { Result } from './leadNow.ts';
import { courseWord } from './leadWords.ts';
import { nameOfCourse, nameOfTable } from './leadWorld.ts';

function firedWords(
  { t, ...speech }: Speech,
  { course, scope, fired, refused, movedTo }: Extract<Result, { kind: 'fired' }>,
  room: ServiceRoom,
): string {
  const name = nameOfCourse(course);
  if (fired.length === 0 && refused.length === 0)
    return t('service.run.nothingChanged', {
      course: name,
      scope:
        scope.kind === 'section'
          ? (room.sections.find(({ id }) => id === scope.id)?.name ?? '')
          : t(scope.kind === 'all' ? 'service.run.scopeAll' : 'service.run.scopeChoose'),
    });

  return [
    t('service.run.fired', { course: name, count: fired.length }),
    ...refused.map(({ table }) => t('service.run.refused', { table: nameOfTable(table) })),
    ...(movedTo == null ? [] : [t('service.run.movedOn', { course: courseWord(speech, course) })]),
  ].join(' ');
}

/** What the last fire came to, or why a step was turned down. It stays until the next one. */
export function ResultNotice({ result, room }: { result: Result; room: ServiceRoom }) {
  const speech = useSpeech();
  const { t, i18n, language } = speech;
  const words =
    result.kind === 'fired'
      ? { title: firedWords(speech, result, room) }
      : result.kind === 'refused'
        ? {
            title: serviceRefusalTitle(i18n.t, language, result.step, ''),
            line:
              result.step === 'fire' && result.table != null
                ? t('service.run.refused', { table: nameOfTable(result.table) })
                : undefined,
          }
        : null;
  useReadOut(words == null ? null : spoken([words.title, 'line' in words && words.line]));
  if (words == null) return null;

  return (
    <NoticeCard
      look={result.kind === 'fired' ? 'emerald' : 'ruby'}
      {...words}
      testID="lead.result"
    />
  );
}

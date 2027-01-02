import { useState } from 'react';

import { eventNamed } from '../overviewStages/eventNamed.ts';
import { owedOf } from '../overviewStages/overviewStagesSample.ts';
import { ReplyBySheet } from '../replyBy/ReplyBySheet.tsx';
import { speechIn } from '../replyBy/replyByWords.ts';
import type { PartProps } from './EditPart.tsx';
import { locks } from './partFlow.ts';
import { latestOf, refusedNow } from './partLatest.ts';
import { PartNotice } from './PartNotice.tsx';
import { usePart } from './usePart.ts';

/** Reply by keeps its own sheet. What its save comes back with is told as every other part's is. */
export function EditReplyBy({
  told,
  language,
  server,
  opens,
  onTold,
  onSaved,
  onClose,
  onEvents,
}: PartProps) {
  const speech = speechIn(language);
  const { t } = speech;
  const { event, replyBy } = told;
  const [version, setVersion] = useState(0);
  const [asks, setAsks] = useState<'latest' | 'events' | null>(null);
  const { flow, send, readLatest, stopReading } = usePart({
    part: 'replyBy',
    server,
    onRefused: (refusal) => onTold(refusedNow(refusal)),
    onLatest: (latest) => {
      onTold(latestOf(latest));
      if (latest === 'moved') setVersion((last) => last + 1);
      else onClose();
    },
  });
  const { refusal } = flow;
  const question =
    asks === 'latest'
      ? {
          title: t('eventEdit.showLatestTitle'),
          line: t('eventEdit.showLatestBody'),
          confirm: t('eventEdit.showLatest'),
          onConfirm: () => {
            setAsks(null);
            readLatest();
          },
        }
      : {
          title: t('eventEdit.discardTitle'),
          line: t('eventEdit.discardLine'),
          confirm: t('eventEdit.discard'),
          onConfirm: onEvents,
        };

  return (
    <ReplyBySheet
      key={version}
      event={{
        named: eventNamed(event, language),
        startsAt: event.startsAt,
        zone: event.timeZone,
        saved: replyBy,
        noReply: owedOf(told.guests),
        now: told.now,
      }}
      language={language}
      inMenu={false}
      saving={flow.waits === 'save' ? 'onItsWay' : refusal === 'notSaved' ? 'failed' : 'none'}
      opens={version === 0 ? opens?.replyBy : undefined}
      refused={
        refusal == null || refusal === 'notSaved'
          ? null
          : {
              notice: (
                <PartNotice
                  flow={flow}
                  speech={speech}
                  onLatest={() => (flow.notRead ? readLatest() : setAsks('latest'))}
                  onEvents={() => setAsks('events')}
                  testID="demo.editPart.notice"
                />
              ),
              locks: locks(flow),
              waits: flow.waits === 'latest',
              onLeave: stopReading,
              question:
                asks == null
                  ? null
                  : {
                      ...question,
                      keep: t('eventEdit.keepEditing'),
                      onKeep: () => setAsks(null),
                    },
            }
      }
      onSave={(day) => send(() => onSaved((last) => ({ ...last, replyBy: day })))}
      onClose={onClose}
    />
  );
}

import { type ComponentProps, useEffect, useRef, useState } from 'react';
import { I18nextProvider } from 'react-i18next';
import { View, type ViewInstance } from 'react-native';

import { type Picking, PickerLayer, pick, rememberOpener } from '../../components/MomentPick.tsx';
import { putKeysAway } from '../../components/keyboardWatch.ts';
import { SETTLED_MS } from '../../components/Screen.tsx';
import { moveKeysBack } from '../../components/screenReaderFocus.ts';
import { useSystemBack } from '../../components/useSystemBack.ts';
import { datesAsk, replyByAfterStart } from '../events/ReplyBy.ts';
import { eventNamed } from '../overviewStages/eventNamed.ts';
import { type Told, owedOf } from '../overviewStages/overviewStagesSample.ts';
import { ReplyByFrame } from '../replyBy/ReplyByFrame.tsx';
import { closeQuestion, longDay } from '../replyBy/replyByLines.ts';
import { ReplyByQuestion } from '../replyBy/ReplyByQuestion.tsx';
import { type Language, speechIn } from '../replyBy/replyByWords.ts';
import type { BodyHandle } from '../writeToGuests/WriteLayer.tsx';
import { CurrencyForm, TypeForm } from './ChoiceForm.tsx';
import { DatesForm, type ZoneAsked, leftBy } from './DatesForm.tsx';
import { HostsForm } from './HostsForm.tsx';
import { NameForm } from './NameForm.tsx';
import { type Latest, type Server, locks, savesOn } from './partFlow.ts';
import type { FormProps, Hold, Sent } from './partForm.ts';
import { latestOf, refusedNow } from './partLatest.ts';
import { PartNotice } from './PartNotice.tsx';
import {
  type Draft,
  type Field,
  type Part,
  differs,
  draftOf,
  savedAs,
  startsAt,
  wrongsIn,
} from './partRules.ts';
import type { Opens } from './partStates.ts';
import { usePart } from './usePart.ts';
import { VenueForm } from './VenueForm.tsx';
import { ZoneSheet } from './ZoneSheet.tsx';

const ID = 'demo.editPart';
const SHOWN_MS = 80;

const TITLES: Record<Part, string> = {
  name: 'eventPage.eventName',
  type: 'eventForm.type',
  dates: 'eventPage.dates',
  venue: 'eventPage.venue',
  hosts: 'eventHosts.heading',
  currency: 'eventForm.currency',
};

const NO_OPENS: Opens = {};

export type Change = (last: Told) => Told;

export interface PartProps {
  told: Told;
  language: Language;
  server: Server;
  opens?: Opens | undefined;
  onTold: (change: Change) => void;
  /** Saved: what the event is now, and the page says so. */
  onSaved: (change: Change) => void;
  onClose: () => void;
  onEvents: () => void;
}

/** `events` leaves for Events with the change thrown away, as `discard` does for the page. */
type Question = 'discard' | 'events' | 'latest' | 'sooner';

/** One part of an event in its own form. Its save changes that part alone. */
export function EditPart({
  part,
  told,
  language,
  server,
  opens = NO_OPENS,
  onTold,
  onSaved,
  onClose,
  onEvents,
}: PartProps & { part: Part }) {
  const speech = speechIn(language);
  const { t, locale, i18n } = speech;
  const { event, replyBy } = told;
  const [first] = useState(() => {
    const was = draftOf(event);
    const moved = opens.starts == null ? null : startsAt(was, opens.starts, locale);

    return {
      draft: { ...was, ...moved?.draft, ...opens.draft },
      left: moved == null ? undefined : leftBy(speech, was, moved),
    };
  });
  const [draft, setDraft] = useState<Draft>(first.draft);
  const [tried, setTried] = useState(opens.shows === 'refused');
  const [question, setQuestion] = useState<Question | null>(() =>
    opens.shows === 'discard' || opens.shows === 'latest' || opens.shows === 'sooner'
      ? opens.shows
      : null,
  );
  const [picking, setPicking] = useState<Picking | null>(null);
  const [zone, setZone] = useState<ZoneAsked | null>(null);
  const [sent, setSent] = useState<Sent | null>(null);
  const [version, setVersion] = useState(0);
  const [dragging, setDragging] = useState(false);
  const body = useRef<BodyHandle>(null);
  const notice = useRef<ViewInstance>(null);
  const zoneFrom = useRef<ViewInstance>(null);
  const { flow, send, readLatest, stopReading } = usePart({
    part,
    server,
    start: opens.flow,
    onRefused: (refusal) => {
      onTold(refusedNow(refusal));
      if (refusal === 'inUse') setDraft(draftOf(event));
    },
    onLatest: (latest) => showLatest(latest),
  });
  const changed = differs(part, draft, event);
  const wrongs = wrongsIn(part, draft, event);
  const held: Hold =
    flow.waits != null ? 'held' : locks(flow) || flow.refusal === 'inUse' ? 'locked' : 'none';
  const replyByTo = part === 'dates' ? replyByAfterStart(replyBy, draft.startDate) : null;
  const owed = owedOf(told.guests);
  const closes = datesAsk(replyBy, replyByTo, new Date(told.now), draft.zone, owed);

  function showLatest(latest: Exclude<Latest, 'notRead'>) {
    const change = latestOf(latest);
    onTold(change);
    if (part === 'dates' && latest !== 'moved') {
      onClose();
      return;
    }
    setDraft(draftOf(change(told).event));
    setTried(false);
    setSent(null);
    setVersion((last) => last + 1);
    setTimeout(() => setSent({ field: 'first', words: null }), SHOWN_MS);
  }

  useEffect(() => {
    if (flow.refusal == null) return undefined;
    const shown = setTimeout(() => body.current?.show(notice.current), SHOWN_MS);

    return () => clearTimeout(shown);
  }, [flow.refusal, flow.notRead]);

  const errorAt = (field: Field): string | null => {
    const wrong = wrongs.find((one) => one.field === field);
    const soon = field === 'ends' || wrong?.key === 'eventHosts.duplicate';

    return wrong == null || (!tried && !soon) ? null : t(wrong.key, wrong.values ?? {});
  };
  const commit = () => {
    setQuestion(null);
    send(() =>
      onSaved((last) => ({
        ...last,
        event: savedAs(part, draft, last.event),
        replyBy: replyByTo ?? last.replyBy,
      })),
    );
  };
  const save = () => {
    if (!savesOn(flow, changed)) return;
    const [wrong] = wrongs;
    if (wrong != null) {
      setTried(true);
      setSent({ field: wrong.field, words: t(wrong.key, wrong.values ?? {}) });
      return;
    }
    if (closes != null) setQuestion('sooner');
    else commit();
  };
  const leave = (to: 'discard' | 'events') => {
    if (flow.waits === 'save') return;
    if (flow.waits === 'latest') stopReading();
    if (!changed) {
      if (to === 'events') onEvents();
      else onClose();
      return;
    }
    putKeysAway();
    setQuestion(to);
  };
  const back = () => (question != null ? setQuestion(null) : leave('discard'));
  useSystemBack(true, back);

  const asked = () => {
    if (question === 'sooner' && closes != null && replyByTo != null)
      return {
        ...closeQuestion(speech, closes, replyByTo, {
          named: '',
          startsAt: event.startsAt,
          zone: draft.zone,
          saved: replyBy,
          noReply: owed,
          now: told.now,
        }),
        keep: t('eventEdit.keepEditing'),
        onConfirm: commit,
      };
    if (question === 'latest')
      return {
        title: t('eventEdit.showLatestTitle'),
        line: t('eventEdit.showLatestBody'),
        keep: t('eventEdit.keepEditing'),
        confirm: t('eventEdit.showLatest'),
        onConfirm: () => {
          setQuestion(null);
          readLatest();
        },
      };

    return question === 'discard' || question === 'events'
      ? {
          title: t('eventEdit.discardTitle'),
          line: t('eventEdit.discardLine'),
          keep: t('eventEdit.keepEditing'),
          confirm: t('eventEdit.discard'),
          onConfirm: question === 'events' ? onEvents : onClose,
        }
      : null;
  };
  const ask = asked();
  const form: FormProps = {
    event,
    draft,
    onDraft: (change) => setDraft((last) => ({ ...last, ...change })),
    errorAt,
    hold: held,
    sent,
    show: (view) => body.current?.show(view),
    speech,
  };
  const closeZone = () => {
    setZone(null);
    setTimeout(() => moveKeysBack(zoneFrom.current), SETTLED_MS);
  };

  return (
    <I18nextProvider i18n={i18n}>
      <ReplyByFrame
        title={t(TITLES[part])}
        event={eventNamed(event, language)}
        cancel={t('eventEdit.cancel')}
        verb={{
          label: t('eventEdit.savePart'),
          busyLabel: flow.waits === 'save' ? t('eventEdit.saving') : undefined,
          saving: t('eventEdit.saving'),
          off: !savesOn(flow, changed),
          onPress: save,
        }}
        onCancel={back}
        over={ask != null ? 'question' : picking != null || zone != null ? 'picker' : null}
        body={body}
        still={dragging}
        inMenu={false}
        testID={ID}
      >
        {flow.refusal != null && (
          <View ref={notice} collapsable={false}>
            <PartNotice
              flow={flow}
              speech={speech}
              onLatest={() => {
                putKeysAway();
                if (flow.notRead) readLatest();
                else setQuestion('latest');
              }}
              onEvents={() => leave('events')}
              testID={`${ID}.notice`}
            />
          </View>
        )}
        <FormOf
          key={version}
          part={part}
          form={form}
          opens={version === 0 ? opens : NO_OPENS}
          left={version === 0 ? first.left : undefined}
          ended={flow.refusal === 'ended'}
          replyMoves={
            replyBy == null || replyByTo == null
              ? null
              : t('replyBy.moves', {
                  old: longDay(speech, replyBy),
                  next: longDay(speech, replyByTo),
                })
          }
          onDragging={setDragging}
          onMoment={(next, from) => {
            rememberOpener(from);
            pick(next, setPicking);
          }}
          onZone={(next, from) => {
            zoneFrom.current = from.current;
            setZone(next);
          }}
        />
      </ReplyByFrame>
      {zone != null && (
        <ZoneSheet
          value={zone.value}
          start={zone.start}
          typed={zone.typed}
          speech={speech}
          onPick={(one) => {
            zone.onPick(one);
            closeZone();
          }}
          onClose={closeZone}
        />
      )}
      {picking != null && (
        <PickerLayer picking={picking} locale={locale} onClose={() => setPicking(null)} />
      )}
      {ask != null && (
        <ReplyByQuestion
          key={question}
          {...ask}
          onKeep={() => setQuestion(null)}
          testID={`${ID}.${question}`}
        />
      )}
    </I18nextProvider>
  );
}

/** Each part's own fields, in the one card its form has. */
function FormOf({
  part,
  form,
  opens,
  left,
  ended,
  replyMoves,
  onDragging,
  onMoment,
  onZone,
}: {
  part: Part;
  form: FormProps;
  opens: Opens;
} & Pick<ComponentProps<typeof HostsForm>, 'onDragging'> &
  Pick<ComponentProps<typeof DatesForm>, 'left' | 'ended' | 'replyMoves' | 'onMoment' | 'onZone'>) {
  switch (part) {
    case 'name':
      return <NameForm {...form} />;
    case 'type':
      return <TypeForm {...form} />;
    case 'dates':
      return (
        <DatesForm
          {...form}
          left={left}
          zoneTyped={opens.shows === 'zone' ? (opens.search ?? '') : undefined}
          ended={ended}
          replyMoves={replyMoves}
          onMoment={onMoment}
          onZone={onZone}
        />
      );
    case 'venue':
      return <VenueForm {...form} down={opens.down} offers={opens.offers} />;
    case 'hosts':
      return <HostsForm {...form} onDragging={onDragging} />;
    case 'currency':
      return <CurrencyForm {...form} search={opens.search} />;
  }
}

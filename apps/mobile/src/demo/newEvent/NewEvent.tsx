import { type ReactNode, type RefObject, useEffect, useMemo, useRef, useState } from 'react';
import { I18nextProvider } from 'react-i18next';
import { StyleSheet, View, type ViewInstance } from 'react-native';

import { putKeysAway, putKeysDownThen } from '../../components/keyboardWatch.ts';
import { SETTLED_MS } from '../../components/Screen.tsx';
import { moveTabletKeys } from '../../components/screenReaderFocus.ts';
import { ShellContext, useShellLayout } from '../../components/settingsShell.ts';
import { useSystemBack } from '../../components/useSystemBack.ts';
import { tokens } from '../../theme/tokens.ts';
import { useReturns } from '../addingGuests/useReturns.ts';
import { Behind } from '../Behind.tsx';
import { Heading } from '../coverEditor/CoverBehind.tsx';
import {
  type Flow,
  NO_COVER,
  STATES,
  done,
  editorCancelled,
  editorDiscarded,
  editorKept,
  flowOf,
  framed,
  hasPhoto,
  picked,
} from '../coverEditor/coverEditorRules.ts';
import { NewEventCover } from '../coverEditor/CoverPart.tsx';
import { CoverSpeech, useCoverWords } from '../coverEditor/CoverSpeech.tsx';
import { CropEditor } from '../coverEditor/CropEditor.tsx';
import { useCropping } from '../coverEditor/useCropping.ts';
import { type Picking, PickerLayer, pick, rememberOpener } from '../datePicker/MomentPick.tsx';
import { DatesForm } from '../editPart/DatesForm.tsx';
import { HostsForm } from '../editPart/HostsForm.tsx';
import { NameForm } from '../editPart/NameForm.tsx';
import { FieldViews, PartCard } from '../editPart/PartFields.tsx';
import type { FormProps } from '../editPart/partForm.ts';
import { timesIn } from '../editPart/partLines.ts';
import { type Field, savedAs } from '../editPart/partRules.ts';
import { VenueForm } from '../editPart/VenueForm.tsx';
import { NoticeCard } from '../guestPage/GuestPageParts.tsx';
import { ReplyByQuestion } from '../replyBy/ReplyByQuestion.tsx';
import type { Language } from '../replyBy/replyByWords.ts';
import { FADE_HIGH } from '../automaticMessages/moreFade.ts';
import { BringRefused, type Refusal } from '../requiredFields/wholeField.tsx';
import { Landscape } from '../settings/Frame.tsx';
import type { BodyHandle } from '../writeToGuests/WriteLayer.tsx';
import { LeadCard, type Opens as OpensList, TypeField, ZoneCard } from './NewEventCards.tsx';
import { NewEventFrame } from './NewEventFrame.tsx';
import { type Listed, NewEventLists } from './NewEventLists.tsx';
import { createdFrom } from './newEventRules.ts';
import { ENQUIRY, NEW_EVENT, ORG, PLACES, TODAY } from './newEventSample.ts';
import type { CardKey, Opener, Opens, Start } from './newEventStates.ts';
import { WAYS, backTo, openCreated, tabOf } from './newEventWays.ts';
import { newEventSpeech } from './newEventWords.ts';
import { ReadOnlyLayer } from './ReadOnlyLayer.tsx';
import { useLeaving } from './useLeaving.ts';
import { useNewEvent } from './useNewEvent.ts';

const ID = 'demo.newEvent';
const SHOWN_MS = 80;
/** Pressed, not typed in: a refusal puts the keys down for them. */
const BOXES: ReadonlySet<Field | 'first'> = new Set([
  'type',
  'starts',
  'ends',
  'timeZone',
  'currency',
]);
const DEVICE = { phone: 'phone', landscape: 'side', portrait: 'upright' } as const;

const coverAt = (cover: Opens['cover']): Flow =>
  cover === 'photo'
    ? STATES.newDone.flow
    : cover === 'crop'
      ? picked(flowOf(NO_COVER), 'wide')
      : flowOf(NO_COVER);

const listedAt = ({ shows, search }: Opens): Listed | null =>
  shows == null || shows === 'leaving' || shows === 'readOnly' || shows === 'startTime'
    ? null
    : { which: shows, typed: search };

/** Brings the card a link opens at into sight, once. */
function useSpotAt(at: CardKey | undefined, body: RefObject<BodyHandle | null>) {
  const spot = useRef<ViewInstance>(null);
  useEffect(() => {
    if (at == null) return undefined;
    const laidOut = setTimeout(() => body.current?.show(spot.current, false), SHOWN_MS);

    return () => clearTimeout(laidOut);
  }, [at, body]);

  return { at, spot };
}

/** One of the page's cards, which a link may open at. */
function Spot({
  card,
  opened: { at, spot },
  children,
}: {
  card: CardKey;
  opened: ReturnType<typeof useSpotAt>;
  children: ReactNode;
}) {
  return (
    <View {...(card === at && { ref: spot })} collapsable={false}>
      {children}
    </View>
  );
}

export interface NewEventProps {
  start: Start;
  language: Language;
  opener: Opener;
}

/** New event as a screen of its own, from an empty form to the event's Overview. */
export function NewEvent(props: NewEventProps) {
  return (
    <I18nextProvider i18n={newEventSpeech(props.language).i18n}>
      <CoverSpeech language={props.language}>
        <Page {...props} />
      </CoverSpeech>
    </I18nextProvider>
  );
}

function Page({ start, language, opener }: NewEventProps) {
  const { opens } = start;
  const speech = newEventSpeech(language);
  const { t, locale } = speech;
  const coverWords = useCoverWords();
  const layout = useShellLayout();
  const phone = layout === 'phone';
  const body = useRef<BodyHandle>(null);
  const cancelRef = useRef<ViewInstance>(null);
  const createRef = useRef<ViewInstance>(null);
  const [cover, setCover] = useState<Flow>(() => coverAt(opens.cover));
  const [list, setList] = useState<Listed | null>(() => listedAt(opens));
  const [picking, setPicking] = useState<Picking | null>(null);
  const pickedFrom = useRef<ViewInstance>(null);
  const [readOnly, setReadOnly] = useState(opens.shows === 'readOnly');
  const [removals, setRemovals] = useState(0);
  const [dragging, setDragging] = useState(false);
  const made = useNewEvent({
    start,
    speech,
    onReadOnly: () => {
      onFrom(createRef.current);
      setReadOnly(true);
    },
    onOpen: (draft) => leaving.go(() => openCreated(createdFrom(draft, hasPhoto(cover)))),
  });
  const { draft, onDraft, lead, hold, at } = made;
  const { editor } = cover;
  const home = () => backTo(opener);
  const leaving = useLeaving({
    typed: made.typed || hasPhoto(cover),
    stays: hold !== 'none',
    asked: opens.shows === 'leaving',
    home,
    ways: WAYS,
    onAsk: (from) => onFrom(from),
  });
  const { title, onFrom } = useReturns(leaving.asking || list != null || readOnly, { keys: true });
  const changeCover = (next: (flow: Flow) => Flow) => {
    setCover(next);
    made.onTyped();
  };
  const { actions, chooseRef, adjustRef } = useCropping({
    flow: cover,
    change: changeCover,
    hands: hasPhoto(cover) ? 'tall' : 'wide',
    keysBack: !phone,
  });
  const closeEditor = () =>
    changeCover((now) => (now.editor?.asking ? editorKept(now) : editorCancelled(now)));
  const back = () => {
    if (leaving.asking) leaving.keep();
    else if (readOnly) setReadOnly(false);
    else if (editor != null) closeEditor();
    else leaving.ask(home, cancelRef.current);
  };
  useSystemBack(true, back);
  const opened = useSpotAt(opens.at, body);
  const [fields] = useState(() => new Map<Field, ViewInstance>());
  const summary = useRef<ViewInstance>(null);
  const { sent } = made;
  const refusal = useMemo<Refusal | null>(
    () =>
      sent == null || sent.field === 'first'
        ? null
        : {
            shown: {
              get current() {
                return fields.get(sent.field as Field) ?? null;
              },
            },
            summary,
            closing: BOXES.has(sent.field),
            faded: FADE_HIGH.page,
            settled: () => undefined,
          },
    [sent, fields],
  );

  const [event] = useState(() => (opens.looks ? NEW_EVENT : savedAs('venue', draft, NEW_EVENT)));
  const showing = useRef<() => void>(() => undefined);
  useEffect(() => () => showing.current(), []);
  /** A box has no use for the keyboard. Its whole field is brought into sight by BringRefused, as one typed in is. */
  const toBox = (box: ViewInstance | null) => {
    showing.current();
    showing.current = putKeysDownThen(() => {
      if (!phone) moveTabletKeys(box);
    }, SETTLED_MS);
  };
  const form: FormProps = {
    event,
    draft,
    onDraft,
    errorAt: made.errorAt,
    hold,
    sent: made.sent,
    show: (view) => body.current?.show(view),
    speech,
  };
  const boxes: FormProps = { ...form, show: toBox };
  const opensList =
    (which: Listed['which']): OpensList =>
    (from) => {
      putKeysAway();
      onFrom(from.current);
      setList({ which });
    };
  const line =
    at === 'failed'
      ? ({ kind: 'fail', words: t('eventForm.notCreated'), heard: false } as const)
      : at === 'created'
        ? ({ kind: 'done', words: t('eventForm.created'), heard: false } as const)
        : made.fixing != null
          ? ({ kind: 'fail', words: made.fixing, heard: true } as const)
          : null;

  const left = (
    <>
      <Spot card="about" opened={opened}>
        <NameForm {...form} heading={<Heading glyph="info" title={t('eventForm.aboutHeading')} />}>
          <TypeField {...boxes} onOpen={opensList('type')} testID={`${ID}.type`} />
        </NameForm>
      </Spot>
      <Spot card="when" opened={opened}>
        <DatesForm
          {...boxes}
          replyMoves={null}
          ended={false}
          onMoment={(next, from) => {
            putKeysAway();
            rememberOpener(from);
            pickedFrom.current = from.current;
            pick(next, setPicking);
          }}
          onZone={() => undefined}
          opensAt={opens.shows === 'startTime' ? 'startTime' : undefined}
          among={{
            heading: (
              <Heading
                glyph="calendar"
                title={t('eventForm.whenHeading')}
                aside={timesIn(speech, draft.zone)}
              />
            ),
            today: TODAY,
            left: made.left,
          }}
        />
      </Spot>
      <Spot card="venue" opened={opened}>
        <VenueForm
          {...form}
          heading={<Heading glyph="pin" title={t('eventForm.venueHeading')} />}
          places={PLACES}
          down={opens.down}
          offers={opens.offers}
        />
      </Spot>
    </>
  );
  const right = (
    <>
      <Spot card="hosts" opened={opened}>
        <HostsForm
          {...form}
          heading={<Heading glyph="people" title={t('eventHosts.heading')} />}
          movesFrom={opens.moves}
          onDragging={setDragging}
        />
      </Spot>
      {lead != null && (
        <Spot card="lead" opened={opened}>
          <LeadCard
            lead={lead}
            removals={removals}
            hold={hold}
            onChoose={opensList('lead')}
            onRemove={() => {
              made.onLead(null);
              setRemovals((last) => last + 1);
            }}
            speech={speech}
            testID={`${ID}.lead`}
          />
        </Spot>
      )}
      <Spot card="cover" opened={opened}>
        <PartCard
          heading={<Heading glyph="photo" title={t('eventForm.coverHeading')} />}
          testID={`${ID}.cover`}
        >
          <NewEventCover
            flow={hold === 'none' ? cover : { ...cover, saving: 0 }}
            actions={actions}
            chooseRef={chooseRef}
            adjustRef={adjustRef}
          />
        </PartCard>
      </Spot>
      <Spot card="zone" opened={opened}>
        <ZoneCard
          form={boxes}
          filledFrom={
            draft.currency !== made.first.blank.currency
              ? undefined
              : lead == null
                ? t('eventForm.defaultsHint', { name: ORG.name })
                : t('enquiries.event.fromBudget')
          }
          onZone={opensList('timeZone')}
          onCurrency={opensList('currency')}
          testID={`${ID}.zone`}
        />
      </Spot>
    </>
  );
  const page = (
    <NewEventFrame
      title={t('eventForm.title')}
      titleRef={title}
      cancel={t('eventEdit.cancel')}
      cancelRef={cancelRef}
      onCancel={back}
      waits={hold !== 'none'}
      verb={{
        label: t('eventForm.create'),
        busyLabel: t('eventForm.creating'),
        at: at === 'sending' ? 'busy' : at === 'created' ? 'spent' : null,
        onPress: () => {
          if (made.create()) putKeysAway();
        },
      }}
      verbRef={createRef}
      line={line}
      body={body}
      still={dragging}
      notice={
        <>
          <BringRefused refusal={refusal} />
          {made.summary != null ? (
            <View ref={summary} collapsable={false}>
              <NoticeCard look="ruby" {...made.summary} testID={`${ID}.summary`} />
            </View>
          ) : lead != null ? (
            <NoticeCard
              look="sapphire"
              title={t('enquiries.event.filled', { client: ENQUIRY.client })}
              testID={`${ID}.filled`}
            />
          ) : null}
        </>
      }
      left={left}
      right={right}
      testID={ID}
    />
  );

  return (
    <View style={styles.fill}>
      <Behind
        covered={leaving.asking || list != null || picking != null || readOnly || editor != null}
        style={styles.fill}
        testID={`${ID}.under`}
      >
        <ShellContext.Provider value={leaving.held}>
          <FieldViews.Provider value={fields}>
            {phone ? (
              page
            ) : (
              <Landscape
                column={null}
                at={tabOf(opener)}
                search={false}
                events={[]}
                uprightTop={layout === 'portrait' ? <></> : undefined}
              >
                {page}
              </Landscape>
            )}
          </FieldViews.Provider>
        </ShellContext.Provider>
      </Behind>
      {list != null && (
        <NewEventLists
          list={list}
          draft={draft}
          lead={lead?.name ?? null}
          speech={speech}
          onDraft={onDraft}
          onLead={made.onLead}
          onClose={() => setList(null)}
          testID={ID}
        />
      )}
      {picking != null && (
        <PickerLayer
          picking={picking}
          locale={locale}
          onClose={() => {
            setPicking(null);
            if (!phone) setTimeout(() => moveTabletKeys(pickedFrom.current), SETTLED_MS);
          }}
        />
      )}
      {editor != null && (
        <View
          style={[StyleSheet.absoluteFill, !phone && styles.scrim]}
          accessibilityViewIsModal
          onAccessibilityEscape={closeEditor}
        >
          <Behind covered={editor.asking} style={styles.fill}>
            <CropEditor
              device={DEVICE[layout]}
              editor={editor}
              event={null}
              thirds={false}
              onFraming={(framing) => changeCover((now) => framed(now, framing))}
              onDone={() => changeCover(done)}
              onCancel={closeEditor}
            />
          </Behind>
          {editor.asking && (
            <ReplyByQuestion
              title={coverWords.discardTitle}
              line={coverWords.discardLine}
              keep={coverWords.keepEditing}
              confirm={coverWords.discard}
              onKeep={closeEditor}
              onConfirm={() => changeCover(editorDiscarded)}
              testID={`${ID}.crop`}
            />
          )}
        </View>
      )}
      {readOnly && (
        <ReadOnlyLayer
          organisation={ORG.name}
          speech={speech}
          onClose={() => setReadOnly(false)}
          testID={`${ID}.readOnly`}
        />
      )}
      {leaving.asking && (
        <ReplyByQuestion
          title={t('eventEdit.leaveTitle')}
          line={t('eventForm.leaveBody')}
          keep={t('eventEdit.keepEditing')}
          confirm={t('eventEdit.leave')}
          onKeep={leaving.keep}
          onConfirm={leaving.leave}
          testID={`${ID}.leaving`}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  scrim: { backgroundColor: tokens.scrimDialog },
});

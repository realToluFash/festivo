import { type Href, router } from 'expo-router';
import { type RefObject, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ScrollView, StyleSheet, View, type ViewInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { SETTLED_MS } from '../../components/intoView.ts';
import { putKeysAway } from '../../components/keyboardWatch.ts';
import { moveScreenReaderFocus } from '../../components/screenReaderFocus.ts';
import { useShell } from '../../components/settingsShell.ts';
import { useSendingWords } from '../../components/ReadOut.tsx';
import { useFocusBack } from '../../components/Sheet.tsx';
import { useSystemBack } from '../../components/useSystemBack.ts';
import type { TextHandle } from '../../components/Text.tsx';
import { PHONE_TAB_BAR, tabBarFoot } from '../../components/TodayCover.tsx';
import { tokens } from '../../theme/tokens.ts';
import { EventFrame } from '../events/EventFrame.tsx';
import { shownEvent } from '../events/EventsModel.ts';
import { type AreaKey, type SampleEvent, sampleEvent } from '../events/EventsSample.ts';
import { AREA_WORDS } from '../events/EventsWords.ts';
import { EventsShell } from '../events/Route.tsx';
import { EventNamed } from '../overviewStages/EventNamed.tsx';
import { Words, useStacked } from '../overviewStages/StageMarks.tsx';
import { StageToast } from '../overviewStages/StageToast.tsx';
import { Landscape } from '../settings/Frame.tsx';
import { AboutPage, NewEventForm } from './CoverBehind.tsx';
import { LOOK, PillButton } from './CoverEditorKit.tsx';
import { CoverPartBody, type PartActions } from './CoverPart.tsx';
import { CropEditor } from './CropEditor.tsx';
import { BarTitle, EditorBar } from './EditorBar.tsx';
import {
  type CoverState,
  type Device,
  type Flow,
  OPENS_MS,
  type PhotoKey,
  SAVE_MS,
  SLOW_OPENS_MS,
  SLOW_UPLOAD_MS,
  STATES,
  type Step,
  UPLOAD_MS,
  adjusting,
  describedAs,
  done,
  editorCancelled,
  editorDiscarded,
  editorKept,
  framed,
  guestWarning,
  guestsMayOpen,
  notSaved,
  opened,
  partCancelled,
  partChanged,
  partVerb,
  picked,
  removed,
  reopened,
  save,
  saveAnswered,
  PART_BAR,
  saveFails,
  saysWhatGuestsLose,
  showsStale,
  startOf,
  uploadAnswer,
  uploadAnswered,
} from './coverEditorRules.ts';
import type { Language } from '../writeToGuests/writeWords.ts';
import { CoverSpeech, useCoverLanguage, useCoverWords } from './CoverSpeech.tsx';
import { PartScroll, partSight } from './PartScroll.tsx';
import { PartWindow } from './PartWindow.tsx';

const NOW = '2026-10-24T09:41:00Z';
const TO_EVENT = '/demo/overview-stages?state=planning';
const TITLE_ID = 'demo.coverEditor.page.titled';
const NAMED_ID = 'demo.coverEditor.page.named';
const NOT_HERE = 'This demo is of the cover photo. The rest of the page stands still.';

function weddingOf(): SampleEvent {
  const wedding = sampleEvent('evt-wed-4');
  if (wedding == null) throw new Error('The sample wedding has gone from the demo’s events.');

  return {
    ...wedding,
    name: 'Adaeze & Tunde’s wedding',
    startsAt: '2026-11-05T18:00:00Z',
    endsAt: '2026-11-07T15:00:00Z',
    status: 'live',
  };
}

const WEDDING = weddingOf();

export interface CoverEditorProps {
  state: CoverState;
  atEnd: boolean;
  hands: PhotoKey;
  fails: Partial<Record<Step, number>>;
  language: Language;
}

export function CoverEditorScreen(props: CoverEditorProps) {
  const { state, atEnd, hands, fails, language } = props;

  return (
    <EventsShell key={`${state}|${atEnd}|${hands}|${JSON.stringify(fails)}`}>
      <CoverSpeech language={language}>
        <Demo {...props} />
      </CoverSpeech>
    </EventsShell>
  );
}

interface Shown {
  flow: Flow;
  toast: boolean;
}

function Demo({ state, atEnd, hands, fails }: CoverEditorProps) {
  const W = useCoverWords();
  const language = useCoverLanguage();
  const start = STATES[state];
  const shell = useShell();
  const device: Device =
    shell.layout === 'phone' ? 'phone' : shell.layout === 'landscape' ? 'side' : 'upright';
  const [{ flow, toast }, setShown] = useState<Shown>(() => {
    const first = startOf(state, fails);

    return start.closed === true
      ? { flow: { ...first, closed: 'saved' }, toast: true }
      : { flow: first, toast: false };
  });
  const [asLinked] = useState(flow);
  const [sight] = useState(partSight);
  const brought = useRef(notSaved(asLinked) ? guestWarning(asLinked) : null);
  const [leaving, setLeaving] = useState(false);
  const [more, setMore] = useState(false);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const slow = useRef(true);
  const coverRow = useRef<ViewInstance>(null);
  const barTitle = useRef<TextHandle>(null);
  const pageTitle = useRef<TextHandle>(null);
  const warned = useRef<TextHandle>(null);
  // At the accessibility sizes a phone's title is in the page, above the warning a link opens at: focus there would scroll the warning away.
  const stacked = useStacked();
  const [opensOn, setOpensOn] = useState(() =>
    device === 'phone' && stacked && !atEnd && saysWhatGuestsLose(flow) && !notSaved(flow)
      ? flow.shown
      : null,
  );
  if (opensOn != null && (flow.shown !== opensOn || !saysWhatGuestsLose(flow))) setOpensOn(null);
  const heading = useMemo<RefObject<TextHandle | null>>(
    () => ({
      get current() {
        return warned.current ?? pageTitle.current ?? barTitle.current;
      },
    }),
    [],
  );
  const [titleInPage, setTitleInPage] = useState<number | null>(null);
  // A save that failed brings the page to its title, with the event just over it, so the error is in sight.
  const titleAt = useRef(0);
  const [nameGone, setNameGone] = useState(false);
  useLayoutEffect(() => {
    if (titleInPage == null) titleAt.current = 0;
  }, [titleInPage]);
  const change = (next: (flow: Flow) => Flow) =>
    setShown((was) => {
      const flow = next(was.flow);

      return { flow, toast: was.toast || (flow.closed === 'saved' && was.flow.closed == null) };
    });
  const later = (run: () => void, after: number) => {
    timers.current.push(setTimeout(run, after));
  };

  useEffect(() => {
    const all = timers.current;

    return () => all.forEach(clearTimeout);
  }, []);

  const opening = flow.editor?.opening === true;
  useEffect(() => {
    if (!opening) return;
    const after = slow.current && state === 'opening' ? SLOW_OPENS_MS : OPENS_MS;
    slow.current = false;
    later(() => change(opened), after);
  }, [opening, state]);

  // The stand-in upload is never taken back: an attempt Cancel abandoned still answers, and the rules ignore it.
  const sending = flow.editor?.sending ?? null;
  useEffect(() => {
    if (sending == null) return;
    const after = slow.current && start.slow === true ? SLOW_UPLOAD_MS : UPLOAD_MS;
    slow.current = false;
    later(
      () =>
        change((now) => {
          if (now.editor?.sending !== sending) return uploadAnswered(now, sending, 'uploaded');
          const { answer, flow: owed } = uploadAnswer(now);

          return uploadAnswered(owed, sending, answer);
        }),
      after,
    );
  }, [sending, start.slow]);

  const saving = flow.saving;
  useSendingWords(saving == null ? undefined : W.saving);
  useEffect(() => {
    if (saving == null) return;
    later(
      () =>
        change((now) => {
          if (now.saving !== saving) return now;
          const { fails: failed, flow: owed } = saveFails(now);

          return saveAnswered(owed, saving, !failed);
        }),
      SAVE_MS,
    );
  }, [saving]);

  const chooseRef = useRef<ViewInstance>(null);
  const replaceRef = useRef<ViewInstance>(null);
  const adjustRef = useRef<ViewInstance>(null);
  const [replacing, setReplacing] = useState(false);
  const cropFrom = flow.editor?.from;
  useFocusBack(cropFrom === 'pick', replacing && showsStale(flow) ? replaceRef : chooseRef);
  useFocusBack(cropFrom === 'adjust', adjustRef);

  const choose = (replaces: boolean) => {
    putKeysAway();
    setReplacing(replaces);
    change((now) => picked(now, hands, true));
  };
  const actions: PartActions = {
    onUpload: () => choose(false),
    onReplace: () => choose(true),
    onAdjust: () => {
      putKeysAway();
      change(adjusting);
    },
    onRemove: () => {
      putKeysAway();
      change(removed);
    },
    onDescribe: (typed) => change((now) => describedAs(now, typed)),
    onGuests: (on) => change((now) => guestsMayOpen(now, on)),
  };
  const { editor } = flow;
  const editing =
    editor == null ? null : (
      <>
        <CropEditor
          device={device}
          editor={editor}
          event={start.host === 'form' ? null : WEDDING}
          thirds={start.thirds === true}
          onFraming={(framing) => change((now) => framed(now, framing))}
          onDone={() => change(done)}
          onCancel={() => change(editorCancelled)}
        />
        {editor.asking && (
          <DiscardAsk onKeep={() => change(editorKept)} onDiscard={() => change(editorDiscarded)} />
        )}
      </>
    );
  const closeEditor = () =>
    change((now) => (now.editor?.asking ? editorKept(now) : editorCancelled(now)));
  const tellElse = () => shell.tell(NOT_HERE);

  if (start.host === 'form')
    return (
      <FormHost device={device} editing={editing} onEscape={closeEditor}>
        <NewEventForm
          flow={flow}
          actions={actions}
          wide={device !== 'phone'}
          inset={device !== 'side'}
          onCancel={() => router.replace('/demo' as Href)}
          onElse={tellElse}
          chooseRef={chooseRef}
          adjustRef={adjustRef}
        />
      </FormHost>
    );

  const changed = partChanged(flow);
  const verb = partVerb(flow) === 'use' ? W.use : W.save;
  const warning = guestWarning(flow);
  const cancelPart = () => {
    if (changed) setLeaving(true);
    else change(partCancelled);
  };
  // On its side the iPad's sidebar names the event beside the sheet.
  const named =
    device === 'side'
      ? undefined
      : (centred: boolean) => (
          <EventNamed
            event={WEDDING}
            language={language}
            style={centred && styles.centred}
            testID="demo.coverEditor.part.event"
          />
        );
  const hidesBody = editor != null && device !== 'phone';

  return (
    <>
      <EventPage
        flow={flow}
        device={device}
        atEnd={device === 'phone'}
        toast={toast && flow.closed != null}
        onToastClose={() => setShown((was) => ({ ...was, toast: false }))}
        coverRow={coverRow}
        more={more}
        onMore={setMore}
        onCover={() => setShown((was) => ({ flow: reopened(was.flow), toast: false }))}
        onElse={tellElse}
      />
      <PartWindow
        open={flow.closed == null}
        title={W.title}
        opener={coverRow}
        waits={flow.saving != null}
        onCancel={cancelPart}
        heading={heading}
        bar={
          <EditorBar
            title={W.title}
            titleRef={barTitle}
            named={named}
            verb={{
              label: verb,
              says: titleInPage != null && nameGone ? `${verb}. ${WEDDING.name}` : undefined,
              on: changed,
              busy: flow.saving == null ? null : W.saving,
              hint: warning == null ? undefined : W.noViewer,
              onPress: () => {
                putKeysAway();
                change(save);
              },
              testID: 'demo.coverEditor.part.save',
            }}
            waits={flow.saving != null}
            least={PART_BAR}
            onCancel={cancelPart}
            onTitleGoes={device === 'phone' ? setTitleInPage : undefined}
            testID="demo.coverEditor.part"
          />
        }
        ask={
          leaving && editor == null
            ? {
                title: W.discardTitle,
                line: W.discardLine,
                keep: { label: W.keepEditing, testID: 'demo.coverEditor.part.keep' },
                confirm: { label: W.discard, testID: 'demo.coverEditor.part.discard' },
                onKeep: () => setLeaving(false),
                onConfirm: () => {
                  setLeaving(false);
                  change(partCancelled);
                },
              }
            : null
        }
        over={
          editing == null
            ? null
            : {
                layer: (
                  <View
                    style={StyleSheet.absoluteFill}
                    pointerEvents="box-none"
                    accessibilityViewIsModal
                    onAccessibilityEscape={closeEditor}
                  >
                    {editing}
                  </View>
                ),
                onClose: closeEditor,
              }
        }
        toTop={flow.noticed}
        topAt={titleAt}
        testID="demo.coverEditor.part"
      >
        {(body) =>
          hidesBody ? (
            <View />
          ) : (
            <PartScroll
              body={body}
              phone={device === 'phone'}
              atEnd={atEnd && flow === asLinked}
              warning={warning}
              broughtRef={brought}
              failed={notSaved(flow)}
              noticed={flow.noticed}
              topAt={titleAt}
              onNameGoes={setNameGone}
              sight={sight}
            >
              <CoverPartBody
                flow={flow}
                title={
                  titleInPage != null && (
                    <View experimental_accessibilityOrder={[TITLE_ID, NAMED_ID]}>
                      <View
                        nativeID={NAMED_ID}
                        onLayout={({ nativeEvent }) => {
                          titleAt.current = nativeEvent.layout.height + tokens.spaceXxs;
                        }}
                      >
                        {named?.(false)}
                      </View>
                      <BarTitle ref={pageTitle} nativeID={TITLE_ID} size={titleInPage}>
                        {W.title}
                      </BarTitle>
                    </View>
                  )
                }
                actions={actions}
                chooseRef={chooseRef}
                replaceRef={replaceRef}
                adjustRef={adjustRef}
                sight={sight}
                opensOn={opensOn == null ? undefined : warned}
                answer={flow.noticed === asLinked.noticed ? undefined : flow.noticed}
              />
            </PartScroll>
          )
        }
      </PartWindow>
    </>
  );
}

function EventPage({
  flow,
  device,
  atEnd,
  toast,
  onToastClose,
  coverRow,
  more,
  onMore,
  onCover,
  onElse,
}: {
  flow: Flow;
  device: Device;
  atEnd: boolean;
  toast: boolean;
  onToastClose: () => void;
  coverRow: React.RefObject<ViewInstance | null>;
  more: boolean;
  onMore: (open: boolean) => void;
  onCover: () => void;
  onElse: () => void;
}) {
  const W = useCoverWords();
  const shell = useShell();
  const insets = useSafeAreaInsets();
  const [toastTall, setToastTall] = useState(0);
  const now = useMemo(() => new Date(NOW), []);
  const event = useMemo(() => shownEvent(WEDDING, now), [now]);
  const toEvent = () => router.push(TO_EVENT as Href);
  const onArea = (area: AreaKey) => {
    if (area === 'overview') toEvent();
    else shell.tell(`${AREA_WORDS[area]} is not part of this demo.`);
  };

  return (
    <View style={styles.fill}>
      <EventFrame
        event={event}
        now={now}
        area="overview"
        onArea={onArea}
        more={more}
        onMore={onMore}
        fill
        phoneBack={{ label: 'Back to event', onPress: toEvent, plain: true }}
      >
        <View style={styles.page}>
          <AboutPage
            saved={flow.saved}
            wide={device !== 'phone'}
            atEnd={atEnd}
            confirming={toast}
            foot={toastTall}
            coverRow={coverRow}
            onCover={onCover}
            onBack={toEvent}
            onElse={onElse}
          />
        </View>
      </EventFrame>
      {toast && (
        <StageToast
          words={W.saved}
          good
          onUndo={null}
          onClose={onToastClose}
          onHeight={setToastTall}
          bottom={
            device === 'phone'
              ? tabBarFoot(insets.bottom) + PHONE_TAB_BAR + tokens.spaceLg
              : Math.max(insets.bottom, tokens.space3xl)
          }
          wide={device !== 'phone'}
        />
      )}
    </View>
  );
}

/** New event is a screen of its own, so the editor is laid over it here: the whole screen on a phone, its layer over a dimmed form on an iPad. */
function FormHost({
  device,
  editing,
  onEscape,
  children,
}: {
  device: Device;
  editing: React.ReactNode;
  onEscape: () => void;
  children: React.ReactNode;
}) {
  useSystemBack(editing != null, onEscape);
  const over = editing != null && (
    <View
      style={[StyleSheet.absoluteFill, device !== 'phone' && styles.dimmed]}
      accessibilityViewIsModal
      onAccessibilityEscape={onEscape}
    >
      {editing}
    </View>
  );
  const form = (
    <View
      style={styles.fill}
      accessibilityElementsHidden={editing != null}
      importantForAccessibility={editing != null ? 'no-hide-descendants' : 'auto'}
    >
      {children}
    </View>
  );

  if (device === 'phone')
    return (
      <View style={styles.fill}>
        {form}
        {over}
      </View>
    );

  return (
    <Landscape
      column={null}
      at="Today"
      search={false}
      events={[]}
      overlay={over}
      uprightTop={device === 'upright' ? <></> : undefined}
    >
      {form}
    </Landscape>
  );
}

/** Cancel after a move or a zoom, in the app's words: the way back first, then Discard. */
function DiscardAsk({ onKeep, onDiscard }: { onKeep: () => void; onDiscard: () => void }) {
  const W = useCoverWords();
  const heading = useRef<TextHandle>(null);
  const stacked = useStacked();

  useEffect(() => {
    const focus = setTimeout(() => moveScreenReaderFocus(heading.current), SETTLED_MS);

    return () => clearTimeout(focus);
  }, []);

  return (
    <View
      style={[StyleSheet.absoluteFill, styles.askScrim]}
      accessibilityViewIsModal
      onAccessibilityEscape={onKeep}
      testID="demo.coverEditor.ask"
    >
      <ScrollView
        style={[styles.ask, stacked && styles.askWide]}
        contentContainerStyle={styles.askBody}
        alwaysBounceVertical={false}
        accessibilityRole="alert"
      >
        <Words
          ref={heading}
          size={20}
          line={1.2}
          weight="bold"
          accessibilityRole="header"
          accessible
        >
          {W.discardTitle}
        </Words>
        <Words
          size={15}
          line={1.4}
          ink={tokens.colorInkSecondary}
          accessible
          style={styles.askLine}
        >
          {W.discardLine}
        </Words>
        <PillButton
          label={W.keepEditing}
          kind="primary"
          wide
          onPress={onKeep}
          testID="demo.coverEditor.ask.keep"
        />
        <PillButton
          label={W.discard}
          wide
          tall
          onPress={onDiscard}
          testID="demo.coverEditor.ask.discard"
        />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  centred: { textAlign: 'center' },
  page: { flex: 1, backgroundColor: LOOK.page },
  dimmed: { backgroundColor: tokens.scrimDialog },
  askScrim: {
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
    backgroundColor: 'rgba(13,13,18,0.35)',
  },
  ask: {
    width: 313,
    maxWidth: '100%',
    maxHeight: '100%',
    flexGrow: 0,
    flexShrink: 1,
    borderRadius: 22,
    backgroundColor: tokens.colorCard,
    boxShadow: LOOK.layer,
  },
  askWide: { width: '100%', maxWidth: 480 },
  askBody: { gap: 8, paddingTop: 20, paddingHorizontal: 20, paddingBottom: 16 },
  askLine: { paddingBottom: 8 },
});

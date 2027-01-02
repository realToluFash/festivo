import { type Href, router } from 'expo-router';
import { type RefObject, useCallback, useEffect, useRef, useState } from 'react';
import {
  type ScrollViewInstance,
  StyleSheet,
  View,
  type ViewInstance,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useReadOut } from '../../components/ReadOut.tsx';
import { SETTLED_MS } from '../../components/Screen.tsx';
import { useShell } from '../../components/settingsShell.ts';
import { TitleCap } from '../../components/Text.tsx';
import { titleSize } from '../../layout/textSize.ts';
import { tokens } from '../../theme/tokens.ts';
import { Behind } from '../Behind.tsx';
import { EVENT_NAME, GALA, WEDDING } from '../budget/BudgetSample.ts';
import { backToEventsIn } from '../events/EventFrame.tsx';
import { EventsShell } from '../events/Route.tsx';
import { FOOT_FADE } from '../guestList/footFade.ts';
import { EventNamed } from '../overviewStages/EventNamed.tsx';
import { VIEWER_LOOKING } from '../overviewStages/overviewStagesSample.ts';
import { openEvent } from '../overviewStages/overviewStagesVisit.ts';
import { Words, useStacked } from '../overviewStages/StageMarks.tsx';
import { BOARD } from '../overviewStages/overviewStagesTokens.ts';
import { FootScroll } from '../phoneFoot.tsx';
import { useWholeWindow } from '../writeToGuests/WriteLayer.tsx';
import { BudgetPageDue } from './BudgetPageDue.tsx';
import { type Back, BackPill, BudgetPageFrame, phoneFoot, sideOf } from './BudgetPageFrame.tsx';
import { BudgetPageHome } from './BudgetPageHome.tsx';
import { BudgetPageMark } from './BudgetPageMark.tsx';
import { BudgetPagePayer, BudgetPagePayers, payerNamed } from './BudgetPagePayers.tsx';
import { Blocks, Heading, Note, SavedBand, Standing } from './BudgetPageParts.tsx';
import { ReminderCard, ReminderPopover } from './BudgetPageReminder.tsx';
import { bandWords, headlineOf, markedLine } from './budgetPageLines.ts';
import { type Book, isSaving, stateKeyOf } from './budgetPageRules.ts';
import { dueItemOf } from './budgetPageSums.ts';
import { SpeechProvider, useSpeech } from './BudgetPageSpeech.tsx';
import type { Language } from './budgetPageWords.ts';
import { clearOf, intoSight } from './fadeRoom.ts';
import { focusOn } from './focusOn.ts';
import { useBudgetBook } from './useBudgetBook.ts';

const TITLE = 28;

export function BudgetPageScreen({
  state,
  language,
  region = null,
}: {
  state?: string | undefined;
  language: Language;
  /** The device's region, which changes how it writes a day and never how it writes an amount. */
  region?: string | null;
}) {
  const { fontScale } = useWindowDimensions();
  const key = stateKeyOf(state);
  const page = (
    <TitleCap.Provider value={titleSize(TITLE, fontScale)}>
      <Page state={key} />
    </TitleCap.Provider>
  );

  return (
    <SpeechProvider language={language} region={region}>
      {key === 'noAccess' || key === 'dueNotFound' ? (
        <EventsShell uplifted looking={VIEWER_LOOKING}>
          {page}
        </EventsShell>
      ) : (
        <EventsShell uplifted>{page}</EventsShell>
      )}
    </SpeechProvider>
  );
}

function Page({ state }: { state: ReturnType<typeof stateKeyOf> }) {
  const { layout, tell } = useShell();
  const speech = useSpeech();
  const { t, language } = speech;
  const [seen] = useState(() => openEvent(WEDDING));
  const { book, act, save } = useBudgetBook(state);
  const [popover, setPopover] = useState(true);
  const [edge, setEdge] = useState(false);
  const opener = useRef<ViewInstance | null>(null);
  const card = useRef<ViewInstance>(null);
  const bell = useRef<ViewInstance>(null);
  const refs = {
    dueHeading: useRef<ViewInstance>(null),
    markPaid: useRef<ViewInstance>(null),
    undo: useRef<ViewInstance>(null),
    everything: useRef<ViewInstance>(null),
    payers: useRef<ViewInstance>(null),
  };
  const rows = useRef(new Map<string, ViewInstance>());
  const onRow = useCallback((key: string, view: ViewInstance | null) => {
    if (view == null) rows.current.delete(key);
    else rows.current.set(key, view);
  }, []);
  const phone = layout === 'phone';
  const covered = book.form != null || book.due != null;
  const noticed = book.place === 'notifications';
  const marked = book.marked.at(-1);
  useReadOut(marked == null ? null : markedLine(speech, book, marked), { quietAtMount: true });
  const undone = useUndone(book);
  useReadOut(
    undone == null
      ? null
      : t('eventBudget.mark.unmarked', {
          vendor: dueItemOf(undone).vendor,
          what: dueItemOf(undone).what,
        }),
  );
  useReturn(covered, () => {
    if (noticed) return card.current;
    const from = opener.current;

    return from?.isConnected === true ? from : refs.dueHeading.current;
  });
  const onElse = useCallback((what: string) => tell(`${what} is not part of this demo.`), [tell]);
  const opens = (from: ViewInstance | null) => {
    opener.current = from;
  };
  const close = () => act({ act: book.form != null ? 'closeForm' : 'closeDue' });
  const toBudget = t('frame.backTo', { place: t('eventNav.budget') });
  const toPayers = t('frame.backTo', { place: t('eventBudget.payers.title') });
  useBackOnRow(book.page, (from) =>
    from === 'payers' ? refs.payers.current : (rows.current.get(String(from)) ?? null),
  );
  const under: Back | null =
    book.page == null || book.place !== 'budget'
      ? null
      : phone && book.page !== 'payers'
        ? {
            name: t('eventBudget.payers.title'),
            heard: toPayers,
            onPress: () => act({ act: 'page', page: 'payers' }),
          }
        : {
            name: t('eventNav.budget'),
            heard: toBudget,
            onPress: () => act({ act: 'page', page: null }),
          };

  return (
    <View style={styles.fill}>
      <Behind covered={covered} style={styles.fill}>
        <BudgetPageFrame
          layout={layout}
          seen={seen}
          area={book.place === 'budget' ? 'budget' : 'overview'}
          reads={book.reads}
          alone={noticed && phone}
          back={phone ? under : null}
          closes={covered ? (isSaving(book) ? () => undefined : close) : (under?.onPress ?? null)}
          moreOpen={state === 'noAccess' && phone}
          edge={edge}
          bellRef={bell}
          onBell={noticed && !phone ? () => setPopover(!popover) : null}
          onBudget={() => act({ act: 'toBudget' })}
          onElse={onElse}
          over={
            noticed && !phone && popover ? (
              <View style={styles.popover}>
                <ReminderPopover
                  ref={card}
                  reminder={book.card}
                  onPress={() => act({ act: 'openReminder' })}
                />
              </View>
            ) : null
          }
        >
          {book.place === 'budget' ? (
            <Budget
              key={book.page ?? 'home'}
              book={book}
              refs={refs}
              under={phone ? null : under}
              onEdge={setEdge}
              onRetry={() => act({ act: 'retry' })}
              acts={{
                onMark: (id, from) => {
                  opens(from ?? refs.markPaid.current);
                  act({ act: 'open', id });
                },
                onUndo: (id) => {
                  act({ act: 'undo', id });
                  setTimeout(() => focusOn(refs.markPaid.current), SETTLED_MS);
                },
                onEverything: () => {
                  opens(refs.everything.current);
                  act({ act: 'openDue' });
                },
                onPayers: () => act({ act: 'page', page: 'payers' }),
                onPayer: (payer) => act({ act: 'page', page: payer }),
                onRow,
                onSend: (payer) => act({ act: 'send', payer }),
              }}
            />
          ) : noticed && phone ? (
            <Noticed
              book={book}
              card={card}
              onPress={() => act({ act: 'openReminder' })}
              onEdge={setEdge}
            />
          ) : (
            <Overview event={seen.told.event} />
          )}
        </BudgetPageFrame>
      </Behind>
      {book.form != null ? (
        <BudgetPageMark key={book.form.id} form={book.form} onSave={save} onClose={close} />
      ) : (
        book.due != null && (
          <BudgetPageDue
            book={book}
            due={book.due}
            acts={{
              onPaid: (id) => act({ act: 'paid', id }),
              onUndo: (id) => act({ act: 'undoDue', id }),
              onDifferent: (id) => act({ act: 'different', id }),
              onRetryDue: () => act({ act: 'retryDue' }),
              onRetry: () => act({ act: 'retry' }),
              onClose: close,
              onEvents: () => backToEventsIn(language),
              onEverythingOn: (event) => {
                if (event === EVENT_NAME) act({ act: 'toBudget' });
                else router.push(`/demo/events/${GALA.id}` as Href);
              },
            }}
          />
        )
      )}
    </View>
  );
}

/** The payment whose mark was last taken back on this page, until something else is marked. */
function useUndone(book: Book): string | null {
  const [was, setWas] = useState(book.marked);
  const [undone, setUndone] = useState<string | null>(null);
  if (was !== book.marked) {
    setWas(book.marked);
    setUndone(was.find((id) => !book.marked.includes(id)) ?? null);
  }

  return undone;
}

/** Back from a page under this one, the focus is on the row that opened it. */
function useBackOnRow(page: Book['page'], rowOf: (from: Book['page']) => ViewInstance | null) {
  const was = useRef(page);
  const now = useRef(rowOf);
  useEffect(() => {
    now.current = rowOf;
  });
  useEffect(() => {
    const from = was.current;
    was.current = page;
    if (from == null || (page != null && from === 'payers') || from === page) return undefined;
    const back = setTimeout(() => focusOn(now.current(from)), SETTLED_MS);

    return () => clearTimeout(back);
  }, [page]);
}

function useReturn(covered: boolean, target: () => ViewInstance | null): void {
  const was = useRef(covered);
  const now = useRef(target);
  useEffect(() => {
    now.current = target;
  });
  useEffect(() => {
    if (was.current === covered) return undefined;
    was.current = covered;
    if (covered) return undefined;
    const back = setTimeout(() => focusOn(now.current()), SETTLED_MS);

    return () => clearTimeout(back);
  }, [covered]);
}

type HomeProps = Parameters<typeof BudgetPageHome>[0];
type PayersProps = Parameters<typeof BudgetPagePayers>[0];

function Budget({
  book,
  refs,
  under,
  acts,
  onEdge,
  onRetry,
}: {
  book: Book;
  refs: HomeProps['refs'];
  under: Back | null;
  acts: HomeProps['acts'] & Pick<PayersProps, 'onPayer' | 'onSend' | 'onRow'>;
  onEdge: (edge: boolean) => void;
  onRetry: () => void;
}) {
  const { layout } = useShell();
  const speech = useSpeech();
  const { t } = speech;
  const phone = layout === 'phone';
  const payer = book.page != null && book.page !== 'payers' ? payerNamed(book.page) : null;
  const one = phone ? payer : null;
  const scroll = useRef<ScrollViewInstance>(null);
  const offset = useRef(0);
  const room = useFadeRoom({ phone, refs, scroll, offset, marked: book.marked.length });
  const band = bandWords(speech, book.link, 'figures');
  const costs = book.lines.length > 0;
  const shown = book.figures === 'shown';
  const subline =
    book.figures === 'loading'
      ? t('eventBudget.loading')
      : !shown
        ? null
        : one != null
          ? one.note
          : book.page != null
            ? book.hasPayers
              ? t('eventBudget.payers.count', { count: 4 })
              : null
            : costs
              ? headlineOf(speech, book).notPriced
              : null;
  const title = one?.name ?? t(book.page == null ? 'eventNav.budget' : 'eventBudget.payers.title');

  return (
    <Scrolled scroll={scroll} offsetRef={offset} onEdge={onEdge} onSized={room.onSized}>
      {under != null && <BackPill back={under} room={0} />}
      <Title title={title} subline={subline} />
      {shown && band != null && (
        <SavedBand
          words={band}
          failed={book.link === 'notUpdated' || book.link === 'retrying'}
          retry={t('frame.tryAgain')}
          onRetry={book.link === 'notUpdated' ? onRetry : null}
          testID="demo.budget.band"
        />
      )}
      {shown && (book.link === 'reconnecting' || book.link === 'retrying') && (
        <Note words={t('eventBudget.reconnecting')} glyph="refresh" spoken />
      )}
      {book.figures === 'loading' && <Loading layout={layout} />}
      {book.figures === 'never' && (
        <View style={styles.standing}>
          <Standing
            glyph="wifiOff"
            line={t('eventBudget.neverLoaded')}
            spoken
            testID="demo.budget.never"
          />
        </View>
      )}
      {book.figures === 'failed' && (
        <View style={styles.standing}>
          <Standing
            glyph="warn"
            wrong
            title={t('eventBudget.failed')}
            line={t('eventBudget.failedLine')}
            action={{ label: t('frame.tryAgain'), onPress: onRetry }}
            spoken
            testID="demo.budget.failed"
          />
        </View>
      )}
      {shown &&
        (book.page == null ? (
          <BudgetPageHome book={book} layout={layout} acts={acts} refs={refs} over={room.over} />
        ) : one != null ? (
          <BudgetPagePayer book={book} payer={one.key} onSend={acts.onSend} />
        ) : (
          <BudgetPagePayers
            book={book}
            layout={layout}
            onPayer={acts.onPayer}
            onRow={acts.onRow}
            onSend={acts.onSend}
          />
        ))}
    </Scrolled>
  );
}

/** On a phone the button that marks a payment never stands half in the fade: at the top of the page it clears it or starts under it, and after a save the page brings the next one up. */
function useFadeRoom({
  phone,
  refs,
  scroll,
  offset,
  marked,
}: {
  phone: boolean;
  refs: HomeProps['refs'];
  scroll: RefObject<ScrollViewInstance | null>;
  offset: RefObject<number>;
  marked: number;
}) {
  const { height } = useWholeWindow();
  const [over, setOver] = useState(0);
  const edge = height - FOOT_FADE;
  const had = useRef(marked);
  const onSized = () => {
    if (!phone) return;
    refs.markPaid.current?.measureInWindow((_x, y, _wide, high) => {
      if (high > 0) setOver((was) => clearOf({ top: y + offset.current - was, high }, edge));
    });
  };
  useEffect(() => {
    const more = marked > had.current;
    had.current = marked;
    if (!phone || !more) return undefined;
    const bring = setTimeout(() => {
      refs.markPaid.current?.measureInWindow((_x, y, _wide, high) => {
        const by = intoSight({ top: y, high }, edge);
        if (by > 0) scroll.current?.scrollTo({ y: offset.current + by, animated: true });
      });
    }, SETTLED_MS);

    return () => clearTimeout(bring);
  }, [phone, marked, edge, refs.markPaid, scroll, offset]);

  return { over: phone ? over : 0, onSized };
}

function Scrolled({
  scroll,
  offsetRef,
  onEdge,
  onSized,
  children,
}: {
  scroll?: RefObject<ScrollViewInstance | null>;
  offsetRef?: RefObject<number>;
  onEdge: (edge: boolean) => void;
  onSized?: () => void;
  children: React.ReactNode;
}) {
  const { layout } = useShell();
  const insets = useSafeAreaInsets();
  const own = useRef<ScrollViewInstance>(null);
  useEffect(() => () => onEdge(false), [onEdge]);

  return (
    <FootScroll
      ref={scroll ?? own}
      foot={layout === 'phone' ? phoneFoot(insets.bottom) : insets.bottom + tokens.space5xl}
      style={styles.fill}
      contentContainerStyle={[styles.content, { paddingHorizontal: sideOf(layout) }]}
      showsVerticalScrollIndicator={false}
      scrollEventThrottle={16}
      onScroll={({ nativeEvent }) => {
        const { y } = nativeEvent.contentOffset;
        if (offsetRef != null) offsetRef.current = y;
        onEdge(y > 2);
      }}
      onContentSizeChange={onSized}
      testID="demo.budget.scroll"
    >
      {children}
    </FootScroll>
  );
}

function Title({ title, subline }: { title: string; subline: string | null }) {
  const { layout } = useShell();
  const { language } = useSpeech();
  const [{ told }] = useState(() => openEvent(WEDDING));

  return (
    <View>
      {layout !== 'landscape' && (
        <EventNamed event={told.event} language={language} testID="demo.budget.event" />
      )}
      <View style={styles.title}>
        <Words
          size={TITLE}
          line={1.2}
          weight="bold"
          tracking={-0.02}
          accessible
          accessibilityRole="header"
          testID="demo.budget.title"
        >
          {title}
        </Words>
      </View>
      {subline != null && (
        <Words size={15} line={1.4} ink={tokens.colorInkSecondary} figures accessible>
          {subline}
        </Words>
      )}
    </View>
  );
}

function Loading({ layout }: { layout: HomeProps['layout'] }) {
  const stacked = useStacked();
  const first = [<Blocks key="lead" rows={2} lead />, <Blocks key="due" rows={3} />];
  const second = [<Blocks key="costs" rows={4} />];
  if (layout === 'phone' || stacked) return [...first, ...second];

  return (
    <View style={styles.columns}>
      <View style={styles.column}>{first}</View>
      <View style={styles.column}>{[<Blocks key="payers" rows={2} />, ...second]}</View>
    </View>
  );
}

function Noticed({
  book,
  card,
  onPress,
  onEdge,
}: {
  book: Book;
  card: RefObject<ViewInstance | null>;
  onPress: () => void;
  onEdge: (edge: boolean) => void;
}) {
  const { t } = useSpeech();

  return (
    <Scrolled onEdge={onEdge}>
      <View style={styles.title}>
        <Heading size={TITLE}>{t('notifications.heading')}</Heading>
      </View>
      <ReminderCard ref={card} reminder={book.card} onPress={onPress} />
    </Scrolled>
  );
}

/** The event's Overview is a page of its own: here it is only what stands behind. */
function Overview(_props: { event: unknown }) {
  const { layout } = useShell();
  const { t } = useSpeech();

  return (
    <View style={[styles.content, { paddingHorizontal: sideOf(layout) }]}>
      <Title title={t('eventNav.overview')} subline={null} />
      <Loading layout={layout} />
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  content: { gap: BOARD.gapCards, paddingTop: 2 },
  title: { minHeight: 44, justifyContent: 'center' },
  standing: { paddingTop: 48 },
  columns: { flexDirection: 'row', alignItems: 'flex-start', gap: tokens.space3xl },
  column: { flex: 1, minWidth: 0, gap: BOARD.gapCards },
  popover: { position: 'absolute', top: 64, right: tokens.space5xl },
});

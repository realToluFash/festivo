import { Fragment, type RefObject, createRef, useEffect, useRef, useState } from 'react';
import { I18nextProvider } from 'react-i18next';
import { Pressable, StyleSheet, View, type ViewInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Glyph } from '../../components/Glyph.tsx';
import { SETTLED_MS } from '../../components/intoView.ts';
import { useReadOut } from '../../components/ReadOut.tsx';
import { moveScreenReaderFocus } from '../../components/screenReaderFocus.ts';
import { useShellLayout } from '../../components/settingsShell.ts';
import { Title } from '../../components/Title.tsx';
import { clockAt } from '../../kit/myNight.ts';
import { summaryLines } from '../../kit/staffHours.ts';
import { tokens } from '../../theme/tokens.ts';
import { MoreFade } from '../automaticMessages/AutomaticParts.tsx';
import { Behind } from '../Behind.tsx';
import { LOOK } from '../coverEditor/CoverEditorKit.tsx';
import { goBack } from '../DemoScreen.tsx';
import { NoticeCard } from '../guestPage/GuestPageParts.tsx';
import { BarWords, useStacked } from '../overviewStages/StageMarks.tsx';
import { StageToast } from '../overviewStages/StageToast.tsx';
import { type Speech, speechIn } from '../replyBy/replyByWords.ts';
import { WholeLine, Wording } from '../WholeLine.tsx';
import { LayerBody } from '../writeToGuests/WriteLayer.tsx';
import type { Language } from '../writeToGuests/writeWords.ts';
import { CorrectTimes } from './CorrectTimes.tsx';
import { DayHeading, HoursCard, LoadingCards, SummaryCard } from './HoursCard.tsx';
import { HoursNotice } from './HoursNotice.tsx';
import { ClockPicture } from './HoursPicture.tsx';
import { EVENT } from './hoursSample.ts';
import { STARTS, type StateKey } from './hoursStates.ts';
import { correctSaid, dayHeading, daysOf, detailWords, withItsWord } from './hoursWords.ts';
import { type Hours, useHours } from './useHours.ts';

const COLUMN = 1040;
const SIDE = { phone: 20, landscape: 32, portrait: 32 } as const;
const FOOT = 40;
const LOADING = {
  phone: [150, 233, 183, 96],
  landscape: [150, 920, 870, 96],
  portrait: [150, 650, 600, 96],
} as const;

export function HoursScreen({ state, language }: { state: StateKey; language: Language }) {
  const speech = speechIn(language);
  const [start] = useState(() => STARTS[state]());
  const hours = useHours(start);
  const { sheet, row, saved } = hours;
  const { t, i18n } = speech;
  const layout = useShellLayout();
  const { bottom } = useSafeAreaInsets();
  const [toastTall, setToastTall] = useState(0);
  const openers = useOpeners(sheet?.key ?? null);
  const foot = Math.max(FOOT, bottom + 8);

  return (
    <I18nextProvider i18n={i18n}>
      <Behind covered={sheet != null} style={styles.fill}>
        <HoursPage
          hours={hours}
          speech={speech}
          opener={openers}
          foot={foot + (saved == null ? 0 : toastTall + 16)}
          atEnd={layout === 'phone' && start.saved != null}
        />
        {saved != null && (
          <StageToast
            good
            words={t('staffHours.saved', { name: saved.name })}
            closeSays={t('toast.close')}
            onUndo={null}
            onClose={hours.toastGone}
            onHeight={setToastTall}
            bottom={foot}
            wide={layout !== 'phone'}
          />
        )}
      </Behind>
      {sheet != null && row != null && (
        <CorrectTimes key={sheet.key} state={hours} sheet={sheet} row={row} speech={speech} />
      )}
    </I18nextProvider>
  );
}

/** Each shift's own button, and the screen reader back on the one whose sheet has closed. */
function useOpeners(open: string | null) {
  const [refs] = useState(() => new Map<string, RefObject<ViewInstance | null>>());
  const before = useRef(open);

  useEffect(() => {
    const closed = open == null ? before.current : null;
    before.current = open;
    if (closed == null) return undefined;
    const back = setTimeout(
      () => moveScreenReaderFocus(refs.get(closed)?.current ?? null),
      SETTLED_MS,
    );

    return () => clearTimeout(back);
  }, [open, refs]);

  return (key: string) => {
    const known = refs.get(key) ?? createRef<ViewInstance>();
    refs.set(key, known);

    return known;
  };
}

function HoursPage({
  hours: state,
  speech,
  opener,
  foot,
  atEnd,
}: {
  hours: Hours;
  speech: Speech;
  opener: (key: string) => RefObject<ViewInstance | null>;
  foot: number;
  atEnd: boolean;
}) {
  const { t } = speech;
  const { seen, hours } = state;
  const layout = useShellLayout();
  const phone = layout === 'phone';
  const { top } = useSafeAreaInsets();
  const [more, setMore] = useState(false);
  const place = t('eventNav.staff');

  return (
    <View style={styles.page}>
      <View style={[styles.bar, { marginTop: top, paddingHorizontal: SIDE[layout] }]}>
        <View style={styles.column}>
          <Pressable
            onPress={goBack}
            style={({ pressed }) => [styles.back, pressed && styles.pressed]}
            accessibilityRole="button"
            accessibilityLabel={t('frame.backTo', { place })}
            testID="demo.hours.back"
          >
            <Glyph name="back" size={20} ink={tokens.colorInk} weight={2.4} />
            <BarWords size={15} weight="semibold">
              {place}
            </BarWords>
          </Pressable>
        </View>
      </View>
      <LayerBody foot={foot} startsAtEnd={atEnd} onMore={setMore} testID="demo.hours.page">
        <View style={[styles.body, { paddingTop: phone ? 4 : 8, paddingHorizontal: SIDE[layout] }]}>
          <View style={[styles.column, styles.cards]}>
            {seen === 'loading' && <Loading speech={speech} />}
            {seen === 'notLoaded' && (
              <View style={!phone && styles.notice}>
                <HoursNotice
                  look="ruby"
                  urgent
                  title={t('staffHours.failed')}
                  fix={{
                    label: t('staffHours.tryAgain'),
                    onPress: state.tryAgain,
                    testID: 'demo.hours.tryAgain',
                  }}
                  beside={!phone}
                  testID="demo.hours.notLoaded"
                />
              </View>
            )}
            {seen === 'shown' && (
              <Title
                size={28}
                line={1.15}
                accessible
                accessibilityRole="header"
                style={styles.title}
              >
                {t('staffHours.heading', { event: EVENT })}
              </Title>
            )}
            {seen === 'shown' &&
              (hours.rows.length === 0 ? (
                <Empty speech={speech} />
              ) : (
                <Shifts state={state} speech={speech} opener={opener} />
              ))}
          </View>
        </View>
      </LayerBody>
      <MoreFade on="page" shown={more && phone} />
    </View>
  );
}

function Shifts({
  state: { hours, open },
  speech,
  opener,
}: {
  state: Hours;
  speech: Speech;
  opener: (key: string) => RefObject<ViewInstance | null>;
}) {
  const { t, locale } = speech;
  const layout = useShellLayout();
  const stacked = useStacked();
  const { live, summary } = hours;
  const lines = live
    ? {
        head: t('staffHours.liveSummary', { on: summary.clockedIn, all: summary.total }),
        rest: null,
      }
    : summaryLines(t, summary);
  const days = daysOf(hours.rows);
  const across = layout === 'phone' || stacked ? null : layout === 'portrait' ? 'tight' : 'wide';

  return (
    <>
      <SummaryCard
        title={
          live
            ? t('staffHours.liveAt', { time: clockAt(hours.now, locale) })
            : t('staffHours.worked')
        }
        head={withItsWord(lines.head)}
        rest={live ? null : detailWords(speech, lines.rest, days.length)}
      />
      {!hours.canCorrect && (
        <NoticeCard look="slate" title={t('staffHours.readOnly')} testID="demo.hours.readOnly" />
      )}
      {days.map(({ day, rows }) => (
        <Fragment key={day}>
          {days.length > 1 && <DayHeading>{dayHeading(speech, day)}</DayHeading>}
          {rows.map((row) => (
            <HoursCard
              key={row.shiftId}
              row={row}
              live={live}
              across={across}
              speech={speech}
              opener={opener(row.shiftId)}
              correctSays={correctSaid(speech, row, hours.rows)}
              onCorrect={hours.canCorrect ? () => open(row) : null}
            />
          ))}
        </Fragment>
      ))}
    </>
  );
}

function Loading({ speech: { t } }: { speech: Speech }) {
  const layout = useShellLayout();
  const words = t('staffHours.loading');
  useReadOut(words);

  return (
    <View accessible accessibilityLabel={words} style={styles.cards} testID="demo.hours.loading">
      <View style={styles.loading}>
        <Wording size={15} ink={tokens.colorInkSecondary}>
          {words}
        </Wording>
      </View>
      <LoadingCards shapes={LOADING[layout]} />
    </View>
  );
}

function Empty({ speech: { t } }: { speech: Speech }) {
  return (
    <View style={styles.empty} testID="demo.hours.empty">
      <ClockPicture width={166} />
      <View style={styles.emptyWords}>
        <WholeLine size={20} line={1.25} weight="bold" centred heading>
          {t('staffHours.empty')}
        </WholeLine>
        <WholeLine size={15} line={1.4} ink={tokens.colorInkSecondary} centred>
          {t('staffHours.emptyLine')}
        </WholeLine>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  pressed: { opacity: tokens.opacityPressed },
  page: { flex: 1, backgroundColor: LOOK.page },
  bar: { height: 56, flexDirection: 'row', justifyContent: 'center', alignItems: 'center' },
  column: { flex: 1, maxWidth: COLUMN },
  back: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 4,
    paddingLeft: 10,
    paddingRight: 16,
    borderRadius: 22,
    backgroundColor: tokens.colorCard,
  },
  body: { flexDirection: 'row', justifyContent: 'center' },
  cards: { gap: 16 },
  title: { letterSpacing: -0.56 },
  notice: { width: 600, maxWidth: '100%' },
  loading: { paddingHorizontal: 4 },
  empty: {
    width: 600,
    maxWidth: '100%',
    alignSelf: 'center',
    alignItems: 'center',
    gap: 12,
    paddingTop: 20,
    paddingHorizontal: 16,
    paddingBottom: 16,
    borderWidth: 1,
    borderColor: LOOK.hair,
    borderRadius: 24,
    backgroundColor: tokens.colorCard,
    boxShadow: LOOK.raised,
  },
  emptyWords: { alignSelf: 'center', gap: 6, maxWidth: 260 },
});

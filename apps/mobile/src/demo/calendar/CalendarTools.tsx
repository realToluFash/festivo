import { type ReactNode, type Ref, type RefObject, useRef, useState } from 'react';
import {
  StyleSheet,
  type TextLayoutEvent,
  View,
  type ViewInstance,
  useWindowDimensions,
} from 'react-native';

import { useReadOut } from '../../components/ReadOut.tsx';
import { Glyph, type GlyphName } from '../../components/Glyph.tsx';
import { type Anchor, AnchoredMenu } from '../../components/SummaryOverlays.tsx';
import { titleSize } from '../../layout/textSize.ts';
import { tokens } from '../../theme/tokens.ts';
import { PillButton } from '../coverEditor/CoverEditorKit.tsx';
import { AtFirstLine, Words, useMarkSize, useStacked } from '../overviewStages/StageMarks.tsx';
import { BOARD } from '../overviewStages/overviewStagesTokens.ts';
import { Pressable } from '../pressedRow.tsx';
import { DOUBLED, TextAction } from './CalendarParts.tsx';
import type { Speech } from './calendarSpeech.ts';
import type { View as Seen } from './calendarStates.ts';
import { SHOWS, type Show } from './dayRules.ts';

const SHOW = {
  all: 'calendar.showAll',
  events: 'calendar.showEvents',
  needs: 'calendar.showNeedsYou',
} as const;

/** The page's title, with Subscribe beside it where both fit in full and under it where they do not. */
export function TitleRow({
  phone,
  speech: { t, story },
  subscribeRef,
  end,
  onSubscribe,
}: {
  phone: boolean;
  speech: Speech;
  subscribeRef: RefObject<ViewInstance | null>;
  end?: ReactNode;
  onSubscribe: () => void;
}) {
  const { fontScale } = useWindowDimensions();
  const big = useStacked();
  const size = phone ? 28 : 30;
  const subscribe = (
    <PillButton
      ref={subscribeRef}
      label={phone ? story('subscribe') : t('calendarFeed.open')}
      said={t('calendarFeed.open')}
      glyph="calendar"
      tight
      most={DOUBLED}
      onPress={onSubscribe}
      testID="calendar.subscribe"
    />
  );
  const title = (
    <Words
      size={size}
      line={1.15}
      weight="bold"
      tracking={-0.02}
      maxFontSizeMultiplier={titleSize(size, fontScale) / size}
      accessible
      accessibilityRole="header"
      style={styles.title}
    >
      {t('calendar.title')}
    </Words>
  );
  if (big)
    return (
      <View style={styles.titleStacked}>
        {title}
        <View style={styles.subscribeRow}>
          <View style={styles.shrink}>{subscribe}</View>
          <View style={styles.grow} />
          {end}
        </View>
      </View>
    );

  return (
    <View style={styles.titleRow}>
      <View style={styles.titleFit}>
        {title}
        {subscribe}
      </View>
      {end}
    </View>
  );
}

function ViewSwitch({
  view,
  whole,
  speech: { t },
  onView,
}: {
  view: Seen;
  /** On a row of its own. */
  whole: boolean;
  speech: Speech;
  onView: (view: Seen) => void;
}) {
  const big = useStacked();

  return (
    <View
      style={[styles.switch, whole && styles.switchWhole]}
      accessibilityRole="radiogroup"
      accessibilityLabel={t('calendar.view')}
    >
      {(['month', 'agenda'] as const).map((one) => {
        const on = one === view;

        return (
          <Pressable
            key={one}
            onPress={() => onView(one)}
            hitSlop={4}
            style={[
              styles.seat,
              big && styles.seatBig,
              whole && styles.seatWhole,
              on && styles.seatOn,
            ]}
            accessible
            accessibilityRole="radio"
            accessibilityState={{ checked: on }}
            accessibilityLabel={t(`calendar.${one}`)}
            testID={`calendar.view.${one}`}
          >
            <Words
              size={14}
              line={1.2}
              weight="semibold"
              ink={on ? tokens.colorInk : tokens.colorInkSecondary}
              maxFontSizeMultiplier={DOUBLED}
              numberOfLines={1}
            >
              {t(`calendar.${one}`)}
            </Words>
          </Pressable>
        );
      })}
    </View>
  );
}

function ShowButton({
  show,
  open,
  phone,
  speech: { t },
  onPress,
  ref,
}: {
  show: Show;
  open: boolean;
  phone: boolean;
  speech: Speech;
  onPress: () => void;
  ref: Ref<ViewInstance>;
}) {
  const big = useStacked();
  const whole = big && phone;
  const on = show !== 'all';
  const ink = on ? tokens.colorAccent : tokens.colorInkSecondary;
  const choice = t(SHOW[show]);
  const snug = phone && !big;
  const [fit, setFit] = useState<{ choice: string; width: number | null } | null>(null);
  const onLines = ({ nativeEvent: { lines } }: TextLayoutEvent) =>
    setFit((was) =>
      was?.choice !== choice && lines.length > 2
        ? { choice, width: null }
        : { choice, width: Math.ceil(Math.max(...lines.map(({ width }) => width))) + 1 },
    );

  return (
    <Pressable
      ref={ref}
      onPress={onPress}
      style={({ pressed }) => [
        styles.show,
        big && styles.showBig,
        whole && styles.showWhole,
        on && styles.showOn,
        pressed && styles.pressed,
      ]}
      accessible
      accessibilityRole="button"
      accessibilityLabel={t('calendar.choiceIn', { group: t('calendar.show'), choice })}
      accessibilityState={{ expanded: open }}
      testID="calendar.show"
    >
      <Glyph name="filter" size={big ? 22 : 18} ink={ink} weight={2.2} />
      <Words
        size={15}
        line={1.15}
        weight="semibold"
        ink={on ? tokens.colorAccent : tokens.colorInk}
        maxFontSizeMultiplier={DOUBLED}
        {...(snug && { onTextLayout: onLines })}
        style={[
          styles.shrink,
          snug && fit?.choice !== choice && styles.showWords,
          snug && fit?.choice === choice && fit.width != null && { width: fit.width },
          whole && styles.grow,
        ]}
      >
        {on ? choice : t('calendar.show')}
      </Words>
      <Glyph name="down" size={big ? 20 : 16} ink={ink} weight={2.2} />
    </Pressable>
  );
}

/** Show's three choices, always all of them, with the one in use ticked. */
export function ShowMenu({
  at,
  show,
  speech: { t },
  opener,
  onShow,
  onClose,
}: {
  at: Anchor | null;
  show: Show;
  speech: Speech;
  opener: RefObject<ViewInstance | null>;
  onShow: (show: Show) => void;
  onClose: () => void;
}) {
  const first = useRef<ViewInstance>(null);

  return (
    <AnchoredMenu
      at={at}
      onClose={onClose}
      opener={opener}
      first={first}
      width={272}
      below={tokens.spaceSm}
      testID="calendar.showMenu"
    >
      <View style={styles.choices}>
        {SHOWS.map((one, index) => {
          const on = one === show;

          return (
            <Pressable
              key={one}
              {...(index === 0 && { ref: first })}
              onPress={() => {
                onShow(one);
                onClose();
              }}
              style={({ pressed }) => [
                styles.choice,
                index > 0 && styles.ruled,
                on && styles.choiceOn,
                pressed && styles.pressed,
              ]}
              accessible
              accessibilityRole="radio"
              accessibilityState={{ checked: on }}
              accessibilityLabel={t(SHOW[one])}
              testID={`calendar.show.${one}`}
            >
              <Words
                size={16}
                line={1.3}
                weight={on ? 'semibold' : 'regular'}
                ink={on ? tokens.colorAccent : tokens.colorInk}
                maxFontSizeMultiplier={DOUBLED}
                style={styles.grow}
              >
                {t(SHOW[one])}
              </Words>
              {on && <Glyph name="tick" size={18} ink={tokens.colorAccent} weight={2.6} />}
            </Pressable>
          );
        })}
      </View>
    </AnchoredMenu>
  );
}

function Step({
  glyph,
  label,
  onPress,
  testID,
}: {
  glyph: GlyphName;
  label: string;
  onPress: () => void;
  testID: string;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.step, pressed && styles.pressed]}
      accessible
      accessibilityRole="button"
      accessibilityLabel={label}
      testID={testID}
    >
      <Glyph name={glyph} size={19} ink={tokens.colorInk} weight={2.2} />
    </Pressable>
  );
}

function Stepper({
  speech: { t },
  onStep,
  onToday,
}: {
  speech: Speech;
  onStep: (by: -1 | 1) => void;
  onToday: () => void;
}) {
  return (
    <View style={styles.stepper}>
      <Step
        glyph="back"
        label={t('calendar.previous')}
        onPress={() => onStep(-1)}
        testID="calendar.previous"
      />
      <Pressable
        onPress={onToday}
        style={({ pressed }) => [styles.today, pressed && styles.pressed]}
        accessible
        accessibilityRole="button"
        accessibilityLabel={t('calendar.today')}
        testID="calendar.today"
      >
        <Words
          size={15}
          line={1.2}
          weight="semibold"
          maxFontSizeMultiplier={DOUBLED}
          numberOfLines={1}
        >
          {t('calendar.today')}
        </Words>
      </Pressable>
      <Step
        glyph="chevron"
        label={t('calendar.next')}
        onPress={() => onStep(1)}
        testID="calendar.next"
      />
    </View>
  );
}

/** The month in sight, said as it turns. */
function MonthName({ name }: { name: string }) {
  useReadOut(name, { quietAtMount: true });

  return (
    <Words
      size={22}
      line={1.15}
      weight="bold"
      tracking={-0.01}
      maxFontSizeMultiplier={DOUBLED}
      accessible
      accessibilityRole="header"
      style={styles.shrink}
      testID="calendar.monthName"
    >
      {name}
    </Words>
  );
}

export interface ToolbarProps {
  phone: boolean;
  month: string;
  view: Seen;
  show: Show;
  menuOpen: boolean;
  speech: Speech;
  showRef: RefObject<ViewInstance | null>;
  onView: (view: Seen) => void;
  onMenu: () => void;
  onStep: (by: -1 | 1) => void;
  onToday: () => void;
}

export function Toolbar({
  phone,
  month,
  view,
  show,
  menuOpen,
  speech,
  showRef,
  onView,
  onMenu,
  onStep,
  onToday,
}: ToolbarProps) {
  const big = useStacked();
  const seen = <ViewSwitch {...{ view, speech, onView }} whole={phone && big} />;
  const choice = (
    <ShowButton {...{ show, phone, speech }} open={menuOpen} onPress={onMenu} ref={showRef} />
  );
  const name = <MonthName name={month} />;
  const stepper = <Stepper {...{ speech, onStep, onToday }} />;
  if (phone)
    return (
      <View style={big ? styles.rowsBig : styles.rows}>
        {big ? (
          <>
            {seen}
            {choice}
          </>
        ) : (
          <View style={styles.apart}>
            {seen}
            {choice}
          </View>
        )}
        {name}
        <View style={big && styles.stepperBig}>{stepper}</View>
      </View>
    );

  return (
    <View style={[styles.across, big && styles.acrossBig]}>
      <View style={styles.side}>
        {name}
        {stepper}
      </View>
      <View style={[styles.side, styles.sideEnd]}>
        {seen}
        {choice}
      </View>
    </View>
  );
}

/** What the choice in Show leaves out of the page, and one press back to everything. */
export function HiddenLine({
  words,
  speech: { t },
  onShowAll,
}: {
  words: string;
  speech: Speech;
  onShowAll: () => void;
}) {
  const info = useMarkSize(16);
  const big = useStacked();

  return (
    <View style={[styles.hidden, big && styles.hiddenBig]} testID="calendar.hidden">
      <AtFirstLine on={big} words={14} line={1.4} mark={info}>
        <Glyph name="info" size={info} ink={tokens.colorInkSecondary} weight={2.2} />
      </AtFirstLine>
      <View style={[styles.grow, !big && styles.hiddenAcross]}>
        <Words
          size={14}
          line={1.4}
          weight="medium"
          ink={tokens.colorInkSecondary}
          accessible
          style={!big && styles.grow}
        >
          {words}
        </Words>
        <TextAction
          label={t('guestList.paste.showAll')}
          onPress={onShowAll}
          testID="calendar.showAll"
        />
      </View>
    </View>
  );
}

/** Over a month with nothing in it: that it has none, and the next date that has something. */
export function EmptyLine({
  words,
  next,
  onNext,
}: {
  words: string;
  next: string | null;
  onNext: () => void;
}) {
  return (
    <View style={styles.empty} testID="calendar.emptyMonth">
      <Words
        size={15}
        line={1.4}
        weight="medium"
        ink={tokens.colorInkSecondary}
        accessible
        style={styles.emptyWords}
      >
        {words}
      </Words>
      {next != null && (
        <PillButton label={next} tight onPress={onNext} testID="calendar.nextDate" />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  pressed: { opacity: tokens.opacityPressed },
  grow: { flex: 1, minWidth: 0 },
  shrink: { flexShrink: 1, minWidth: 0 },
  title: { flexShrink: 0, maxWidth: '100%' },
  titleRow: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: tokens.spaceLg },
  titleFit: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    columnGap: tokens.spaceLg,
    rowGap: tokens.spaceXs,
  },
  titleStacked: { gap: tokens.spaceMd },
  subscribeRow: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceLg },
  switch: {
    flexDirection: 'row',
    gap: tokens.spaceHair,
    padding: tokens.spaceXxs,
    borderRadius: 26,
    backgroundColor: BOARD.colorPage,
  },
  switchWhole: { alignSelf: 'stretch', borderRadius: 30 },
  seat: {
    minHeight: 36,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: tokens.spacePillEnd,
    borderRadius: 26,
  },
  seatBig: { minHeight: 40, paddingHorizontal: 18 },
  seatWhole: { flex: 1, minHeight: 52 },
  seatOn: { backgroundColor: tokens.colorCard, boxShadow: '0 1px 2px rgba(20,22,28,0.04)' },
  show: {
    minHeight: 44,
    flexShrink: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceSm,
    paddingVertical: tokens.spaceXxs,
    paddingLeft: tokens.spacePillEnd,
    paddingRight: tokens.spaceMd,
    borderRadius: 14,
    backgroundColor: tokens.colorCard,
  },
  showBig: { gap: tokens.spaceLg, paddingLeft: tokens.spaceXxl, paddingRight: tokens.spaceXl },
  showWhole: { alignSelf: 'stretch', minHeight: 60, borderRadius: 18 },
  showOn: { backgroundColor: tokens.colorAccentTint },
  showWords: { maxWidth: 104 },
  choices: { marginVertical: -tokens.spaceXs },
  choice: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceMd,
    paddingVertical: tokens.spaceXs,
    paddingHorizontal: tokens.spacePillEnd,
  },
  choiceOn: { backgroundColor: tokens.colorAccentTint },
  ruled: { borderTopWidth: 1, borderTopColor: BOARD.colorHairline },
  step: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: tokens.colorCard,
  },
  today: {
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: tokens.spaceXl,
    borderRadius: 22,
    backgroundColor: tokens.colorCard,
  },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceSm },
  stepperBig: { minHeight: 60, justifyContent: 'center' },
  rows: { gap: tokens.spaceSm },
  rowsBig: { gap: tokens.spaceMd },
  apart: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: tokens.spaceSm,
  },
  across: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    columnGap: tokens.spaceLg,
    rowGap: tokens.spaceLg,
  },
  acrossBig: { flexDirection: 'column', alignItems: 'flex-start' },
  side: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceXl },
  sideEnd: { gap: tokens.spaceLg },
  hidden: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceSm,
    marginVertical: -tokens.spaceXs,
  },
  hiddenBig: { alignItems: 'flex-start' },
  hiddenAcross: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceSm },
  empty: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: tokens.spaceLg,
    rowGap: tokens.spaceXs,
    marginVertical: -tokens.spaceXxs,
  },
  emptyWords: { flexShrink: 1 },
});

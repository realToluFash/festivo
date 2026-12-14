import { type ReactNode, useRef, useState } from 'react';
import { ScrollView, StyleSheet, View, type ViewInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Brand } from '../../components/Brand.tsx';
import { PrimaryButton, SecondaryButton } from '../../components/Buttons.tsx';
import { Glyph } from '../../components/Glyph.tsx';
import { useReadOut } from '../../components/ReadOut.tsx';
import { SETTLED_MS } from '../../components/Screen.tsx';
import { Sheet, SheetActions } from '../../components/Sheet.tsx';
import { moveScreenReaderFocus } from '../../components/screenReaderFocus.ts';
import { Text } from '../../components/Text.tsx';
import { useLayout } from '../../layout/useLayout.ts';
import { DemoOnly } from '../../steps/Lines.tsx';
import { tokens } from '../../theme/tokens.ts';
import { MN, type Night, nightOf } from '../myNight/myNightModel.ts';
import { goBack } from '../DemoScreen.tsx';
import { MyNightScreen } from '../myNight/MyNightScreen.tsx';
import {
  CANT_ORG,
  CM,
  type CantShift,
  type CantStart,
  type CantState,
  arrivalQuestion,
  cantStart,
  lineOf,
  offered,
  pressOutcome,
  setMark,
  soonestFirst,
} from './cantMakeItModel.ts';

export interface CantParts {
  notice: ReactNode;
  shift: ReactNode;
  later: ReactNode;
  sheet: ReactNode;
  demo: ReactNode;
}

/** sc-112423: Your night in the app, before it opens or open from the event, with Can't make it on each shift still to start. */
export function CantNight({ state }: { state: CantState }) {
  const first = cantStart(state);
  const cant = useCant(first);

  if (first.where === 'closed')
    return (
      <Closed signedIn={cant.signedIn} shifts={cant.shifts} parts={cant.parts} acts={cant.acts} />
    );

  return <MyNightScreen first={openNight(cant.shifts)} cant={cant.parts} />;
}

function useCant(first: CantStart) {
  const phone = useLayout().kind === 'phone';
  const [shifts, setShifts] = useState(first.shifts);
  const [asking, setAsking] = useState<string | null>(first.asking);
  const [signedIn, setSignedIn] = useState(first.signedIn);
  const [later, setLater] = useState(first.later);
  const [refusal, setRefusal] = useState<string | null>(null);
  const [finished, setFinished] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  const refs = useRef(new Map<string, ViewInstance>());
  const opener = useRef<ViewInstance | null>(null);

  useReadOut(said);

  const focus = (key: string) =>
    setTimeout(() => moveScreenReaderFocus(refs.current.get(key) ?? null), SETTLED_MS);

  /** The API answers 409 and records nothing; the page says so and reloads as it stands now. */
  function attempt(one: CantShift, then: () => void) {
    const outcome = pressOutcome(one, {
      startedNow: later === 'starts',
      overNow: later === 'over',
    });
    if (outcome.kind === 'saved') {
      then();
      return;
    }
    setAsking(null);
    setRefusal(outcome.words);
    setSaid(outcome.words);
    if (later === 'over') setFinished(true);
    else setShifts((was) => was.map((s) => (s.id === one.id ? { ...s, started: true } : s)));
    setLater(null);
  }

  function press(one: CantShift) {
    opener.current = refs.current.get(`press-${one.id}`) ?? null;
    attempt(one, () => setAsking(one.id));
  }

  function confirm(one: CantShift) {
    attempt(one, () => {
      setShifts((was) => setMark(was, one.id, true));
      setAsking(null);
      setSaid(CM.told(CANT_ORG));
      focus(`after-${one.id}`);
    });
  }

  function unmark(one: CantShift) {
    attempt(one, () => {
      setShifts((was) => setMark(was, one.id, false));
      setSaid(null);
      focus(`press-${one.id}`);
    });
  }

  const keep = (key: string) => (view: ViewInstance | null) => {
    if (view == null) refs.current.delete(key);
    else refs.current.set(key, view);
  };

  const on: Handlers = { press, unmark, keep };
  const acts = (one: CantShift | undefined): ReactNode =>
    one == null || !offered(one, finished) ? null : <ShiftActs one={one} on={on} />;

  const asked = shifts.find((one) => one.id === asking) ?? null;
  const keepButton = (
    <SecondaryButton label={CM.keep} onPress={() => setAsking(null)} testID="cant.keep" />
  );
  const goButton =
    asked == null ? null : (
      <PrimaryButton label={CM.cant} onPress={() => confirm(asked)} testID="cant.go" />
    );

  const sheet = (
    <Sheet
      open={asked != null}
      onClose={() => setAsking(null)}
      scrimLabel={CM.keep}
      opener={opener}
      docked
      testID="cant.sheet"
    >
      <View style={styles.confirm}>
        <Text size={tokens.typeTitleSection.size} weight="bold" accessibilityRole="header">
          {asked == null ? '' : CM.question(CANT_ORG, asked.job, lineOf(asked))}
        </Text>
        <SheetActions>
          {phone ? (
            <>
              {goButton}
              {keepButton}
            </>
          ) : (
            <>
              {keepButton}
              {goButton}
            </>
          )}
        </SheetActions>
      </View>
    </Sheet>
  );

  const notice =
    refusal == null ? null : (
      <View style={styles.refused} testID="cant.refused">
        <Glyph name="alert" size={18} ink={tokens.colorBrokenText} />
        <Text size={17} weight="semibold" style={[styles.broken, styles.shrink]}>
          {refusal}
        </Text>
      </View>
    );

  const demo = (
    <DemoOnly title={first.title}>
      {!signedIn && (
        <>
          <Text size={tokens.typeSmall.size} style={styles.secondary}>
            Demo: the app’s sign-in stands here, unchanged. Nothing of the person shows until they
            sign in.
          </Text>
          <SecondaryButton
            label="Signed in"
            onPress={() => {
              setSignedIn(true);
              setAsking(arrivalQuestion(first.reached, shifts));
            }}
            testID="cant.demo.signIn"
          />
        </>
      )}
      {first.where === 'closed' && (
        <SecondaryButton label={MN.backToDemo} onPress={goBack} testID="cant.demo.back" />
      )}
      {later != null && (
        <Text size={tokens.typeSmall.size} style={styles.secondary}>
          {later === 'starts'
            ? 'Demo: this page was opened at 16:55, and the shift started at 17:00.'
            : 'Demo: this page was opened before the organiser called the event off.'}
        </Text>
      )}
    </DemoOnly>
  );

  const [now, next] = shifts;

  return {
    signedIn,
    shifts,
    acts,
    parts: {
      notice,
      shift: acts(now),
      later: acts(next),
      sheet,
      demo,
    } satisfies CantParts,
  };
}

interface Handlers {
  press: (one: CantShift) => void;
  unmark: (one: CantShift) => void;
  keep: (key: string) => (view: ViewInstance | null) => void;
}

/** A shift's one button, or the told line with I can make it after all once it is marked. */
function ShiftActs({ one, on }: { one: CantShift; on: Handlers }) {
  const line = lineOf(one);

  return one.marked ? (
    <View style={styles.told}>
      <View style={styles.toldLine}>
        <Glyph name="slash" size={18} ink={tokens.colorAttentionText} weight={2.2} />
        <Text size={17} weight="semibold" style={[styles.attention, styles.shrink]}>
          {CM.told(CANT_ORG)}
        </Text>
      </View>
      <SecondaryButton
        ref={on.keep(`after-${one.id}`)}
        label={CM.canAfterAll}
        accessibilityLabel={CM.afterAllFor(one.job, line)}
        onPress={() => on.unmark(one)}
        testID={`cant.after.${one.id}`}
      />
    </View>
  ) : (
    <SecondaryButton
      ref={on.keep(`press-${one.id}`)}
      label={CM.cant}
      accessibilityLabel={CM.pressFor(one.job, line)}
      onPress={() => on.press(one)}
      testID={`cant.press.${one.id}`}
    />
  );
}

/** Grace's night (sc-3915) before her shift: its Later line only when she has a second. */
function openNight(shifts: readonly CantShift[]): Night {
  const [now, next] = shifts;
  const early = nightOf(now?.started === true ? 'before_doors' : 'early');
  const app = { ...early, inApp: true };
  if (next == null) return app;

  return {
    ...app,
    ends: '23:00',
    endsOn: null,
    later: { job: next.job, from: '23:00' },
  };
}

/** Before Your night opens, as sc-112434's closed link page: the person's own shifts and nothing else of the event, with no back. */
function Closed({
  signedIn,
  shifts,
  parts,
  acts,
}: {
  signedIn: boolean;
  shifts: readonly CantShift[];
  parts: CantParts;
  acts: (one: CantShift) => ReactNode;
}) {
  const insets = useSafeAreaInsets();
  const wide = useLayout().kind !== 'phone';

  return (
    <View style={[styles.page, { paddingTop: insets.top }]} testID="cant.closed">
      <View style={styles.bar}>
        <Brand height={22} />
      </View>
      <ScrollView
        contentContainerStyle={[
          styles.body,
          wide && styles.bodyWide,
          { paddingBottom: insets.bottom + 48 },
        ]}
      >
        {!signedIn ? (
          <View style={styles.column} testID="cant.signIn">
            {parts.demo}
          </View>
        ) : (
          <View style={styles.column}>
            {parts.notice}
            <View style={styles.card}>
              <Text size={22} weight="bold" accessibilityRole="header">
                {CM.opens}
              </Text>
              <Text size={17} style={styles.secondary}>
                {CM.opensWhy}
              </Text>
            </View>
            <View style={styles.card}>
              <Text size={17} weight="semibold" style={styles.secondary} accessibilityRole="header">
                {CM.yourShifts}
              </Text>
              {soonestFirst(shifts).map((one, index) => (
                <View
                  key={one.id}
                  style={[styles.shift, index > 0 && styles.shiftRuled]}
                  testID={`cant.shift.${one.id}`}
                >
                  <Text size={20} weight="bold">
                    {one.job}
                  </Text>
                  <Text size={17}>{lineOf(one)}</Text>
                  {acts(one)}
                </View>
              ))}
            </View>
            {parts.demo}
          </View>
        )}
      </ScrollView>
      {signedIn && parts.sheet}
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: tokens.colorPage },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 56,
    paddingHorizontal: tokens.spaceLg,
    paddingVertical: tokens.spaceSm,
    backgroundColor: tokens.colorHeader,
    borderBottomWidth: 1,
    borderBottomColor: tokens.colorHeaderBorder,
  },
  body: { padding: tokens.spaceLg },
  bodyWide: { paddingHorizontal: tokens.spaceXl },
  column: { gap: tokens.spaceLg, width: '100%', maxWidth: 560, alignSelf: 'center' },
  card: {
    gap: tokens.spaceSm,
    padding: tokens.spaceLg,
    borderRadius: tokens.radiusCardPhone,
    backgroundColor: tokens.colorCard,
    borderWidth: 1,
    borderColor: tokens.colorBorder,
  },
  shift: { gap: tokens.spaceSm },
  shiftRuled: {
    paddingTop: tokens.spaceLg,
    borderTopWidth: 1,
    borderTopColor: tokens.colorBorder,
  },
  told: { gap: tokens.spaceSm },
  toldLine: { flexDirection: 'row', alignItems: 'flex-start', gap: tokens.spaceSm },
  refused: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: tokens.spaceSm,
    padding: tokens.spaceLg,
    borderRadius: tokens.radiusInset,
    backgroundColor: tokens.colorInset,
    borderWidth: 1,
    borderColor: tokens.colorBorder,
  },
  confirm: { gap: tokens.spaceXl },
  secondary: { color: tokens.colorInkSecondary },
  attention: { color: tokens.colorAttentionText },
  broken: { color: tokens.colorBrokenText },
  shrink: { flexShrink: 1 },
});

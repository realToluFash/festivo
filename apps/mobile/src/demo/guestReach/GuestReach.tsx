import { router } from 'expo-router';
import { type ReactNode, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';

import { Text } from '../../components/Text.tsx';
import type { WeightName } from '../../theme/fonts.ts';
import { crowdName } from '../sampleNames.ts';

const LOOK = {
  accent: '#5A3DF0',
  ink: '#0D0D12',
  second: '#565666',
  page: '#F4F4F7',
  card: '#FFFFFF',
  line: '#E4E4EC',
  control: '#D7D7DF',
  quiet: '#EFEFF4',
  done: '#1E9A64',
  doneText: '#176B47',
} as const;

type Step = 'reach' | 'cost' | 'sent';

export const GUEST_REACH_STEPS: Readonly<Record<Step, { title: string; what: string }>> = {
  reach: { title: '42 · Who a change reached', what: '29 of 31' },
  cost: { title: '43 · One guest, the cost first', what: 'Six credits, and what the text uses' },
  sent: { title: '183 · Sent to one guest', what: 'Five credits left' },
};

/** Boards 42, 43 and 183 (sc-221904): what the planner sees once guests have Soirely Guest. The guests' own app is apps/guest. */
export function GuestReach({ from }: { from: Step }) {
  const [step, setStep] = useState(from);
  const leave = () => (router.canGoBack() ? router.back() : router.replace('/demo'));

  if (step === 'reach') return <Reach onBack={leave} />;
  if (step === 'cost')
    return <Cost onSend={() => setStep('sent')} onBack={() => setStep('reach')} />;

  return <Sent onSeeAll={() => setStep('reach')} onBack={() => setStep('reach')} />;
}

function Words({
  children,
  size = 16,
  weight = 'regular',
  colour = LOOK.ink,
  line = 1.35,
  heading = false,
}: {
  children: string;
  size?: number;
  weight?: WeightName;
  colour?: string;
  line?: number;
  heading?: boolean;
}) {
  return (
    <Text
      size={size}
      weight={weight}
      maxFontSizeMultiplier={size >= 26 ? 1.4 : 2.4}
      accessibilityRole={heading ? 'header' : undefined}
      style={{ color: colour, lineHeight: Math.round(size * line) }}
    >
      {children}
    </Text>
  );
}

function Quiet({ children, size = 16 }: { children: string; size?: number }) {
  return (
    <Words size={size} colour={LOOK.second} line={1.5}>
      {children}
    </Words>
  );
}

const Rule = () => <View style={styles.rule} />;

function Card({ children, gap = 9 }: { children: ReactNode; gap?: number }) {
  return <View style={[styles.card, { gap }]}>{children}</View>;
}

function CardTitle({ children }: { children: string }) {
  return (
    <Words size={20} weight="bold" line={1.25} heading>
      {children}
    </Words>
  );
}

function Button({
  label,
  kind = 'primary',
  onPress,
}: {
  label: string;
  kind?: 'primary' | 'plain' | 'text';
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => [
        styles.button,
        kind !== 'text' && styles[kind],
        pressed && styles.pressed,
      ]}
      testID={`demo.guestReach.${label}`}
    >
      <Words
        weight="semibold"
        line={1.25}
        colour={kind === 'primary' ? LOOK.card : kind === 'plain' ? LOOK.ink : LOOK.accent}
      >
        {label}
      </Words>
    </Pressable>
  );
}

function Page({
  title,
  back,
  onBack,
  foot,
  children,
}: {
  title: string;
  back: string;
  onBack: () => void;
  foot?: ReactNode;
  children: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  const bottom = Math.max(insets.bottom, 16);

  return (
    <View style={[styles.page, { paddingTop: insets.top + 6 }]}>
      <View style={[styles.column, styles.bar]}>
        <Pressable
          onPress={onBack}
          accessibilityRole="button"
          accessibilityLabel={`Back, ${back}`}
          style={({ pressed }) => [styles.back, pressed && styles.pressed]}
          testID="demo.guestReach.back"
        >
          <Svg width={20} height={20} viewBox="0 0 24 24" fill="none">
            <Path d="m15 18-6-6 6-6" stroke={LOOK.ink} strokeWidth={2.4} strokeLinecap="round" />
          </Svg>
          <Words weight="semibold" line={1.25}>
            {back}
          </Words>
        </Pressable>
      </View>
      <ScrollView
        style={styles.fill}
        contentContainerStyle={[styles.column, styles.body, { paddingBottom: foot ? 28 : bottom }]}
      >
        <Words size={28} weight="bold" line={1.14} heading>
          {title}
        </Words>
        {children}
      </ScrollView>
      {foot != null && (
        <View style={[styles.column, styles.foot, { paddingBottom: bottom + 4 }]}>{foot}</View>
      )}
    </View>
  );
}

function Mark({ reached }: { reached: boolean }) {
  return (
    <Svg width={17} height={17} viewBox="0 0 24 24" fill="none">
      <Path
        d={reached ? 'M20 6 9 17l-5-5' : 'M5 12h14'}
        stroke={reached ? LOOK.doneText : LOOK.second}
        strokeWidth={2.8}
        strokeLinecap="round"
      />
    </Svg>
  );
}

const REACHED = [
  'Folake Adeyemi',
  'Grace Whitlock',
  ...Array.from({ length: 27 }, (_, index) => crowdName(index)),
];

function ReachRow({ name, reached, rule }: { name: string; reached: boolean; rule: boolean }) {
  const colour = reached ? LOOK.doneText : LOOK.second;

  return (
    <View style={styles.rows}>
      {rule && <Rule />}
      <View style={styles.row}>
        <View
          style={styles.initials}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        >
          <Words size={14} weight="bold" colour={LOOK.second}>
            {name
              .split(' ')
              .slice(0, 2)
              .map((part) => part.charAt(0))
              .join('')}
          </Words>
        </View>
        <View style={styles.fill}>
          <Words weight="semibold">{name}</Words>
        </View>
        <Mark reached={reached} />
        <Words size={14} weight="semibold" colour={colour}>
          {reached ? 'Reached' : 'Not reached'}
        </Words>
      </View>
    </View>
  );
}

function Reach({ onBack }: { onBack: () => void }) {
  const [whole, setWhole] = useState(false);
  const shown = whole ? REACHED : REACHED.slice(0, 2);

  return (
    <Page title="Start time changed" back="Messages" onBack={onBack}>
      <Quiet size={15}>Sent today at 09:14 to 31 people coming</Quiet>
      <Card gap={12}>
        <View style={styles.row}>
          <Words size={44} weight="bold" line={1.1}>
            29
          </Words>
          <Words size={18} weight="semibold">
            of 31 reached
          </Words>
        </View>
        <View style={styles.track}>
          <View style={styles.reached} />
        </View>
      </Card>
      <Card gap={12}>
        <CardTitle>Not reached</CardTitle>
        <ReachRow name="Tomi Bright" reached={false} rule={false} />
        <ReachRow name="Leo Marchetti" reached={false} rule />
      </Card>
      <Card gap={12}>
        <CardTitle>Reached</CardTitle>
        {shown.map((name, index) => (
          <ReachRow key={name} name={name} reached rule={index > 0} />
        ))}
        {!whole && (
          <>
            <Rule />
            <Button label="See all 29" kind="text" onPress={() => setWhole(true)} />
          </>
        )}
      </Card>
    </Page>
  );
}

function Amount({ what, amount }: { what: string; amount: string }) {
  return (
    <View style={styles.row}>
      <View style={styles.fill}>
        <Quiet>{what}</Quiet>
      </View>
      <Words size={17} weight="bold">
        {amount}
      </Words>
    </View>
  );
}

function Cost({ onSend, onBack }: { onSend: () => void; onBack: () => void }) {
  return (
    <Page
      title="Send this change"
      back="Start time changed"
      onBack={onBack}
      foot={
        <>
          <Button label="Send to 1 person" onPress={onSend} />
          <Button label="Not now" kind="text" onPress={onBack} />
        </>
      }
    >
      <Card gap={6}>
        <Quiet size={14}>To</Quiet>
        <Words size={18} weight="semibold">
          Folake Adeyemi
        </Words>
        <Rule />
        <Quiet size={14}>By</Quiet>
        <Words size={17} weight="medium">
          SMS and email, as on their invitation
        </Words>
      </Card>
      <Card>
        <Words size={17} line={1.5}>
          “We now start at 19:00. Same gate, same dress code.”
        </Words>
      </Card>
      <Card gap={8}>
        <Amount what="Texts use" amount="1 credit" />
        <Amount what="You have" amount="6 credits" />
      </Card>
    </Page>
  );
}

function Sent({ onSeeAll, onBack }: { onSeeAll: () => void; onBack: () => void }) {
  return (
    <Page title="Sent to Folake Adeyemi" back="Start time changed" onBack={onBack}>
      <Card>
        <ReachRow name="Folake Adeyemi" reached rule={false} />
      </Card>
      <Card gap={8}>
        <Amount what="Texts used" amount="1 credit" />
        <Amount what="You have" amount="5 credits" />
      </Card>
      <Card>
        <CardTitle>Everyone coming</CardTitle>
        <Quiet>29 of 31 people have been reached about this change.</Quiet>
        <Button label="See the whole group" kind="plain" onPress={onSeeAll} />
      </Card>
    </Page>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: LOOK.page },
  column: { width: '100%', maxWidth: 560, alignSelf: 'center', paddingHorizontal: 20 },
  bar: { flexDirection: 'row', paddingBottom: 8 },
  back: {
    minHeight: 44,
    flexShrink: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingLeft: 12,
    paddingRight: 18,
    borderRadius: 22,
    backgroundColor: LOOK.card,
  },
  body: { gap: 14, paddingTop: 8 },
  foot: { gap: 6, paddingTop: 12 },
  card: { padding: 18, borderRadius: 22, backgroundColor: LOOK.card },
  rule: { height: 1, backgroundColor: LOOK.line },
  button: {
    minHeight: 50,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 25,
  },
  primary: { backgroundColor: LOOK.accent },
  plain: { borderWidth: 1, borderColor: LOOK.control, backgroundColor: LOOK.card },
  pressed: { opacity: 0.6 },
  fill: { flex: 1, minWidth: 0 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  rows: { gap: 12 },
  initials: {
    width: 38,
    height: 38,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 19,
    backgroundColor: LOOK.quiet,
  },
  track: { height: 8, borderRadius: 4, overflow: 'hidden', backgroundColor: LOOK.line },
  reached: { width: '93.5%', height: 8, backgroundColor: LOOK.done },
});

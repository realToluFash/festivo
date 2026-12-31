import { type ReactNode, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { SecondaryButton } from '../../components/Buttons.tsx';
import { BigButton } from '../../components/messages/BigButton.tsx';
import { Back, Card, CardHead } from '../../components/SettingsParts.tsx';
import { TextAction } from '../../components/Summary.tsx';
import { Text } from '../../components/Text.tsx';
import { useSystemBack } from '../../components/useSystemBack.ts';
import { tokens } from '../../theme/tokens.ts';
import { goBack } from '../DemoScreen.tsx';
import { type RowActions, WhoReached } from '../messages/WhoReached.tsx';
import { BACK_TO, REACH_VIEWS, type ReachStep, RW } from './guestReachRules.ts';

const nothing = () => undefined;
const NO_ACTIONS: RowActions = {
  onFix: nothing,
  onSendAgain: nothing,
  onNotNow: nothing,
  onTrySms: nothing,
  onSendBySms: nothing,
  onCancelSms: nothing,
};

/** Boards 42, 43 and 183 (sc-221904): Who it reached, once guests have Soirely Guest. The guests' own app is apps/guest. */
export function GuestReach({ from }: { from: ReachStep }) {
  const [step, setStep] = useState(from);
  const insets = useSafeAreaInsets();
  const bottom = Math.max(insets.bottom, tokens.spaceLg);
  const to = BACK_TO[step];
  const back = () => (to == null ? goBack() : setStep(to));
  useSystemBack(to != null, back);

  return (
    <View style={[styles.page, { paddingTop: insets.top }]}>
      <View style={styles.column}>
        {step === 'cost' ? (
          <Cost bottom={bottom} onBack={back} onSend={() => setStep('sent')} />
        ) : (
          <WhoReached
            key={step}
            view={REACH_VIEWS[step]}
            head={<Head step={step} onBack={back} />}
            headRef={null}
            refFor={() => nothing}
            actions={NO_ACTIONS}
            onFilter={nothing}
            onShowNotReached={nothing}
            onResend={nothing}
            closed={null}
            bottom={bottom}
            demo={step === 'sent' && <Amounts what={RW.used} have={RW.after} />}
            below={
              step === 'reach' ? (
                <TextAction
                  label={RW.seeAll}
                  onPress={() => setStep('all')}
                  testID="demo.guestReach.seeAll"
                />
              ) : (
                step === 'sent' && <Whole onPress={() => setStep('reach')} />
              )
            }
          />
        )}
      </View>
    </View>
  );
}

const TITLE: Readonly<Record<ReachStep, string>> = {
  reach: RW.change,
  all: RW.reached,
  cost: RW.costTitle,
  sent: RW.sentTitle,
};

function Head({ step, onBack }: { step: ReachStep; onBack: () => void }) {
  return (
    <View>
      <View style={styles.top}>
        <Back
          label={BACK_TO[step] == null ? RW.messages : RW.change}
          onPress={onBack}
          testID="demo.guestReach.back"
        />
      </View>
      <Text size={26} weight="bold" accessibilityRole="header" style={styles.title}>
        {TITLE[step]}
      </Text>
      {step === 'reach' && <Quiet>{RW.sentTo}</Quiet>}
    </View>
  );
}

function Quiet({ children }: { children: string }) {
  return (
    <Text size={15} weight="medium" wholeLines={1.4} style={styles.secondary}>
      {children}
    </Text>
  );
}

function Pair({ what, children }: { what: string; children: ReactNode }) {
  return (
    <View accessible style={styles.pair}>
      <Quiet>{what}</Quiet>
      {children}
    </View>
  );
}

function Amounts({ what, have }: { what: string; have: string }) {
  return (
    <Card gap={tokens.spaceSm}>
      {[[what, RW.oneCredit] as const, [RW.have, have] as const].map(([label, amount]) => (
        <View key={label} accessible style={styles.amount}>
          <View style={styles.grow}>
            <Quiet>{label}</Quiet>
          </View>
          <Text size={16} weight="bold" style={styles.figures}>
            {amount}
          </Text>
        </View>
      ))}
    </Card>
  );
}

function Whole({ onPress }: { onPress: () => void }) {
  return (
    <Card>
      <CardHead title={RW.everyone} line={RW.everyoneLine} />
      <SecondaryButton label={RW.whole} stacked onPress={onPress} testID="demo.guestReach.whole" />
    </Card>
  );
}

function Cost({
  bottom,
  onBack,
  onSend,
}: {
  bottom: number;
  onBack: () => void;
  onSend: () => void;
}) {
  return (
    <>
      <ScrollView
        style={styles.fill}
        contentContainerStyle={styles.scroll}
        showsVerticalScrollIndicator={false}
      >
        <Head step="cost" onBack={onBack} />
        <Card>
          <Pair what={RW.to}>
            <Text size={16} weight="semibold" wholeLines={1.3}>
              {RW.guest}
            </Text>
          </Pair>
          <Pair what={RW.by}>
            <Text size={16} weight="semibold" wholeLines={1.3}>
              {RW.channels}
            </Text>
          </Pair>
        </Card>
        <Card>
          <Text size={16} weight="medium" wholeLines={1.45}>
            {RW.words}
          </Text>
        </Card>
        <Amounts what={RW.use} have={RW.before} />
      </ScrollView>
      <View style={[styles.foot, { paddingBottom: bottom }]}>
        <BigButton label={RW.send} onPress={onSend} testID="demo.guestReach.send" />
        <View style={styles.centred}>
          <TextAction label={RW.notNow} onPress={onBack} testID="demo.guestReach.notNow" />
        </View>
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: tokens.colorCard },
  column: {
    flex: 1,
    width: '100%',
    maxWidth: 600,
    alignSelf: 'center',
    paddingHorizontal: tokens.spaceXxl,
  },
  fill: { flex: 1 },
  grow: { flex: 1, minWidth: 0 },
  scroll: { gap: tokens.spaceXl, paddingBottom: tokens.space3xl },
  top: { minHeight: 48, flexDirection: 'row', alignItems: 'center' },
  title: { letterSpacing: -0.5, lineHeight: 26 * 1.15 },
  secondary: { color: tokens.colorInkSecondary },
  figures: { fontVariant: ['tabular-nums'] },
  pair: { gap: tokens.spaceXxs },
  amount: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceMd },
  foot: { gap: tokens.spaceXs, paddingTop: tokens.spaceLg },
  centred: { alignItems: 'center' },
});

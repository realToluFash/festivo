import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { crowdName } from '../sampleNames.ts';
import { LOOK } from './guestAppLook.ts';
import { back, backTo, go } from './guestNav.ts';
import {
  BackPill,
  Button,
  Card,
  CardTitle,
  Heading,
  Icon,
  Page,
  Quiet,
  Rule,
  TopBar,
  Words,
} from './Parts.tsx';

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
        <Icon name={reached ? 'tick' : 'minus'} size={17} colour={colour} weight={2.8} />
        <Words size={14} weight="semibold" colour={colour}>
          {reached ? 'Reached' : 'Not reached'}
        </Words>
      </View>
    </View>
  );
}

export function PlannerReachScreen({ all }: { all: boolean }) {
  const [whole, setWhole] = useState(all);
  const shown = whole ? REACHED : REACHED.slice(0, 2);

  return (
    <Page
      bar={<TopBar left={<BackPill label="Messages" onPress={() => back('planner-cost')} />} />}
      gap={14}
    >
      <Heading title="Start time changed" />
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
          <View style={styles.bar} />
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

export function PlannerCostScreen() {
  return (
    <Page
      bar={
        <TopBar
          left={<BackPill label="Start time changed" onPress={() => back('planner-reach')} />}
        />
      }
      gap={14}
      foot={
        <>
          <Button label="Send to 1 person" onPress={() => go('planner-sent')} />
          <Button label="Not now" kind="text" onPress={() => back('planner-reach')} />
        </>
      }
    >
      <Heading title="Send this change" />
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

export function PlannerSentScreen() {
  return (
    <Page
      bar={
        <TopBar
          left={<BackPill label="Start time changed" onPress={() => back('planner-cost')} />}
        />
      }
      gap={14}
    >
      <Heading title="Sent to Folake Adeyemi" />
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
        <Button label="See the whole group" kind="plain" onPress={() => backTo('planner-reach')} />
      </Card>
    </Page>
  );
}

const styles = StyleSheet.create({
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
  bar: { width: '93.5%', height: 8, backgroundColor: LOOK.done },
});

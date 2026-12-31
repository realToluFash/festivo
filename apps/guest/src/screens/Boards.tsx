import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { LOOK } from '../look/look.ts';
import {
  BackPill,
  Card,
  CardTitle,
  Heading,
  Icon,
  Page,
  Quiet,
  TopBar,
  Words,
} from '../look/Parts.tsx';
import { BOARD_GROUPS } from '../state/boards.ts';
import { back } from '../state/nav.ts';

/** Every approved drawing, for whoever builds or checks the app. Not part of the product. */
export function BoardsScreen() {
  return (
    <Page bar={<TopBar left={<BackPill onPress={() => back('list')} />} />}>
      <Heading title="All the drawn screens">
        Each opens in the state it was drawn in, by its number on the design canvas.
      </Heading>
      {BOARD_GROUPS.map(({ name, boards }) => (
        <Card key={name} gap={4}>
          <CardTitle>{name}</CardTitle>
          {boards.map(({ title, what, href }) => (
            <Pressable
              key={title}
              onPress={() => router.push(href)}
              accessibilityRole="link"
              style={({ pressed }) => [styles.row, pressed && styles.pressed]}
            >
              <View style={styles.fill}>
                <Words weight="semibold">{title}</Words>
                <Quiet size={14}>{what}</Quiet>
              </View>
              <Icon name="next" size={18} colour={LOOK.third} />
            </Pressable>
          ))}
        </Card>
      ))}
    </Page>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, minWidth: 0 },
  row: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 6 },
  pressed: { opacity: 0.6 },
});

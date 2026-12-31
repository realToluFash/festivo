import { Pressable, StyleSheet, View } from 'react-native';

import { LIFT, LOOK } from './guestAppLook.ts';
import type { InvitationTab } from './guestNav.ts';
import { Icon, Words } from './Parts.tsx';

const TABS = [
  ['invitation', 'card', 'Invitation'],
  ['code', 'code', 'Code'],
  ['messages', 'message', 'Messages'],
] as const;

export function Tabs({
  at,
  code,
  onOpen,
}: {
  at: InvitationTab;
  code: boolean;
  onOpen: (tab: InvitationTab) => void;
}) {
  return (
    <View style={styles.tabs} accessibilityRole="tablist">
      {TABS.filter(([tab]) => code || tab !== 'code').map(([tab, icon, label]) => {
        const colour = tab === at ? LOOK.accent : LOOK.second;

        return (
          <Pressable
            key={tab}
            onPress={() => onOpen(tab)}
            accessibilityRole="tab"
            accessibilityLabel={label}
            accessibilityState={{ selected: tab === at }}
            style={[styles.tab, tab === at && styles.on]}
            testID={`guest-app.tab.${tab}`}
          >
            <Icon name={icon} size={22} colour={colour} />
            <Words size={12} weight="semibold" colour={colour} line={1.2} centred most={1.15}>
              {label}
            </Words>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  tabs: {
    width: '100%',
    maxWidth: 420,
    alignSelf: 'center',
    flexDirection: 'row',
    gap: 4,
    padding: 5,
    borderRadius: 32,
    backgroundColor: LOOK.card,
    boxShadow: LIFT,
  },
  tab: {
    flex: 1,
    minHeight: 54,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    borderRadius: 27,
  },
  on: { backgroundColor: LOOK.tint },
});

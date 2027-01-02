import { StyleSheet, View } from 'react-native';

import { Icon, Quiet, Words } from './Parts.tsx';
import { SoirelyMark } from './SoirelyMark.tsx';

export function WebHead() {
  return (
    <View style={styles.head}>
      <View style={styles.row}>
        <SoirelyMark size={30} />
        <Words size={21} weight="bold">
          Soirely
        </Words>
      </View>
      <View style={styles.row}>
        <Icon name="web" size={18} />
        <Quiet size={15}>English</Quiet>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  head: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
  },
});

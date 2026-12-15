import { StyleSheet, View } from 'react-native';

import { Notice } from '../../components/Notice.tsx';
import { tokens } from '../../theme/tokens.ts';
import { REFUSED_WORDS } from './terms.ts';

/** sc-158263's words over the Terms line once a press that did not accept the Terms in force is refused: attention, not the failure, read out with each refusal. `gap` names the gap of a foot under 12, which the board makes up to 12 under the notice; a wider foot needs none. */
export function TermsRefused({ answer, gap }: { answer: unknown; gap?: 'xs' | 'sm' }) {
  return (
    <View style={gap == null ? null : gap === 'xs' ? styles.overXs : styles.overSm}>
      <Notice tone="attention" mark="!" body={REFUSED_WORDS} answer={answer} />
    </View>
  );
}

const styles = StyleSheet.create({
  overXs: { marginBottom: tokens.spaceLg - tokens.spaceXs },
  overSm: { marginBottom: tokens.spaceLg - tokens.spaceSm },
});

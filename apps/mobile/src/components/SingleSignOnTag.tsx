import { View } from 'react-native';

import type { Status } from '../kit/singleSignOn.ts';
import { tokens } from '../theme/tokens.ts';
import { Glyph } from './Glyph.tsx';
import { GlassTag, ShapeMark, TurningMark } from './Summary.tsx';

const hidden = {
  accessibilityElementsHidden: true,
  importantForAccessibility: 'no-hide-descendants',
} as const;

/** Single sign-on's state as a shape and its word, in glass on Confetti (sc-610). */
export function SingleSignOnTag({ kind, word }: { kind: Status['kind']; word: string }) {
  const ink = tokens.colorInkOnDark;
  const shape =
    kind === 'running' ? (
      <TurningMark side={13} />
    ) : kind === 'failed' || kind === 'lock' ? (
      <View {...hidden}>
        <Glyph name={kind === 'lock' ? 'lock' : 'alert'} size={14} ink={ink} weight={2.4} />
      </View>
    ) : (
      <ShapeMark kind={kind === 'grey' ? 'notyet' : 'yes'} side={13} ink={ink} />
    );

  return <GlassTag word={word} shape={shape} testID="sso.card.tag" />;
}

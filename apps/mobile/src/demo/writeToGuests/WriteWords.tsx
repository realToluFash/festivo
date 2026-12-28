import { StyleSheet } from 'react-native';

import { fieldOfWire } from '../../kit/messageField.ts';
import { tokens } from '../../theme/tokens.ts';
import { Words } from '../overviewStages/StageMarks.tsx';
import { piecesOf, tokenNames } from './WriteField.tsx';
import { useSpeech } from './WriteSpeech.tsx';

/** A message as its writers see it, its tokens standing for what each guest gets in their place. */
export function MessageWords({ wire }: { wire: string }) {
  const { t } = useSpeech();
  const names = tokenNames(t);
  const pieces = piecesOf(fieldOfWire(wire, names), names);

  return (
    <Words size={16} line={1.5} accessible testID="demo.write.bubble.words">
      {pieces.map((piece, at) =>
        piece.token ? (
          <Words
            key={at}
            size={16}
            line={1.5}
            weight="semibold"
            ink={tokens.colorAccentText}
            style={styles.token}
          >
            {`\u2009${piece.text}\u2009`}
          </Words>
        ) : (
          piece.text
        ),
      )}
    </Words>
  );
}

const styles = StyleSheet.create({ token: { backgroundColor: tokens.colorAccentTint } });

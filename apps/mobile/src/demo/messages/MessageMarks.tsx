import { StyleSheet, View } from 'react-native';

import { Text } from '../../components/Text.tsx';
import { tokens } from '../../theme/tokens.ts';
import { piecesOf } from './MessagesSample.ts';
import { say } from './MessagesWords.ts';

export {
  DeliveryMark,
  MessageGlyph,
  type MarkName,
  WhereMark,
} from '../../components/MessageMarks.tsx';

/** A message's words with each token drawn as a Tint chip, named for what it becomes; the words wrap one by one around it. */
export function TokenWords({
  text,
  size,
  ink,
  lineHeight,
  end = false,
}: {
  text: string;
  size: number;
  ink: string;
  lineHeight: number;
  end?: boolean;
}) {
  const pieces = piecesOf(text);
  if (!pieces.some((piece) => piece.token))
    return (
      <Text size={size} weight="medium" style={{ color: ink, lineHeight }}>
        {text}
      </Text>
    );
  const label = pieces.map((piece) => (piece.token ? say.tokenName(piece.text) : piece.text));

  return (
    <View
      style={[styles.flow, end && styles.flowEnd]}
      accessible
      accessibilityLabel={label.join('')}
    >
      {pieces.flatMap((piece, index) =>
        piece.token ? (
          <View key={index} style={[styles.token, { minHeight: lineHeight }]}>
            <Text size={14} weight="semibold" accessible={false} style={styles.tokenWord}>
              {piece.text}
            </Text>
          </View>
        ) : (
          (piece.text.match(/\S+\s*|\s+/gu) ?? []).map((word, at) => (
            <Text
              key={`${index}.${at}`}
              size={size}
              weight="medium"
              accessible={false}
              style={{ color: ink, lineHeight }}
            >
              {word}
            </Text>
          ))
        ),
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  flow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center' },
  flowEnd: { justifyContent: 'flex-end' },
  token: {
    justifyContent: 'center',
    paddingHorizontal: tokens.spaceSm,
    marginHorizontal: 1,
    borderRadius: 7,
    backgroundColor: tokens.colorAccentTint,
  },
  tokenWord: { color: tokens.colorAccentText },
});

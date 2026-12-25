import { useContext, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Row, TextAction } from '../../components/SummaryRows.tsx';
import { TitleCap } from '../../components/Text.tsx';
import { MeasuredWords } from '../../components/Title.tsx';
import { breakableName } from '../../kit/nameBreaks.ts';
import { onePerLine } from '../../kit/seatingListColumns.ts';
import { capUnderTitle } from '../../layout/textSize.ts';
import { tokens } from '../../theme/tokens.ts';
import { Swatch } from './SeatingParts.tsx';
import { SECTION_INSET, SECTION_SWATCH, editBeside } from './seatingRowRoom.ts';

const NAME_SIZE = 16;
const LINE_SIZE = 14;
const EDIT_SIZE = 15;

interface Edit {
  label: string;
  said: string;
  onPress: () => void;
  testID: string;
}

function useWidth(): [number, (width: number) => void] {
  const [width, setWidth] = useState(0);

  return [width, (next) => setWidth((now) => (Math.abs(now - next) <= 1 ? now : next))];
}

/** A section's swatch, name and counts with Edit beside them, and on the line under them once it would split a word of either (sc-209767). */
export function SectionRow({
  name,
  line,
  hex,
  edit,
}: {
  name: string;
  line: string;
  hex: string | null;
  edit?: Edit | undefined;
}) {
  const cap = useContext(TitleCap);
  const [row, setRow] = useWidth();
  const [nameWord, setNameWord] = useWidth();
  const [lineWord, setLineWord] = useWidth();
  const [label, setLabel] = useWidth();
  const lead = <Swatch hex={hex} side={SECTION_SWATCH} />;
  const words = { title: breakableName(name), line: breakableName(line) };

  if (edit == null) return <Row {...words} lead={lead} />;

  const beside = editBeside({ row, word: Math.max(nameWord, lineWord), edit: label });
  const measured = [
    { text: onePerLine([name]), size: NAME_SIZE, weight: 'semibold', onWidth: setNameWord },
    { text: onePerLine([line]), size: LINE_SIZE, weight: 'medium', onWidth: setLineWord },
    {
      text: edit.label,
      size: EDIT_SIZE,
      weight: 'semibold',
      onWidth: setLabel,
    },
  ] as const;
  const action = (
    <View style={beside ? styles.beside : styles.under}>
      <TextAction
        label={edit.label}
        accessibilityLabel={edit.said}
        hit={tokens.sizeHitPhonePrimary}
        onPress={edit.onPress}
        testID={edit.testID}
      />
    </View>
  );

  return (
    <View onLayout={(event) => setRow(event.nativeEvent.layout.width)}>
      {measured.map(({ text, size, weight, onWidth }) => (
        <MeasuredWords
          key={size}
          words={[text]}
          size={size}
          weight={weight}
          maxFontSizeMultiplier={cap == null ? undefined : capUnderTitle(cap, size)}
          onWidth={(_, width) => onWidth(width)}
        />
      ))}
      <Row {...words} lead={lead} trail={beside ? action : undefined} />
      {!beside && action}
    </View>
  );
}

const styles = StyleSheet.create({
  // The taller tap target adds nothing to the row's height.
  beside: { marginVertical: (tokens.sizeHit - tokens.sizeHitPhonePrimary) / 2 },
  under: { marginLeft: SECTION_INSET, marginTop: -tokens.spaceSm },
});

import { countryChoices } from '@soirely/domain';
import { type ComponentProps, type ReactNode, useContext, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { COUNTRY_FIELD } from '../../components/listPickerField.ts';
import { useFocusOnAnswer } from '../../components/Screen.tsx';
import { type TextHandle, TitleCap } from '../../components/Text.tsx';
import { GrownWords, useWholeWords } from '../../components/Title.tsx';
import { currentLocale } from '../../i18n/index.ts';
import { atAccessibilitySizes, CONTROL_TEXT_SIZE, labelStart } from '../../layout/textSize.ts';
import { useWindowDimensions } from '../../layout/useWindowDimensions.ts';
import { Heading as StepHeading, stepTitle, useStepTitleSize } from '../../steps/Lines.tsx';
import { tokens } from '../../theme/tokens.ts';
import { countryNameRoom } from './organisationBarRules.ts';

/** Words of the organisation step's page: from the first accessibility size they wrap between words, and one wider than the line steps them down. */
export function PageWords(props: Omit<ComponentProps<typeof GrownWords>, 'room'>) {
  const [room, setRoom] = useState(0);

  return (
    <View onLayout={(event) => setRoom(event.nativeEvent.layout.width)}>
      <GrownWords {...props} room={room} />
    </View>
  );
}

type HeadingProps = Pick<ComponentProps<typeof StepHeading>, 'title' | 'intro' | 'answer'>;

/** The step's heading. The kit's has no accessibility sizes of its own for a step's title, so from the first of them this one draws under the page's cap. */
export function Heading(props: HeadingProps) {
  const { fontScale } = useWindowDimensions();

  return atAccessibilitySizes(fontScale) ? <GrownHeading {...props} /> : <StepHeading {...props} />;
}

function GrownHeading({ title, intro, answer }: HeadingProps) {
  const { shown, read } = useFocusOnAnswer<TextHandle>(answer);
  const size = useStepTitleSize();

  return (
    <View ref={shown} style={styles.heading}>
      <PageWords
        ref={read}
        size={size}
        weight="bold"
        accessibilityRole="header"
        style={stepTitle(size)}
      >
        {title}
      </PageWords>
      {intro != null && (
        <PageWords size={CONTROL_TEXT_SIZE} style={styles.intro}>
          {intro}
        </PageWords>
      )}
    </View>
  );
}

/** The country picker under a cap its chosen name fits whole at: some names' longest word is wider than a phone's field at the page's cap. */
export function CountryFits({ code, children }: { code: string; children: ReactNode }) {
  const { fontScale } = useWindowDimensions();
  const cap = useContext(TitleCap);
  const [width, setWidth] = useState(0);
  const name = countryChoices(currentLocale()).find((choice) => choice.code === code)?.name ?? code;
  const words = useWholeWords(
    CONTROL_TEXT_SIZE,
    labelStart(CONTROL_TEXT_SIZE, fontScale, cap ?? Infinity),
    [name],
    { room: countryNameRoom(width, COUNTRY_FIELD), breakAfterHyphens: true },
  );

  return (
    <View onLayout={(event) => setWidth(event.nativeEvent.layout.width)}>
      {cap != null && words.measure}
      <TitleCap.Provider value={cap == null ? null : words.drawn}>{children}</TitleCap.Provider>
    </View>
  );
}

const styles = StyleSheet.create({
  heading: { marginTop: tokens.spaceLg, gap: tokens.spaceSm },
  intro: { color: tokens.colorInkSecondary },
});

import { LOCALES } from '@soirely/domain';
import { type ReactNode, type RefObject, useContext, useRef, useState } from 'react';
import { Pressable, StyleSheet, type ViewInstance } from 'react-native';
import { useTranslation } from 'react-i18next';
import Svg, { Circle, Path } from 'react-native-svg';

import { chooseLanguage } from '../accountLanguage.ts';
import { currentLocale } from '../i18n/index.ts';
import { tokens } from '../theme/tokens.ts';
import { OnCover } from './Cover.tsx';
import {
  LANGUAGE_HEADING_ID,
  LanguageSheetBody,
  type LanguageSheetWords,
} from './LanguageSheetBody.tsx';
import { Sheet } from './Sheet.tsx';
import { Text } from './Text.tsx';

export function LanguageChoice({
  renderWithTrigger,
  keepFocusOnTurn,
}: {
  renderWithTrigger?: RenderWithLanguageTrigger | undefined;
  keepFocusOnTurn?: boolean | undefined;
}) {
  const { t } = useTranslation();

  return (
    <LanguagePicker
      current={currentLocale()}
      words={{
        title: t('language.label'),
        line: t('language.follows'),
        done: t('countryPicker.close'),
        nameOf: (code) => t(`languageNames.${code}`),
      }}
      onChoose={(code) => void chooseLanguage(code)}
      renderWithTrigger={renderWithTrigger}
      keepFocusOnTurn={keepFocusOnTurn}
    />
  );
}

export type RenderWithLanguageTrigger = (trigger: ReactNode) => ReactNode;

export function LanguagePicker({
  current,
  words,
  onChoose,
  initiallyOpen = false,
  forceUnder = false,
  renderWithTrigger,
  keepFocusOnTurn = false,
}: {
  current: string;
  words: LanguageSheetWords;
  onChoose: (code: string) => void;
  initiallyOpen?: boolean;
  forceUnder?: boolean;
  renderWithTrigger?: RenderWithLanguageTrigger | undefined;
  keepFocusOnTurn?: boolean | undefined;
}) {
  const [open, setOpen] = useState(initiallyOpen);
  const opener = useRef<ViewInstance>(null);
  const currentName = LOCALES.find((locale) => locale.code === current)?.nativeName ?? current;
  const close = () => setOpen(false);
  const trigger = (
    <LanguageTrigger
      opener={opener}
      label={words.title}
      currentName={currentName}
      onPress={() => setOpen(true)}
    />
  );

  return (
    <>
      {renderWithTrigger == null ? trigger : renderWithTrigger(trigger)}
      <Sheet
        open={open}
        onClose={close}
        scrimLabel={words.done}
        opener={opener}
        turnFocusHeadingId={keepFocusOnTurn ? LANGUAGE_HEADING_ID : undefined}
        headingTakesFocus
        testID="language.sheet"
      >
        <LanguageSheetBody
          words={words}
          current={current}
          forceUnder={forceUnder}
          onClose={close}
          onChoose={(code) => {
            close();
            onChoose(code);
          }}
        />
      </Sheet>
    </>
  );
}

function LanguageTrigger({
  opener,
  label,
  currentName,
  onPress,
}: {
  opener: RefObject<ViewInstance | null>;
  label: string;
  currentName: string;
  onPress: () => void;
}) {
  const onCover = useContext(OnCover);

  return (
    <Pressable
      ref={opener}
      style={[styles.button, onCover && styles.glass]}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityValue={{ text: currentName }}
      testID="language.open"
    >
      <Globe ink={onCover ? tokens.colorInkOnDark : tokens.colorInk} />
      <Text
        size={tokens.typeButton.size}
        weight="medium"
        style={onCover ? styles.onCover : styles.ink}
      >
        {currentName}
      </Text>
      <Chevron ink={onCover ? tokens.colorInkOnDark : tokens.colorInkSecondary} />
    </Pressable>
  );
}

export function Globe({ ink }: { ink: string }) {
  return (
    <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" accessible={false}>
      <Circle cx={12} cy={12} r={9} stroke={ink} strokeWidth={1.75} />
      <Path
        d="M3 12h18M12 3c2.5 2.6 3.75 5.6 3.75 9S14.5 18.4 12 21c-2.5-2.6-3.75-5.6-3.75-9S9.5 5.6 12 3Z"
        stroke={ink}
        strokeWidth={1.75}
        strokeLinejoin="round"
      />
    </Svg>
  );
}

export function Chevron({ ink }: { ink: string }) {
  return (
    <Svg width={14} height={14} viewBox="0 0 24 24" fill="none" accessible={false}>
      <Path
        d="m6 9 6 6 6-6"
        stroke={ink}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: tokens.sizeHit,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceXs,
    paddingHorizontal: tokens.spaceLg,
    borderWidth: 1,
    borderColor: tokens.colorControlBorder,
    borderRadius: tokens.radiusPill,
    backgroundColor: tokens.colorCard,
  },
  glass: { borderColor: tokens.scrimDialog, backgroundColor: tokens.scrimDialog },
  ink: { color: tokens.colorInk },
  onCover: { color: tokens.colorInkOnDark },
});

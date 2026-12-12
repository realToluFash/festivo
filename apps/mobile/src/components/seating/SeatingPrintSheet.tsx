import type { PrintPaper } from '@soirely/domain';
import { countryName } from '@soirely/domain';
import { type RefObject, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View, type ViewInstance } from 'react-native';

import { api } from '../../api.ts';
import {
  PRINT_DOCUMENTS,
  PRINT_FORMATS,
  PRINT_WORDS,
  type PrintDocument,
  type PrintFormat,
  openingPaper,
  printDocument,
  type printRefusal,
} from '../../kit/seatingPrint.ts';
import { type ShareAnchor, writeToShare } from '../../kit/sharedFile.ts';
import { tokens } from '../../theme/tokens.ts';
import { AlertLine } from '../AlertLine.tsx';
import { Glyph } from '../Glyph.tsx';
import { RadioMark } from '../RadioMark.tsx';
import { ReadOut } from '../ReadOut.tsx';
import { Sheet, SheetScrollView, sheetsGone } from '../Sheet.tsx';
import { TextAction, TurningMark } from '../SummaryRows.tsx';
import { Text } from '../Text.tsx';
import { SeatIcon } from './SeatingMarks.tsx';
import { SheetTitle } from './SeatingSheets.tsx';

const PAPERS: readonly PrintPaper[] = ['a4', 'letter'];

/** The iPad's share popover comes from Print, as the design's Done has it (sc-5034). */
function anchorAt(opener: RefObject<ViewInstance | null>): Promise<ShareAnchor | null> {
  return new Promise((resolve) => {
    const print = opener.current;

    if (print == null) resolve(null);
    else print.measureInWindow((x, y, width, height) => resolve({ x, y, width, height }));
  });
}

interface Failed {
  document: PrintDocument;
  format: PrintFormat;
  key: ReturnType<typeof printRefusal>;
}

/** Print on the app (sc-5034): Paper size on the usual size where the organisation is based, then each document, made on the server and opened in the system share sheet. Offline the sheet still opens, says why, and its documents are off; it follows the connection while open. */
export function SeatingPrintSheet({
  open,
  onClose,
  opener,
  eventId,
  eventName,
  organisation,
  offline,
  readOnly,
  onReady,
}: {
  open: boolean;
  onClose: () => void;
  opener: RefObject<ViewInstance | null>;
  eventId: string;
  eventName: string;
  organisation: { name: string; countryCode: string | null };
  offline: boolean;
  readOnly: boolean;
  onReady: (document: string) => void;
}) {
  const { t, i18n } = useTranslation();
  const usual = openingPaper(organisation.countryCode);
  const [paper, setPaper] = useState<PrintPaper>(usual);
  const [preparing, setPreparing] = useState<PrintDocument | null>(null);
  const [failed, setFailed] = useState<Failed | null>(null);
  const shown = useRef(open);

  useEffect(() => {
    shown.current = open;
  }, [open]);

  const name = (document: PrintDocument) => t(PRINT_WORDS[document].name);
  const sizeWord = (size: PrintPaper) =>
    t(size === 'a4' ? 'seatingPrint.a4' : 'seatingPrint.letter');
  const kindWord = (format: PrintFormat) =>
    t(format === 'pdf' ? 'seatingPrint.pdf' : 'seatingPrint.png');

  const make = (document: PrintDocument, format: PrintFormat) =>
    void printDocument(
      { document, format, offline, preparing },
      {
        make: (asked, kind) => api.seatingPrintPdf(eventId, asked, paper, kind),
        write: (bytes, file, type) => writeToShare(bytes, file, type, () => anchorAt(opener)),
        names: { event: eventName, document: name(document) },
        stillOpen: () => shown.current,
        started: (asked) => {
          setFailed(null);
          setPreparing(asked);
        },
        settled: () => setPreparing(null),
        close: onClose,
        gone: sheetsGone,
        ready: () => onReady(name(document)),
        refused: (key) => setFailed({ document, format, key }),
      },
    );

  return (
    <Sheet
      open={open}
      onClose={onClose}
      scrimLabel={t('seatingPrint.close')}
      opener={opener}
      testID="seating.print"
    >
      <SheetScrollView>
        <View style={styles.sheet}>
          <SheetTitle words={t('seatingPrint.print')} onClose={onClose} />
          {offline && (
            <ReadOut words={t('seatingPrint.offline')} style={styles.note}>
              <View style={styles.noteMark}>
                <Glyph name="info" size={15} ink={tokens.colorInkSecondary} weight={2.2} />
              </View>
              <Text
                size={13.5}
                weight="medium"
                style={styles.noteWords}
                testID="seating.print.offline"
              >
                {t('seatingPrint.offline')}
              </Text>
            </ReadOut>
          )}
          {readOnly && (
            <Text size={14} weight="medium" style={styles.secondary}>
              {t('seating.readOnly')}
            </Text>
          )}
          <Text size={13.5} weight="semibold">
            {t('seatingPrint.paperSize')}
          </Text>
          <View style={styles.paper} accessibilityRole="radiogroup">
            {PAPERS.map((size) => (
              <Pressable
                key={size}
                onPress={() => setPaper(size)}
                style={styles.radio}
                accessibilityRole="radio"
                accessibilityState={{ checked: paper === size }}
                accessibilityLabel={sizeWord(size)}
                testID={`seating.paper.${size}`}
              >
                <RadioMark on={paper === size} />
                <Text size={15} weight={paper === size ? 'semibold' : 'medium'} accessible={false}>
                  {sizeWord(size)}
                </Text>
              </Pressable>
            ))}
          </View>
          <Text size={14} weight="medium" style={styles.secondary} testID="seating.paper.usual">
            {t('seatingPrint.usual', {
              size: sizeWord(usual),
              organisation: organisation.name,
              country:
                organisation.countryCode == null
                  ? ''
                  : countryName(organisation.countryCode, i18n.language),
            })}
          </Text>
          {PRINT_DOCUMENTS.map((document) => (
            <View key={document} style={styles.doc}>
              <View style={styles.docRow}>
                <View style={styles.grow}>
                  <Text size={16} weight="semibold">
                    {name(document)}
                  </Text>
                  <Text size={14} weight="medium" style={styles.secondary}>
                    {t(PRINT_WORDS[document].line)}
                  </Text>
                </View>
                {preparing === document ? (
                  <ReadOut
                    words={t('seatingPrint.preparing', { document: name(document) })}
                    style={styles.preparing}
                  >
                    <TurningMark side={15} />
                    <Text size={13.5} weight="semibold" style={[styles.secondary, styles.shrinks]}>
                      {t('seatingPrint.preparing', { document: name(document) })}
                    </Text>
                  </ReadOut>
                ) : (
                  <View style={styles.files}>
                    {PRINT_FORMATS[document].map((format) => (
                      <Pressable
                        key={format}
                        onPress={() => make(document, format)}
                        disabled={offline}
                        style={({ pressed }) => [styles.open, pressed && styles.pressed]}
                        accessibilityRole="button"
                        accessibilityState={{ disabled: offline }}
                        accessibilityLabel={t('seatingPrint.openFile', {
                          document: name(document),
                          kind: kindWord(format),
                        })}
                        testID={`seating.print.${document}.${format}`}
                      >
                        <Text
                          size={14}
                          weight="semibold"
                          accessible={false}
                          style={offline ? styles.off : undefined}
                        >
                          {kindWord(format)}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                )}
              </View>
              {failed?.document === document && (
                <View testID={`seating.print.${document}.failed`}>
                  <AlertLine text={t(failed.key, { document: name(document) })} small />
                  <TextAction
                    label={t('seatingPrint.tryAgain')}
                    off={offline}
                    onPress={() => make(document, failed.format)}
                    testID="seating.print.tryAgain"
                  />
                </View>
              )}
            </View>
          ))}
        </View>
      </SheetScrollView>
    </Sheet>
  );
}

/** Print beside the summary on a phone, and over the room on a tablet; it stays on offline, where its sheet says why (Decided, 10 Dec 2026). */
export function PrintButton({
  onPress,
  raised,
  opener,
}: {
  onPress: () => void;
  raised: boolean;
  opener: RefObject<ViewInstance | null>;
}) {
  const { t } = useTranslation();

  if (!raised)
    return (
      <View ref={opener} collapsable={false}>
        <TextAction label={t('seatingPrint.print')} onPress={onPress} testID="seating.print.open" />
      </View>
    );

  return (
    <Pressable
      ref={opener}
      onPress={onPress}
      style={({ pressed }) => [styles.raised, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={t('seatingPrint.print')}
      testID="seating.print.open"
    >
      <SeatIcon name="print" size={17} ink={tokens.colorInk} />
      <Text size={14} weight="semibold" accessible={false}>
        {t('seatingPrint.print')}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  shrinks: { flexShrink: 1 },
  secondary: { color: tokens.colorInkSecondary },
  off: { color: tokens.colorInkTertiary },
  pressed: { opacity: tokens.opacityPressed },
  sheet: {
    gap: tokens.spaceSm,
    paddingHorizontal: tokens.spaceXxl,
    paddingTop: tokens.spaceXl,
    paddingBottom: tokens.space3xl,
  },
  note: { flexDirection: 'row', alignItems: 'flex-start', gap: tokens.spaceSm },
  noteMark: { paddingTop: 2 },
  noteWords: { flex: 1, minWidth: 0, lineHeight: 13.5 * 1.4 },
  paper: { flexDirection: 'row', flexWrap: 'wrap', columnGap: tokens.space3xl },
  radio: {
    minHeight: tokens.sizeHit,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceMd,
  },
  doc: {
    borderTopWidth: 1,
    borderTopColor: tokens.colorBorder,
    paddingVertical: tokens.spaceSm,
    gap: tokens.spaceXxs,
  },
  docRow: {
    minHeight: tokens.sizeHit,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceMd,
  },
  preparing: { flexDirection: 'row', alignItems: 'center', gap: 7, flexShrink: 1 },
  files: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'flex-end',
    gap: tokens.spaceSm,
    flexShrink: 1,
  },
  open: {
    minHeight: tokens.sizeHit,
    paddingHorizontal: 14,
    borderRadius: 22,
    backgroundColor: tokens.colorInset,
    justifyContent: 'center',
  },
  raised: {
    minHeight: tokens.sizeHit,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingLeft: tokens.spaceLg,
    paddingRight: 14,
    borderRadius: 22,
    backgroundColor: tokens.colorCard,
    ...tokens.elevationNative.card.ios,
    elevation: 1,
  },
});

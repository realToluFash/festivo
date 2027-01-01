import { StyleSheet, View } from 'react-native';

import { HeardAsOne } from '../../components/HeardAsOne.tsx';
import type { FacedPlate, StationTray } from '../../kit/kitchenStation.ts';
import { type PrintRecord, failedAt, printedAt } from '../../kit/passPrinting.ts';
import { tokens } from '../../theme/tokens.ts';
import { AllergyChip } from '../guestList/GuestListParts.tsx';
import {
  AtFirstLine,
  Mark,
  PillWords,
  Words,
  useMarkSize,
  useStacked,
} from '../overviewStages/StageMarks.tsx';
import { BOARD, jewelFill } from '../overviewStages/overviewStagesTokens.ts';
import { Beside, Card, Hair, INK2, VIOLET } from '../serviceNext/NextKit.tsx';
import { hourOf } from '../serviceNext/nextWords.ts';
import { Wording } from '../WholeLine.tsx';
import { useSpeech } from '../writeToGuests/WriteSpeech.tsx';
import { Guarded } from './HeldList.tsx';
import { KeptRoom } from './KeptRoom.tsx';
import { Chip, StatePill, TintPress, useIPad } from './StationKit.tsx';
import {
  type First,
  dishName,
  firstOf,
  hereLine,
  itemWord,
  plateFlags,
  seatName,
  storyWords,
  traySaid,
} from './stationWords.ts';

const FIRST_WASH = tokens.colorBrokenTint;
const FIRST_INK = '#A3241A';
const FIRST_RULE = '#A3241A40';

export const partOfTray = (tray: string) => tray;

/** A tray that is here, its plates by their place in front of whoever dishes. */
export function FacedTray({
  tray,
  faced,
  arrivedFirst,
  pass,
  record,
  onPrint,
}: {
  tray: StationTray;
  faced: readonly FacedPlate[];
  arrivedFirst: boolean;
  pass: boolean;
  record: PrintRecord;
  onPrint: () => void;
}) {
  const speech = useSpeech();
  const { t } = speech;
  const big = useIPad();
  const printed = printedAt(record, tray.id);
  const failed = failedAt(record, tray.id);
  const note =
    printed != null
      ? t('station.print.printed', { time: hourOf(printed) })
      : failed == null
        ? null
        : t('station.print.failed', { time: hourOf(failed) });

  return (
    <Guarded name={partOfTray(tray.id)} changes={`${printed}|${failed}`}>
      <Card style={[styles.card, pass && styles.cardPass]} testID={`station.${tray.id}`}>
        <HeardAsOne
          said={traySaid(speech, { tray, faced }, { arrivedFirst, note: pass ? note : null })}
        >
          <View style={styles.names}>
            {tray.station != null && (
              <Words size={13} weight="bold" ink={VIOLET}>
                {tray.station}
              </Words>
            )}
            <Wording size={big ? 34 : 28} line={1.2} weight="bold" tracking={-0.02}>
              {tray.table}
            </Wording>
            <Words size={big ? 19 : 17} line={1.35} ink={INK2} figures>
              {hereLine(speech, tray)}
            </Words>
          </View>
          {(arrivedFirst || tray.paused || tray.flagged > 0) && (
            <View style={[styles.chips, styles.chipsUnder]}>
              {arrivedFirst && (
                <Chip
                  word={t('station.arrivedFirst').replace(/\.$/, '')}
                  glyph="arrow"
                  jewel="violet"
                />
              )}
              {tray.paused && <Chip word={t('station.paused')} glyph="pause" jewel="slate" />}
              {tray.flagged > 0 && (
                <Chip
                  word={t('station.flagged', { count: tray.flagged })}
                  glyph="flag"
                  jewel="ruby"
                />
              )}
            </View>
          )}
          <DishFirst lines={firstOf(faced)} />
          <View style={styles.plates}>
            {faced.map((plate, index) => (
              <View key={plate.plateId}>
                {index > 0 && <Hair />}
                <Plate plate={plate} />
              </View>
            ))}
          </View>
        </HeardAsOne>
        {pass && (
          <View style={styles.foot}>
            <View style={styles.grow}>
              {printed != null ? (
                <Printed words={note ?? ''} />
              ) : (
                failed != null && <PrintFailed words={note ?? ''} />
              )}
            </View>
            <TintPress
              label={t('station.print.print')}
              says={t('station.print.printSaid', { table: tray.table })}
              glyph="printer"
              tall={40}
              lands={`print.${tray.id}`}
              onPress={onPrint}
              testID={`station.print.${tray.id}`}
            />
          </View>
        )}
      </Card>
    </Guarded>
  );
}

/** What goes first, with clean tools. */
function DishFirst({ lines }: { lines: readonly First[] }) {
  const speech = useSpeech();
  const { t } = speech;
  const words = storyWords(speech);
  const big = useIPad();
  const mark = useMarkSize(17);
  const said = lines
    .map(({ plate, items }) => [plate.plateId, ...items.map((item) => item.key)].join())
    .join('|');

  return (
    <KeptRoom as={said} style={lines.length > 0 && styles.room}>
      {lines.length > 0 && (
        <View style={styles.first} testID="station.dishFirst">
          <View style={styles.firstHead}>
            <AtFirstLine on words={big ? 17 : 15} mark={mark}>
              <Mark name="warn" size={mark} ink={FIRST_INK} weight={2.4} />
            </AtFirstLine>
            <Words size={big ? 17 : 15} weight="bold" ink={FIRST_INK} style={styles.grow}>
              {t('station.dishFirst')}
            </Words>
          </View>
          {lines.map(({ plate, items }, index) => (
            <View key={plate.plateId} style={[styles.firstPlate, index > 0 && styles.firstNext]}>
              <View style={styles.firstWho}>
                <Words size={big ? 17 : 15} weight="semibold" figures style={styles.shrink}>
                  {`${words.position(plate.position)} · ${seatName(speech, plate)}`}
                </Words>
                {plateFlags(speech, plate).map((flag) => (
                  <AllergyChip key={flag} word={flag} />
                ))}
              </View>
              <Words size={big ? 18 : 16} line={1.25} weight="bold">
                {items.map((item) => dishName(speech, item)).join(', ')}
              </Words>
            </View>
          ))}
        </View>
      )}
    </KeptRoom>
  );
}

function Plate({ plate }: { plate: FacedPlate }) {
  const speech = useSpeech();
  const { t } = speech;
  const big = useIPad();
  const disc = useMarkSize(30);
  const flags = plateFlags(speech, plate);

  return (
    <View style={styles.plate}>
      <Beside words={big ? 19 : 17} mark={disc}>
        <View style={[styles.disc, { width: disc, height: disc, borderRadius: disc / 2 }]}>
          <Words size={14} line={1} weight="bold" figures>
            {String(plate.position)}
          </Words>
        </View>
      </Beside>
      <View style={[styles.grow, styles.plateWords]}>
        <Words size={big ? 19 : 17} weight="semibold" ink={INK2} figures>
          {[seatName(speech, plate), plate.variant].filter((one) => one != null).join(' · ')}
        </Words>
        {flags.length > 0 && (
          <View style={[styles.chips, styles.flags]}>
            {flags.map((flag) => (
              <AllergyChip key={flag} word={flag} />
            ))}
          </View>
        )}
        {plate.markThis && (
          <Words size={14} line={1.35} weight="bold">
            {t('station.markThisPlate')}
          </Words>
        )}
        {plate.items.length === 0 ? (
          <Words size={big ? 19 : 17} line={1.35} ink={INK2}>
            {t('station.nothingFromHere')}
          </Words>
        ) : (
          plate.items.map((item) => <Item key={item.key} item={item} />)
        )}
      </View>
    </View>
  );
}

function Item({ item }: { item: FacedPlate['items'][number] }) {
  const speech = useSpeech();
  const stacked = useStacked();
  const word = itemWord(speech, item);

  return (
    <View style={[styles.item, stacked && styles.itemStacked]}>
      <Wording
        size={useIPad() ? 24 : 20}
        line={1.25}
        weight="bold"
        tracking={-0.01}
        style={!stacked && styles.grow}
      >
        {dishName(speech, item)}
      </Wording>
      {word != null &&
        (item.mark === 'on' ? (
          <Chip word={word} glyph="tick" jewel="emerald" tall={26} />
        ) : (
          <StatePill
            word={word}
            glyph={
              item.mark === 'notOn'
                ? 'missed'
                : item.mark == null && item.runOut
                  ? 'missed'
                  : 'clock'
            }
            look={item.mark == null && item.runOut ? 'ruby' : 'quiet'}
          />
        ))}
    </View>
  );
}

function Printed({ words }: { words: string }) {
  const mark = useMarkSize(16);

  return (
    <View style={styles.printed} importantForAccessibility="no-hide-descendants">
      <Beside words={14} mark={mark}>
        <Mark name="printer" size={mark} ink={INK2} weight={2.2} />
      </Beside>
      <Words size={14} ink={INK2} figures style={styles.shrink}>
        {words}
      </Words>
    </View>
  );
}

function PrintFailed({ words }: { words: string }) {
  const mark = useMarkSize(14);

  return (
    <View
      style={[styles.failed, jewelFill('ruby')]}
      importantForAccessibility="no-hide-descendants"
    >
      <Beside words={13} line={1.25} mark={mark}>
        <Mark name="warn" size={mark} ink={tokens.colorInkOnDark} weight={2.4} />
      </Beside>
      <PillWords
        size={13}
        line={1.25}
        weight="semibold"
        ink={tokens.colorInkOnDark}
        figures
        style={styles.shrink}
      >
        {words}
      </PillWords>
    </View>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  shrink: { flexShrink: 1, minWidth: 0 },
  card: { paddingTop: 16, paddingBottom: 4 },
  cardPass: { paddingBottom: 14 },
  names: { gap: 2 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chipsUnder: { paddingTop: 8 },
  flags: { paddingTop: 2 },
  room: { paddingTop: 10 },
  first: {
    gap: 8,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 14,
    backgroundColor: FIRST_WASH,
  },
  firstHead: { flexDirection: 'row', alignItems: 'flex-start', gap: 7 },
  firstPlate: { gap: 5 },
  firstNext: { paddingTop: 8, borderTopWidth: 1, borderTopColor: FIRST_RULE },
  firstWho: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
  plates: { paddingTop: 8 },
  plate: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, paddingVertical: 12 },
  plateWords: { gap: 4 },
  disc: {
    flexShrink: 0,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: tokens.colorNeutralFill,
  },
  item: { minHeight: 36, flexDirection: 'row', alignItems: 'center', gap: 8 },
  itemStacked: { flexDirection: 'column', alignItems: 'flex-start', gap: 4 },
  foot: {
    minHeight: 51,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: BOARD.colorHairline,
  },
  printed: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  failed: {
    alignSelf: 'flex-start',
    maxWidth: '100%',
    minHeight: 28,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingVertical: 3,
    paddingLeft: 8,
    paddingRight: 10,
    borderRadius: 14,
  },
});

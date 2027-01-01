import type { Ref } from 'react';
import { Pressable, StyleSheet, View, type ViewInstance } from 'react-native';
import { useTranslation } from 'react-i18next';

import {
  type CardStep,
  type PhaseMark,
  type Shown,
  type StepAction,
  cardStep,
  cardTags,
  dayTiles,
  rowLine,
} from '../kit/eventsList.ts';
import { scrimFor } from '../kit/scrim.ts';
import { useLayout } from '../layout/useLayout.ts';
import { tokens } from '../theme/tokens.ts';
import { Confetti, type Piece } from './Cover.tsx';
import { EventMesh, eventColour } from './EventMesh.tsx';
import { Glyph } from './Glyph.tsx';
import { Fill, PhotoFill, hidden } from './EventThumb.tsx';
import { heardOnly } from './heardOnly.ts';
import { CardSays, GlassTag, OnCard, StepButton, SummaryCard } from './Summary.tsx';
import { Text, type TextHandle } from './Text.tsx';
import type { CoverLayout } from './TodayCover.tsx';

type Layout = CoverLayout;

function useCardLayout(): Layout {
  const { kind } = useLayout();

  return kind === 'phone' ? 'phone' : kind === 'tabletPortrait' ? 'portrait' : 'landscape';
}

/** The pieces as each layout's board places them, in points from the card's top right, by share of a box that wide and 200 tall. */
function pieces(width: number, placed: readonly Piece[]) {
  return {
    width,
    pieces: placed.map(([x, y, shape, size, turn, tone]): Piece => [
      x / width,
      y / 200,
      shape,
      size,
      turn,
      tone,
    ]),
  };
}

const PIECES: Record<Layout, { width: number; pieces: readonly Piece[] }> = {
  phone: pieces(350, [
    [236, 8, 'half', 22, -18, 'sun'],
    [290, 16, 'bar', 26, 24, 'white'],
    [336, 30, 'half', 14, 200, 'rose'],
    [282, 108, 'half', 20, 32, 'rose'],
    [322, 122, 'bar', 24, -40, 'sun'],
    [340, 104, 'bar', 14, -60, 'white'],
  ]),
  portrait: pieces(770, [
    [420, 24, 'half', 30, -18, 'sun'],
    [500, 128, 'bar', 34, 24, 'white'],
    [560, 34, 'half', 18, 200, 'rose'],
    [620, 104, 'half', 28, 32, 'rose'],
    [680, 26, 'bar', 30, -40, 'sun'],
    [440, 150, 'half', 16, 150, 'rose'],
    [740, 142, 'bar', 22, 62, 'white'],
    [600, 160, 'bar', 18, -30, 'sun'],
    [380, 70, 'bar', 20, 62, 'white'],
  ]),
  landscape: pieces(512, [
    [330, 16, 'half', 24, -18, 'sun'],
    [420, 30, 'bar', 28, 24, 'white'],
    [486, 92, 'half', 16, 200, 'rose'],
    [396, 118, 'half', 22, 32, 'rose'],
    [466, 150, 'bar', 22, -40, 'sun'],
    [300, 150, 'bar', 16, 62, 'white'],
  ]),
};

export function CardPieces() {
  const placed = PIECES[useCardLayout()];

  return (
    <View style={[styles.pieces, { width: placed.width }]} {...hidden}>
      <Confetti pieces={placed.pieces} />
    </View>
  );
}

/** Under the card's words: the cover or the colour, a scrim measured so white keeps 4.5:1, and Confetti on the colour. */
export function CardBackdrop({ event }: { event: Shown }) {
  const scrim = scrimFor(eventColour(event), event.photo != null, tokens.colorInk);
  const id = `scrim-${event.id}`;

  return (
    <>
      {event.photo === 'standIn' ? (
        <>
          <PhotoFill id={`photo-${event.id}`} />
          <View style={styles.photoMark} {...hidden}>
            <Glyph name="photo" size={64} ink={tokens.colorInkOnDark} weight={1.6} />
          </View>
        </>
      ) : (
        <EventMesh event={{ mesh: event.mesh, photo: event.photo }} />
      )}
      <Fill
        id={id}
        down
        stops={[
          { at: '0', colour: scrim.ink, opacity: scrim.top },
          { at: '0.45', colour: scrim.ink, opacity: scrim.middle },
          { at: '1', colour: scrim.ink, opacity: scrim.foot },
        ]}
      />
      {event.photo == null && <CardPieces />}
    </>
  );
}

export function PhaseShape({ mark }: { mark: PhaseMark }) {
  switch (mark) {
    case 'draft':
      return <View style={styles.draftRing} {...hidden} />;
    case 'live':
      return <View style={styles.dot} {...hidden} />;
    case 'now':
      return (
        <View style={styles.dotBox} {...hidden}>
          <View style={styles.halo} />
          <View style={[StyleSheet.absoluteFill, styles.dot]} />
        </View>
      );
    case 'paused':
      return (
        <View style={styles.bars} {...hidden}>
          <View style={styles.bar} />
          <View style={styles.bar} />
        </View>
      );
    case 'finished':
      return <Glyph name="tick" size={14} ink={tokens.colorInkOnDark} weight={2.8} />;
    case 'calledOff':
      return <Glyph name="x" size={14} ink={tokens.colorInkOnDark} weight={2.8} />;
  }
}

function DayTiles({ event, now, locale }: { event: Shown; now: Date; locale: string }) {
  const { t } = useTranslation();
  const tiles = dayTiles(event, now, locale);
  const today = t('todayScreen.today');

  if (tiles == null) return null;

  return (
    <View style={styles.tiles} pointerEvents="none" accessibilityRole="list">
      {tiles.map((tile) =>
        tile.kind === 'gap' ? (
          <View
            key={tile.key}
            style={[styles.tile, styles.tileGap]}
            {...heardOnly()}
            accessibilityLabel={t('eventsScreen.moreDays', { count: tile.hidden })}
          >
            <View style={[StyleSheet.absoluteFill, styles.tileGlass]} />
            <Text size={20} weight="bold" accessible={false} style={[styles.tileDay, styles.white]}>
              {tile.more}
            </Text>
          </View>
        ) : (
          <View
            key={tile.key}
            style={[styles.tile, tile.today && styles.tileToday]}
            {...heardOnly()}
            accessibilityLabel={
              tile.today ? `${today}, ${tile.day}` : `${tile.weekday} ${tile.day}`
            }
          >
            {!tile.today && <View style={[StyleSheet.absoluteFill, styles.tileGlass]} />}
            <Text
              size={12}
              weight="bold"
              accessible={false}
              style={[styles.tileWeekday, tile.today ? styles.accent : styles.white]}
            >
              {tile.today ? today : tile.weekday}
            </Text>
            <Text
              size={20}
              weight="bold"
              accessible={false}
              style={[styles.tileDay, tile.today ? styles.accent : styles.white]}
            >
              {tile.day}
            </Text>
          </View>
        ),
      )}
    </View>
  );
}

function CardFoot({
  step,
  takes,
  onStep,
  stepRef,
  sending,
  unseen = false,
  testID,
}: {
  step: CardStep;
  takes: (action: StepAction) => boolean;
  onStep: (step: Extract<CardStep, { kind: 'button' }>) => void;
  stepRef: Ref<ViewInstance> | undefined;
  sending: string | null;
  unseen?: boolean;
  testID: string;
}) {
  const { t } = useTranslation();

  if (step.kind === 'none')
    return (
      <View style={[styles.foot, styles.unseen]} pointerEvents="none" {...UNSEEN}>
        <CardFoot
          step={step.keeps}
          takes={takes}
          onStep={() => undefined}
          stepRef={undefined}
          sending={null}
          unseen
          testID={`${testID}.unseen`}
        />
      </View>
    );

  if (step.kind === 'next')
    return (
      <View
        style={styles.foot}
        pointerEvents="none"
        {...heardOnly()}
        accessibilityLabel={[
          ...(step.you ? [t('timeline.owner_you')] : []),
          ...(step.overdue ? [t('timeline.overdue')] : []),
          step.title,
          step.when,
        ].join('. ')}
      >
        {step.you && (
          <View style={styles.tags}>
            <GlassTag
              word={t('timeline.owner_you')}
              shape={<Glyph name="user" size={13} ink={tokens.colorInkOnDark} weight={2.4} />}
            />
            {step.overdue && (
              <GlassTag
                word={t('timeline.overdue')}
                shape={<Glyph name="alert" size={13} ink={tokens.colorInkOnDark} weight={2.4} />}
              />
            )}
          </View>
        )}
        <Text size={15.5} weight="bold" accessible={false} style={[styles.white, styles.next]}>
          {step.title}
        </Text>
        <OnCard text={step.when} />
      </View>
    );

  return (
    // Flattened, the foot leaves its button beside the name, and Android's Tab takes the narrower of the two first (sc-223541).
    <View style={styles.foot} pointerEvents="box-none" collapsable={false}>
      <View pointerEvents="none">
        <OnCard text={step.line} />
      </View>
      {takes(step.action) && (
        <StepButton
          ref={stepRef}
          label={step.label}
          busyLabel={sending}
          busy={sending != null}
          onPress={() => onStep(step)}
          unseen={unseen}
          testID={`${testID}.step`}
        />
      )}
    </View>
  );
}

/** The cover summary card, the list's and the page's: phase and how soon on glass, the name, its days and place, a tile a day, one step. */
export function EventCard({
  event,
  now,
  locale,
  wide,
  height = 200,
  onOpen,
  takes,
  onStep,
  guests = null,
  stepRef,
  nameRef,
  sending = null,
  phaseTestID,
  testID,
  openTestID = `${testID}.open`,
}: {
  event: Shown;
  now: Date;
  locale: string;
  wide: boolean;
  height?: number;
  /** On Events, the guests it counts (sc-3786): "96 coming · 25 haven't replied". */
  guests?: string | null;
  /** On the list the card opens the event, its name the link. */
  onOpen?: () => void;
  /** Whether the viewer's role can take the step: one it cannot keeps the step's line and loses the button. */
  takes: (action: StepAction) => boolean;
  onStep: (step: Extract<CardStep, { kind: 'button' }>) => void;
  /** Where focus goes back to when a sheet the step opened closes. */
  stepRef?: Ref<ViewInstance> | undefined;
  /** The name, where it is the page's heading and takes screen reader focus. */
  nameRef?: Ref<TextHandle> | undefined;
  /** While the step is under way, what its button says instead; it is held until then. */
  sending?: string | null;
  /** On the page, the phase tag's id is this followed by the phase. */
  phaseTestID?: string | undefined;
  testID: string;
  openTestID?: string;
}) {
  const { t } = useTranslation();
  const name = <CardSays ref={nameRef} text={event.name} heading={onOpen == null} />;
  const step = cardStep(event, now, locale, t, takes);

  return (
    <SummaryCard
      size={wide ? 'wide' : 'page'}
      height={height}
      backdrop={<CardBackdrop event={event} />}
      testID={testID}
    >
      {onOpen != null && (
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onOpen}
          accessible={false}
          focusable={false}
          importantForAccessibility="no"
        />
      )}
      <View style={styles.tags} pointerEvents="none">
        {cardTags(event, now, t).map((tag) => (
          <GlassTag
            key={tag.word}
            word={tag.word}
            shape={tag.mark == null ? undefined : <PhaseShape mark={tag.mark} />}
            testID={
              tag.mark == null || phaseTestID == null ? undefined : `${phaseTestID}.${event.phase}`
            }
          />
        ))}
      </View>
      {onOpen == null ? (
        name
      ) : (
        <Pressable
          onPress={onOpen}
          accessibilityRole="link"
          accessibilityLabel={event.name}
          testID={openTestID}
        >
          {name}
        </Pressable>
      )}
      <View pointerEvents="none">
        <OnCard text={rowLine(event, now, locale, t, false)} />
        {guests != null && <OnCard text={guests} />}
      </View>
      <DayTiles event={event} now={now} locale={locale} />
      {step != null && (
        <CardFoot
          step={step}
          takes={takes}
          onStep={onStep}
          stepRef={stepRef}
          sending={sending}
          testID={testID}
        />
      )}
    </SummaryCard>
  );
}

const UNSEEN = {
  accessibilityElementsHidden: true,
  importantForAccessibility: 'no-hide-descendants',
} as const;

const styles = StyleSheet.create({
  white: { color: tokens.colorInkOnDark },
  unseen: { opacity: 0 },
  accent: { color: tokens.colorAccent },
  photoMark: { position: 'absolute', right: 22, top: 18, opacity: 0.5 },
  pieces: { position: 'absolute', top: 0, right: 0, height: 200 },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: tokens.spaceSm },
  dot: { width: 9, height: 9, borderRadius: 4.5, backgroundColor: tokens.colorInkOnDark },
  dotBox: { width: 9, height: 9 },
  halo: {
    position: 'absolute',
    top: -3,
    left: -3,
    width: 15,
    height: 15,
    borderRadius: 7.5,
    backgroundColor: tokens.colorBroken,
    opacity: 0.22,
  },
  draftRing: {
    width: 10,
    height: 10,
    borderRadius: 5,
    borderWidth: 2,
    borderStyle: 'dashed',
    borderColor: tokens.colorInkOnDark,
  },
  bars: { flexDirection: 'row', gap: tokens.spaceHair },
  bar: { width: 3, height: 10, borderRadius: 1, backgroundColor: tokens.colorInkOnDark },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: tokens.spaceSm },
  tile: {
    width: 58,
    height: 58,
    borderRadius: tokens.spaceXl,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    gap: tokens.spaceHair,
  },
  tileGlass: { backgroundColor: tokens.colorInkOnDark, opacity: 0.22 },
  tileToday: {
    width: 'auto',
    minWidth: 58,
    paddingHorizontal: tokens.spaceSm,
    backgroundColor: tokens.colorCard,
  },
  tileGap: { width: 'auto', minWidth: 40, paddingHorizontal: tokens.spaceSm },
  tileWeekday: { textTransform: 'uppercase', letterSpacing: 12 * 0.04 },
  tileDay: { lineHeight: 20, letterSpacing: 20 * -0.02, fontVariant: ['tabular-nums'] },
  foot: { marginTop: 'auto', gap: tokens.spaceSm },
  next: { lineHeight: Math.round(15.5 * 1.35) },
});

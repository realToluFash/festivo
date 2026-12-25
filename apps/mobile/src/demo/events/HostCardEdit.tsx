import { visibleLength } from '@soirely/domain';
import { useRef, useState } from 'react';
import { StyleSheet, View, type ViewInstance } from 'react-native';
import Svg, { Path, Rect, Text as SvgText } from 'react-native-svg';

import {
  CoverPhotoFields,
  CoverPreview,
  CoverUpload,
  EditShell,
  type Position,
  useEditTitle,
} from '../../components/EventEdits.tsx';
import { EventNotice } from '../../components/EventNotice.tsx';
import { PhotoFill } from '../../components/EventThumb.tsx';
import { Glyph } from '../../components/Glyph.tsx';
import { moveFocusBack, moveKeysBack } from '../../components/screenReaderFocus.ts';
import { TextAction } from '../../components/Summary.tsx';
import { useLayout } from '../../layout/useLayout.ts';
import { tokens } from '../../theme/tokens.ts';
import type { EditProps } from './EventEdits.tsx';
import { W, say } from './EventsWords.ts';
import { type HostCard, HOST_CARD_WORDS as C, cardDetails, cardIsStale } from './HostCard.ts';

const DESCRIBE_MOST = 250;
const POSITIONS: readonly Position[] = ['top', 'middle', 'bottom'];

const WIDTH = 500;
const HEIGHT = 700;
const FRAME = (WIDTH * 9) / 16;
const LEAF =
  'M60 118c44-6 74-30 88-66 4 40-28 82-88 66ZM440 118c-44-6-74-30-88-66-4 40 28 82 88 66Z';
const LINES = [
  { y: 176, size: 14, words: 'TOGETHER WITH THEIR FAMILIES' },
  { y: 258, size: 72, words: 'Adaeze' },
  { y: 304, size: 26, words: 'and' },
  { y: 366, size: 72, words: 'Tunde' },
  { y: 416, size: 14, words: 'INVITE YOU TO THEIR WEDDING' },
  { y: 470, size: 21, words: 'Thursday, November 5, 2026' },
  { y: 562, size: 14, words: 'REPLIES TO FOLAKE' },
  { y: 592, size: 21, words: '020 7946 0123' },
];
const startLine = (time: string) => ({
  y: 502,
  size: 21,
  words: `${time} · The Ashcombe Rooms, London`,
});

/** The sample card, 5 × 7 and drawn rather than photographed, as the 16:9 frame crops it. */
function CardArt({ position, earlier }: { position: Position; earlier: boolean }) {
  const top = ((HEIGHT - FRAME) * POSITIONS.indexOf(position)) / 2;

  return (
    <Svg
      style={StyleSheet.absoluteFill}
      viewBox={`0 ${top} ${WIDTH} ${FRAME}`}
      preserveAspectRatio="xMidYMid slice"
    >
      <Rect width={WIDTH} height={HEIGHT} fill={tokens.colorAttentionWash} />
      <Rect
        x={22}
        y={22}
        width={456}
        height={656}
        rx={10}
        fill="none"
        stroke={tokens.optionAmber}
        strokeWidth={3}
      />
      <Path d={LEAF} fill={tokens.optionGreen} />
      {[...LINES, startLine(earlier ? '16:00' : '18:00')].map(({ y, size, words }) => (
        <SvgText
          key={words}
          x={WIDTH / 2}
          y={y}
          fontSize={size}
          fontWeight={size === 72 ? '700' : '500'}
          fill={tokens.colorInk}
          textAnchor="middle"
        >
          {words}
        </SvgText>
      ))}
    </Svg>
  );
}

type Picture = Pick<HostCard, 'whole' | 'earlier'>;

export function WholeCoverPreview({
  card,
  position,
  meshKey,
  id,
}: {
  card: Picture | null;
  position: Position;
  meshKey: string;
  id: string;
}) {
  return (
    <CoverPreview
      photo={
        card == null ? null : card.whole ? (
          <CardArt position={position} earlier={card.earlier} />
        ) : (
          <>
            <PhotoFill id={id} />
            <Glyph name="photo" size={56} ink={tokens.colorInkOnDark} weight={1.6} />
          </>
        )
      }
      meshKey={meshKey}
    />
  );
}

interface WholeDraft {
  position: Position;
  description: string;
  guests: boolean;
}

/** Under the Cover row until the host replaces the card or stops showing it. */
export function StaleRow() {
  return <EventNotice tone="attention" words={C.staleRow} />;
}

const CHOSEN: WholeDraft = { position: 'middle', description: '', guests: false };

/** sc-203585's Cover: whether guests can open the picture whole, and a warning once it may be out of date. */
export function WholeCoverEdit(edit: EditProps) {
  const { event, start } = edit;
  const saved = event.card ?? null;
  const title = useEditTitle();
  const [picture, setPicture] = useState<Picture | null>(saved);
  const [chosen, setChosen] = useState(false);
  const [draft, setDraft] = useState<WholeDraft>(() => ({
    ...CHOSEN,
    ...(saved == null
      ? {}
      : { position: saved.position, description: saved.description, guests: saved.guests }),
    ...(start === 'wholeSaveRefused' ? { guests: true } : {}),
  }));
  const [refused, setRefused] = useState(start === 'wholePickRefused');
  const [failed, setFailed] = useState(start === 'wholeSaveRefused');
  const [told, setTold] = useState<string | null>(null);
  const switchRef = useRef<ViewInstance>(null);
  const changeRef = useRef<ViewInstance>(null);
  const takeFocus = useLayout().kind === 'phone' ? moveFocusBack : moveKeysBack;

  const changed =
    chosen ||
    (picture == null) !== (saved == null) ||
    (saved != null &&
      (draft.position !== saved.position ||
        draft.description !== saved.description ||
        draft.guests !== saved.guests));
  const stale =
    picture != null &&
    !chosen &&
    cardIsStale({ guests: draft.guests, against: saved?.against ?? null }, event);

  function redraft(next: Partial<WholeDraft>): void {
    setDraft((was) => ({ ...was, ...next }));
    setFailed(false);
  }

  function pick(): void {
    setPicture({ whole: true, earlier: false });
    setChosen(true);
    setDraft(CHOSEN);
    setRefused(false);
    setTold(say.ownDesign(W.choosingPhoto));
  }

  function save(): void {
    if (picture == null) return edit.onSaved({ ...event, photo: false, card: null });
    const against =
      chosen || (saved?.against == null && draft.guests)
        ? cardDetails(event)
        : (saved?.against ?? null);

    edit.onSaved({
      ...event,
      photo: true,
      card: {
        ...draft,
        description: draft.description.trim(),
        whole: picture.whole,
        earlier: picture.earlier,
        against,
      },
    });
  }

  return (
    <EditShell
      open={edit.open}
      title={title('cover')}
      testID="event.edit.cover"
      opener={edit.opener}
      {...(picture != null && saved == null ? { verb: W.useThisPhoto } : {})}
      changed={changed}
      onSave={save}
      onClose={edit.onClose}
      asking={null}
      elsewhere={null}
      ask={null}
      over={null}
      toast={told == null ? null : { words: told, onClose: () => setTold(null) }}
      failed={failed ? C.notSaved : null}
    >
      {stale && (
        <EventNotice
          tone="attention"
          words={C.staleTitle}
          body={C.stale}
          actions={
            <View style={styles.actions}>
              <TextAction
                label={C.replace}
                onPress={() => {
                  pick();
                  takeFocus(changeRef.current);
                }}
                testID="event.edit.cover.replace"
              />
              <TextAction
                label={C.stop}
                onPress={() => {
                  setDraft((was) => ({ ...was, guests: false }));
                  takeFocus(switchRef.current);
                }}
                testID="event.edit.cover.stop"
              />
            </View>
          }
        />
      )}
      <WholeCoverPreview
        card={picture}
        position={draft.position}
        meshKey={event.id}
        id="cover-edit"
      />
      {picture == null ? (
        <CoverUpload onUpload={pick} testID="event.edit.cover.upload" />
      ) : (
        <>
          {refused && <EventNotice tone="broken" words={W.coverRefused} interrupts />}
          <CoverPhotoFields
            position={draft.position}
            onPosition={(position) => redraft({ position })}
            described={draft.description}
            onDescribed={(typed) => redraft({ description: typed.slice(0, DESCRIBE_MOST) })}
            count={visibleLength(draft.description)}
            most={DESCRIBE_MOST}
            whole={picture.whole}
            guestsCanOpen={draft.guests}
            onGuestsCanOpen={(guests) => redraft({ guests })}
            switchRef={switchRef}
            changeRef={changeRef}
            onChange={pick}
            onRemove={() => {
              setPicture(null);
              setChosen(false);
              setDraft(CHOSEN);
              setRefused(false);
            }}
          />
        </>
      )}
    </EditShell>
  );
}

const styles = StyleSheet.create({
  actions: { flexDirection: 'row', flexWrap: 'wrap', columnGap: tokens.spaceXl },
});

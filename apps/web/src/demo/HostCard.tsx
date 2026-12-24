import {
  COVER_DESCRIPTION_MAXIMUM,
  COVER_MIDDLE,
  positionPart,
  visibleLength,
} from '@soirely/domain';
import { type ReactNode, type RefObject, useEffect, useId, useRef, useState } from 'react';

import { Photo } from '../components/EventCard.tsx';
import { CoverPreview, CoverUpload } from '../components/EventFormParts.tsx';
import { Broken, EditText, Opened } from '../components/EventPageParts.tsx';
import { Switch } from '../components/GeneralParts.tsx';
import { Glyph } from '../components/Glyph.tsx';
import { RedAction, TextAction } from '../components/SettingsParts.tsx';
import { CardArt } from './CardArt.tsx';
import type { PartProps } from './EventEdits.tsx';
import { EVENT_WORDS as W } from './events.ts';
import {
  type CoverPicture,
  type HostCard,
  HOST_CARD_WORDS as C,
  SAMPLE_PICTURE,
  cardDetails,
  cardIsStale,
  pictureOf,
} from './hostCard.ts';
import { useCoverPick } from './useCoverPick.tsx';
import './invitationCard.css';

const UPLOAD_MS = 1500;

export function PictureShown({ picture, position }: { picture: CoverPicture; position: number }) {
  if (picture.url != null)
    return (
      <Photo
        photo={{ sizes: [{ width: 0, url: picture.url }], position, description: null }}
        sizes="600px"
        onFail={() => undefined}
      />
    );

  return picture.whole ? (
    <CardArt crop={position} earlier={picture.earlier} />
  ) : (
    <Glyph name="photo" size={56} weight={1.6} />
  );
}

function Attention({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <div className="notice notice-attention ev-notice" role="status">
      <span className="mark mark-attention" aria-hidden="true">
        !
      </span>
      <div className="notice-body">
        {title != null && <p className="notice-title">{title}</p>}
        {children}
      </div>
    </div>
  );
}

/** Under the Cover row while its edit is closed. */
export function StaleRow() {
  return (
    <Attention>
      <p>{C.staleRow}</p>
    </Attention>
  );
}

/** Change, Position, Description, the switch and Remove under a chosen photo; New event shows the same. */
export function WholePictureFields({
  picture,
  position,
  onPosition,
  description,
  onDescription,
  guests,
  onGuests,
  tooLong,
  describeRef,
  pickerRef,
  switchRef,
  off = false,
  onChange,
  onRemove,
}: {
  picture: CoverPicture;
  position: number;
  onPosition: (position: number) => void;
  description: string;
  onDescription: (description: string) => void;
  guests: boolean;
  onGuests: (on: boolean) => void;
  tooLong: boolean;
  describeRef: RefObject<HTMLInputElement | null>;
  pickerRef?: RefObject<HTMLButtonElement | null>;
  switchRef?: RefObject<HTMLDivElement | null>;
  off?: boolean;
  onChange: () => void;
  onRemove: () => void;
}) {
  const id = useId();
  const showing = W.showing(positionPart(position));

  return (
    <>
      {picture.small && (
        <Attention>
          <p>{C.blurry}</p>
        </Attention>
      )}
      <button ref={pickerRef} type="button" className="desk-text" disabled={off} onClick={onChange}>
        {W.changePhoto}
      </button>
      <div className="desk-field">
        <label htmlFor={`${id}-position`} className="desk-label">
          {W.position}
        </label>
        <input
          id={`${id}-position`}
          type="range"
          className="ev-slider"
          min={0}
          max={100}
          step={1}
          value={position}
          disabled={off}
          aria-valuetext={showing}
          onChange={(change) => onPosition(Number(change.target.value))}
        />
        <div className="ev-slider-ends" aria-hidden="true">
          <span>{W.top}</span>
          <span>{W.bottom}</span>
        </div>
        <p className="desk-help">{showing}</p>
      </div>
      <EditText
        label={W.describe}
        optional
        value={description}
        inputRef={describeRef}
        error={
          tooLong
            ? `Shorten the description to ${COVER_DESCRIPTION_MAXIMUM} characters or fewer.`
            : null
        }
        help={`${guests && picture.whole ? C.describeOn : W.describeHint} ${W.describeCount(visibleLength(description), COVER_DESCRIPTION_MAXIMUM)}`}
        input={{ autoComplete: 'off', readOnly: off }}
        onChange={onDescription}
      />
      {picture.whole && (
        <div className="ic-switch" ref={switchRef}>
          <div className="ic-switch-words">
            <p className="desk-label" aria-hidden="true">
              {C.guests}
            </p>
            <p id={`${id}-told`} className="desk-help">
              {C.disclosure}
            </p>
          </div>
          <Switch
            on={guests}
            label={C.guests}
            words={{ on: C.on, off: C.off }}
            told={`${id}-told`}
            busy={off}
            onChange={onGuests}
          />
        </div>
      )}
      {!off && <RedAction label={W.removePhoto} line={W.removePhotoLine} onClick={onRemove} />}
    </>
  );
}

const NOTHING = { position: COVER_MIDDLE, description: '', guests: false } as const;

/** sc-203585's Cover, edited in place: a small photo is taken, and the host chooses whether guests can open it whole. */
export function WholeCoverPart({ event, state, onDirty, onClose, onSave }: PartProps) {
  const saved = event.card ?? null;
  const [picture, setPicture] = useState<CoverPicture | null>(
    state === 'wholeSmall' ? { ...SAMPLE_PICTURE, small: true } : saved,
  );
  const [chosen, setChosen] = useState(state === 'wholeSmall');
  const [draft, setDraft] = useState(() => ({
    position: saved?.position ?? NOTHING.position,
    description: state === 'wholeSmall' ? '' : (saved?.description ?? ''),
    guests: state === 'wholeSaveRefused' ? true : (saved?.guests ?? false),
  }));
  const [uploading, setUploading] = useState(state === 'wholeUploading');
  const [tooLong, setTooLong] = useState(false);
  const [notSaved, setNotSaved] = useState(state === 'wholeSaveRefused');
  const timer = useRef<number | undefined>(undefined);
  const describe = useRef<HTMLInputElement>(null);
  const picker = useRef<HTMLButtonElement>(null);
  const upload = useRef<HTMLButtonElement>(null);
  const switches = useRef<HTMLDivElement>(null);
  const staleActions = useRef<HTMLDivElement>(null);
  const landing = useRef<'picker' | 'switch' | null>('picker');

  const cover = useCoverPick(
    (_file, size, url) => {
      setUploading(true);
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => {
        const at = document.activeElement;
        const leaves = [upload, staleActions].some((one) => one.current?.contains(at));
        if (leaves) landing.current = 'picker';
        setUploading(false);
        setPicture(pictureOf(url, size));
        setChosen(true);
        setDraft(NOTHING);
        setTooLong(false);
      }, UPLOAD_MS);
    },
    state === 'wholePickRefused' ? W.refusedType : null,
    true,
  );

  const removed = picture == null && saved != null;
  const changed =
    chosen ||
    removed ||
    (picture != null &&
      saved != null &&
      (draft.position !== saved.position ||
        draft.description !== saved.description ||
        draft.guests !== saved.guests));
  const stale =
    picture != null &&
    !chosen &&
    cardIsStale({ guests: draft.guests, against: saved?.against ?? null }, event);

  useEffect(() => onDirty(changed || uploading), [changed, uploading, onDirty]);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  useEffect(() => {
    const to = landing.current;
    if (to == null) return;
    landing.current = null;
    if (to === 'switch') switches.current?.querySelector('button')?.focus();
    else (picker.current ?? upload.current)?.focus();
  });

  function save(): void {
    if (visibleLength(draft.description) > COVER_DESCRIPTION_MAXIMUM) {
      setTooLong(true);
      describe.current?.focus();
      return;
    }
    if (picture == null) return onSave({ ...event, photo: false, card: null });
    const card: HostCard = {
      ...picture,
      ...draft,
      guests: draft.guests && picture.whole,
      description: draft.description.trim(),
      against:
        chosen || (saved?.against == null && draft.guests)
          ? cardDetails(event)
          : (saved?.against ?? null),
    };

    onSave({ ...event, photo: true, card });
  }

  return (
    <Opened
      label={W.cover}
      changed={changed && !uploading}
      unsaved={changed || uploading}
      verb={picture != null && saved == null ? W.usePhoto : W.save}
      onCancel={onClose}
      onSave={save}
    >
      {notSaved && <Broken>{C.notSaved}</Broken>}
      {stale && (
        <Attention title={C.staleTitle}>
          <p>{C.stale}</p>
          <div className="ic-stale-actions" ref={staleActions}>
            <TextAction label={C.replace} onClick={cover.pick} />
            <TextAction
              label={C.stop}
              onClick={() => {
                setDraft((was) => ({ ...was, guests: false }));
                landing.current = 'switch';
              }}
            />
          </div>
        </Attention>
      )}
      {cover.input}
      <div className="ev-cover-frame">
        <CoverPreview
          photo={
            picture == null ? null : <PictureShown picture={picture} position={draft.position} />
          }
          mesh={event.mesh}
          className="ic-frame"
        />
        {uploading && (
          <p className="ev-cover-uploading" role="status">
            {W.uploading}
          </p>
        )}
      </div>
      {picture == null ? (
        <CoverUpload
          words={{ line: W.coverLine, upload: W.upload, accepted: C.accepted }}
          refusal={cover.refusal}
          buttonRef={upload}
          onUpload={cover.pick}
        />
      ) : (
        <>
          {cover.refusal != null && <Broken>{cover.refusal}</Broken>}
          <WholePictureFields
            picture={picture}
            position={draft.position}
            onPosition={(position) => setDraft((was) => ({ ...was, position }))}
            description={draft.description}
            onDescription={(description) => {
              setDraft((was) => ({ ...was, description }));
              setTooLong(false);
            }}
            guests={draft.guests}
            onGuests={(guests) => {
              setDraft((was) => ({ ...was, guests }));
              setNotSaved(false);
            }}
            tooLong={tooLong}
            describeRef={describe}
            pickerRef={picker}
            switchRef={switches}
            onChange={cover.pick}
            onRemove={() => {
              window.clearTimeout(timer.current);
              setUploading(false);
              cover.setRefusal(null);
              setPicture(null);
              setChosen(false);
              setDraft(NOTHING);
              landing.current = 'picker';
            }}
          />
        </>
      )}
    </Opened>
  );
}

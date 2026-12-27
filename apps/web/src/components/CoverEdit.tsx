import { type EventCover } from '@soirely/api-client';
import {
  COVER_DESCRIPTION_MAXIMUM,
  COVER_MIDDLE,
  type CoverSize,
  coverMayBlur,
  coverOpensWhole,
  positionPart,
  visibleLength,
} from '@soirely/domain';
import {
  type ReactNode,
  type RefObject,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { useTranslation } from 'react-i18next';

import { useCoverSending } from '../coverPick.ts';
import type { Mesh } from '../mesh.ts';
import { Photo } from './EventCard.tsx';
import { Broken, EditText, Opened } from './EventPageParts.tsx';
import { Switch } from './GeneralParts.tsx';
import { Glyph } from './Glyph.tsx';
import { RedAction, TextAction } from './SettingsParts.tsx';
import './invitationCard.css';

export type CoverUploaded = { key: string; url: string; size: CoverSize };

export type CoverEdited = {
  upload: CoverUploaded | null;
  removed: boolean;
  position: number;
  description: string | null;
  guestsCanOpen: boolean;
};

/** Where the edit opens, for the design demo's states; the product always opens on what is saved. */
export type CoverStart = {
  uploading?: Promise<CoverUploaded>;
  chosen?: CoverUploaded;
  pickRefused?: string;
  saveRefused?: string;
};

function savedSizeOf(cover: EventCover | null): CoverSize | null {
  return cover?.width == null || cover.height == null
    ? null
    : { width: cover.width, height: cover.height };
}

export function CoverAttention({ title, children }: { title?: string; children: ReactNode }) {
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

function wordsOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

const ACCEPT = 'image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif';
const PIECES = [1, 2, 3, 4, 5, 6];

/** A pick reaches the preview only once `upload` has it, so a refused one never does (sc-16524, sc-17978); `upload` and `save` reject with the words to show. */
export function CoverEdit<Saved>({
  mesh,
  saved,
  standIn = false,
  start = {},
  upload,
  discard,
  save,
  onSaved,
  onDirty,
  onClose,
}: {
  mesh: Mesh;
  saved: EventCover | null;
  standIn?: boolean;
  start?: CoverStart;
  /** `shows` is whether this browser can show the file itself; a HEIC outside Safari cannot. */
  upload: (file: File, shows: boolean) => Promise<CoverUploaded>;
  discard: (uploaded: CoverUploaded) => void;
  save: (change: CoverEdited) => Promise<Saved>;
  onSaved: (saved: Saved) => void;
  onDirty: (dirty: boolean) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const id = useId();
  const savedPosition = saved?.position ?? COVER_MIDDLE;
  const savedDescription = saved?.description ?? '';
  const [chosen, setChosen] = useState<CoverUploaded | null>(start.chosen ?? null);
  const [removed, setRemoved] = useState(false);
  const [uploading, setUploading] = useState(start.uploading != null);
  const [position, setPosition] = useState(start.chosen == null ? savedPosition : COVER_MIDDLE);
  const [description, setDescription] = useState(start.chosen == null ? savedDescription : '');
  const [guestsCanOpen, setGuestsCanOpen] = useState(
    start.chosen == null && saved?.guestsCanOpen === true,
  );
  const [tooLong, setTooLong] = useState(false);
  const [pickRefused, setPickRefused] = useState<string | null>(start.pickRefused ?? null);
  const [saveRefused, setSaveRefused] = useState<string | null>(start.saveRefused ?? null);
  const [refusals, setRefusals] = useState(0);
  const refusal = useRef<HTMLDivElement>(null);
  const [savedFailed, setSavedFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const picker = useRef<HTMLButtonElement>(null);
  const describe = useRef<HTMLInputElement>(null);
  const switches = useRef<HTMLDivElement>(null);
  const staleActions = useRef<HTMLDivElement>(null);
  const sending = useCoverSending<CoverUploaded>();
  const held = useRef(chosen);
  const open = useRef(true);
  const focusPicker = useRef(true);
  const focusSwitch = useRef(false);

  const photo: EventCover | null =
    chosen != null
      ? { sizes: [{ width: 0, url: chosen.url }], position, description: null }
      : removed || saved == null || savedFailed
        ? null
        : { ...saved, position };
  const size = chosen == null ? savedSizeOf(saved) : chosen.size;
  const stale = photo != null && chosen == null && guestsCanOpen && saved?.outOfDate === true;
  const count = visibleLength(description);
  const changed =
    chosen != null ||
    (removed && saved != null) ||
    (photo != null &&
      (position !== savedPosition ||
        description !== savedDescription ||
        guestsCanOpen !== (saved?.guestsCanOpen === true)));

  held.current = chosen;
  useEffect(() => onDirty(changed || uploading), [changed, uploading, onDirty]);
  useEffect(() => {
    if (focusSwitch.current) {
      focusSwitch.current = false;
      switches.current?.querySelector('button')?.focus();
    }
    if (!focusPicker.current) return;
    focusPicker.current = false;
    picker.current?.focus();
  });
  useLayoutEffect(() => {
    if (refusals > 0) refusal.current?.scrollIntoView({ block: 'nearest' });
  }, [refusals]);
  useEffect(() => {
    const first = start.uploading;
    if (first != null) follow(first);

    return () => {
      open.current = false;
      if (held.current != null) discard(held.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the design demo's first upload is followed once, on opening.
  }, []);

  function follow(uploadingNow: Promise<CoverUploaded>): void {
    void sending.send(uploadingNow, discard).then((sent) => {
      if (sent == null) return;
      if ('refused' in sent) {
        setUploading(false);
        setPickRefused(wordsOf(sent.refused));
        return;
      }

      const uploaded = sent.landed;
      if (held.current != null) discard(held.current);
      const at = document.activeElement;
      focusPicker.current = at === picker.current || staleActions.current?.contains(at) === true;
      setChosen(uploaded);
      setRemoved(false);
      setPosition(COVER_MIDDLE);
      setDescription('');
      setGuestsCanOpen(false);
      setTooLong(false);
      setPickRefused(null);
      setUploading(false);
    });
  }

  async function pick(file: File | undefined): Promise<void> {
    if (fileInput.current != null) fileInput.current.value = '';
    if (file == null) return;

    const checked = await sending.check(file);
    if (checked == null) return;

    if (checked.refusal != null) {
      setPickRefused(t(`eventCover.refused_${checked.refusal}`));
      return;
    }

    setPickRefused(null);
    setUploading(true);
    follow(upload(file, checked.size != null));
  }

  function remove(): void {
    sending.stop();
    if (chosen != null) discard(chosen);
    setChosen(null);
    setRemoved(true);
    setGuestsCanOpen(false);
    setUploading(false);
    setPickRefused(null);
    setTooLong(false);
    focusPicker.current = true;
  }

  async function send(): Promise<void> {
    if (count > COVER_DESCRIPTION_MAXIMUM) {
      setTooLong(true);
      describe.current?.focus();
      return;
    }

    const trimmed = description.trim();

    setBusy(true);
    let result: Saved;
    try {
      result = await save({
        upload: chosen,
        removed: removed && chosen == null,
        position,
        description: trimmed === '' ? null : trimmed,
        guestsCanOpen: guestsCanOpen && size != null && coverOpensWhole(size),
      });
    } catch (error) {
      if (!open.current) return;
      setBusy(false);
      setSaveRefused(wordsOf(error));
      setRefusals((times) => times + 1);
      return;
    }
    held.current = null;
    onSaved(result);
  }

  return (
    <Opened
      label={t('eventCover.heading')}
      changed={changed && !uploading}
      unsaved={changed || uploading}
      busy={busy}
      verb={photo != null && saved == null ? t('eventCover.use') : t('eventPage.save')}
      onCancel={onClose}
      onSave={() => void send()}
    >
      {saveRefused != null && <Broken held={refusal}>{saveRefused}</Broken>}
      {stale && (
        <CoverAttention title={t('eventCover.staleTitle')}>
          <p>{t('eventCover.stale')}</p>
          <div className="ic-stale-actions" ref={staleActions}>
            <TextAction
              label={t('eventCover.replace')}
              onClick={() => {
                if (!busy) fileInput.current?.click();
              }}
            />
            <TextAction
              label={t('eventCover.stopShowing')}
              onClick={() => {
                if (busy) return;
                setGuestsCanOpen(false);
                focusSwitch.current = true;
              }}
            />
          </div>
        </CoverAttention>
      )}
      <input
        ref={fileInput}
        type="file"
        className="desk-unseen"
        accept={ACCEPT}
        tabIndex={-1}
        aria-hidden="true"
        onChange={(change) => void pick(change.target.files?.[0])}
      />
      <div className="ev-cover-frame">
        <div
          className={photo == null ? `ev-preview today-cover is-${mesh}` : 'ev-preview is-photo'}
          aria-hidden="true"
        >
          {photo != null && !standIn && (
            <Photo
              photo={photo}
              sizes="(min-width: 1280px) 600px, 100vw"
              onFail={() => {
                if (chosen == null) return setSavedFailed(true);
                discard(chosen);
                setChosen(null);
                setPickRefused(t('eventCover.uploadFailed'));
              }}
            />
          )}
          {(photo == null || standIn) && <span className="ev-scrim" />}
          {photo == null
            ? PIECES.map((piece) => <span key={piece} className={`desk-piece p${piece}`} />)
            : standIn && <Glyph name="photo" size={56} weight={1.6} />}
        </div>
        {uploading && (
          <p className="ev-cover-uploading" role="status">
            {t('eventCover.uploading')}
          </p>
        )}
      </div>
      {photo != null ? (
        <>
          {pickRefused != null && <Broken>{pickRefused}</Broken>}
          <CoverPhotoFields
            size={size}
            guestsCanOpen={guestsCanOpen}
            onGuestsCanOpen={setGuestsCanOpen}
            switchRef={switches}
            position={position}
            onPosition={setPosition}
            description={description}
            onDescription={(value) => {
              setDescription(value);
              setTooLong(false);
            }}
            tooLong={tooLong}
            describeRef={describe}
            pickerRef={picker}
            off={busy}
            onChange={() => fileInput.current?.click()}
            onRemove={remove}
          />
        </>
      ) : (
        <>
          {pickRefused != null ? (
            <Broken>{pickRefused}</Broken>
          ) : (
            <p className="desk-line">{t('eventCover.coverLine')}</p>
          )}
          <button
            ref={picker}
            type="button"
            className="ev-upload"
            disabled={busy}
            aria-describedby={`${id}-accepted`}
            onClick={() => fileInput.current?.click()}
          >
            <Glyph name="photo" size={19} weight={2.2} />
            {t('eventCover.upload')}
          </button>
          <p id={`${id}-accepted`} className="desk-help">
            {t('eventCover.accepted')}
          </p>
        </>
      )}
    </Opened>
  );
}

/** Change, Position, Description, whether guests can open it whole, and Remove under a chosen photo, as the cover part draws them; New event shows the same (sc-48607, sc-203585). */
export function CoverPhotoFields({
  size = null,
  guestsCanOpen = false,
  onGuestsCanOpen = () => undefined,
  switchRef,
  position,
  onPosition,
  description,
  onDescription,
  tooLong,
  describeRef,
  pickerRef,
  off = false,
  onChange,
  onRemove,
}: {
  /** Null hides the switch: nothing says there is more of the picture to open. */
  size?: CoverSize | null;
  guestsCanOpen?: boolean;
  onGuestsCanOpen?: (on: boolean) => void;
  switchRef?: RefObject<HTMLDivElement | null>;
  position: number;
  onPosition: (position: number) => void;
  description: string;
  onDescription: (description: string) => void;
  tooLong: boolean;
  describeRef: RefObject<HTMLInputElement | null>;
  pickerRef?: RefObject<HTMLButtonElement | null>;
  off?: boolean;
  onChange: () => void;
  onRemove: () => void;
}) {
  const { t } = useTranslation();
  const id = useId();
  const part = positionPart(position);
  const count = visibleLength(description);

  const whole = size != null && coverOpensWhole(size);

  return (
    <>
      {size != null && coverMayBlur(size) && (
        <CoverAttention>
          <p>{t('eventCover.mayBlur')}</p>
        </CoverAttention>
      )}
      <button ref={pickerRef} type="button" className="desk-text" disabled={off} onClick={onChange}>
        {t('eventCover.change')}
      </button>
      <div className="desk-field">
        <label htmlFor={`${id}-position`} className="desk-label">
          {t('eventCover.position')}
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
          aria-valuetext={t(`eventCover.showing_${part}`)}
          onChange={(change) => onPosition(Number(change.target.value))}
        />
        <div className="ev-slider-ends" aria-hidden="true">
          <span>{t('eventCover.top')}</span>
          <span>{t('eventCover.bottom')}</span>
        </div>
        <p className="desk-help">{t(`eventCover.showing_${part}`)}</p>
      </div>
      <EditText
        label={t('eventCover.describe')}
        optional
        value={description}
        inputRef={describeRef}
        error={
          tooLong ? t('eventCover.describeTooLong', { most: COVER_DESCRIPTION_MAXIMUM }) : null
        }
        help={`${t(guestsCanOpen && whole ? 'eventCover.describeCardHint' : 'eventCover.describeHint')} ${t('eventCover.describeCount', { count, most: COVER_DESCRIPTION_MAXIMUM })}`}
        input={{ autoComplete: 'off', readOnly: off }}
        onChange={onDescription}
      />
      {whole && (
        <div className="ic-switch" ref={switchRef}>
          <div className="ic-switch-words">
            <p className="desk-label" aria-hidden="true">
              {t('eventCover.guestsCanOpen')}
            </p>
            <p id={`${id}-told`} className="desk-help">
              {t('eventCover.guestsCanOpenLine')}
            </p>
          </div>
          <Switch
            on={guestsCanOpen}
            label={t('eventCover.guestsCanOpen')}
            words={{ on: t('eventCover.on'), off: t('eventCover.off') }}
            told={`${id}-told`}
            busy={off}
            onChange={onGuestsCanOpen}
          />
        </div>
      )}
      {!off && (
        <RedAction
          label={t('eventCover.remove')}
          line={t('eventCover.removeLine')}
          onClick={onRemove}
        />
      )}
    </>
  );
}

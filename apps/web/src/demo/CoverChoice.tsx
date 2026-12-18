import { COVER_MIDDLE } from '@soirely/domain';
import { type ReactNode, useId, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router';

import { CoverPhotoFields } from '../components/CoverEdit.tsx';
import { Broken, Lead, Opened, PartRow, Quiet, Radios } from '../components/EventPageParts.tsx';
import { Glyph } from '../components/Glyph.tsx';
import { Head, TitleRow } from '../components/SettingsParts.tsx';
import { meshFor } from '../mesh.ts';
import { keepScheme } from '../schemeTokens.ts';
import { EventsShell } from './EventParts.tsx';
import { SIDEBAR_EVENTS } from './settings.ts';
import { TodaySidebar } from './TodaySidebar.tsx';
import {
  CHOICES,
  COVER_STATES,
  type CoverStart,
  type Draft,
  REFUSED_LINE,
  SAMPLE,
  SWATCHES,
  type Saved,
  type SwatchName,
  canSave,
  coverHref,
  coverStateOf,
  coverWords,
  draftFor,
  missingLine,
  replacesLine,
  savedOf,
  startOf,
} from './coverChoice.ts';
import './coverChoice.css';

const MESH = meshFor(SAMPLE.meshKey);
const PIECES = [1, 2, 3, 4, 5, 6];
const KEY_LINE = `${SAMPLE.date} · ${SAMPLE.venue}`;

/** The scheme whose accent each swatch is, laid on the fill so the viewer's own scheme never moves it; Charcoal is Seat taken. */
const SCHEME_OF: Readonly<Record<SwatchName, string | null>> = {
  violet: 'violet',
  cobalt: 'cobalt',
  forest: 'garden',
  berry: 'berry',
  terracotta: 'terracotta',
  charcoal: null,
};

function Fill({
  swatch,
  className,
  children,
}: {
  swatch: SwatchName;
  className: string;
  children?: ReactNode;
}) {
  const scheme = SCHEME_OF[swatch];

  return (
    <span
      ref={(node) => {
        if (node != null && scheme != null) keepScheme(node, scheme);
      }}
      className={`${className} cc-fill is-${swatch}`}
      aria-hidden="true"
      data-swatch={swatch}
    >
      {children}
    </span>
  );
}

type Shown = Saved | { kind: 'none' };

interface PhotoDraft {
  position: number;
  description: string;
}

function photoFor(saved: Saved): PhotoDraft {
  return {
    position: COVER_MIDDLE,
    description: saved.kind === 'photo' ? saved.description : '',
  };
}

/** sc-190511 at /demo/cover-choice: Default, Photo or one of six colours, on the event's Cover edit and on New event. */
export function CoverChoice() {
  const [params] = useSearchParams();
  const state = coverStateOf(params.get('state') ?? undefined);

  return (
    <EventsShell
      renderSide={(tell, covered) => (
        <TodaySidebar events={SIDEBAR_EVENTS} tell={tell} inert={covered} />
      )}
    >
      {() => (
        <div className="desk-page cc">
          <div className="desk-column">
            <CoverPage key={state} start={startOf(state)} />
            <nav className="cc-demo-only" aria-label="Demo states">
              <p>In the demo only: nothing is sent. Each state:</p>
              <ul>
                {COVER_STATES.map((one) => (
                  <li key={one.key}>
                    <Link to={coverHref(one.key)}>{one.title}</Link>
                  </li>
                ))}
              </ul>
            </nav>
          </div>
        </div>
      )}
    </EventsShell>
  );
}

function CoverPage({ start }: { start: CoverStart }) {
  if (start.state === 'new') return <NewEventCover start={start} />;
  if (start.state === 'shows') return <WhereItShows saved={start.saved} />;

  return <Overview start={start} />;
}

/** The cover as every surface draws it: the default mesh, the photo, or the swatch as one solid colour. */
function CoverFrame({
  shown,
  title,
  line,
  shape,
}: {
  shown: Shown;
  title?: string;
  line?: string;
  shape?: 'wide' | 'today' | 'link' | 'flat';
}) {
  const frame = ['cc-frame', shape == null ? null : `is-${shape}`];

  if (shown.kind === 'none')
    return (
      <div className={[...frame, 'is-none'].filter(Boolean).join(' ')}>No colour chosen yet</div>
    );

  return (
    <div
      className={frame.filter(Boolean).join(' ')}
      role={shown.kind === 'photo' ? 'img' : undefined}
      aria-label={shown.kind === 'photo' ? SAMPLE.description : undefined}
    >
      {shown.kind === 'default' && (
        <div className={`ev-preview today-cover is-${MESH}`} aria-hidden="true">
          <span className="ev-scrim" />
          {PIECES.map((piece) => (
            <span key={piece} className={`desk-piece p${piece}`} />
          ))}
        </div>
      )}
      {shown.kind === 'photo' && (
        <div className="ev-preview is-photo" aria-hidden="true">
          <span className="ev-scrim" />
          <Glyph name="photo" size={56} weight={1.6} />
        </div>
      )}
      {shown.kind === 'colour' && <Fill swatch={shown.swatch} className="ev-preview" />}
      {title != null && (
        <p className="cc-on-cover">
          <strong>{title}</strong>
          {line != null && <span>{line}</span>}
        </p>
      )}
    </div>
  );
}

/** One radio group: arrow keys move through it and Space selects; each swatch says its name, and selected is a ring and a tick. */
function SwatchGroup({
  on,
  onPick,
}: {
  on: SwatchName | null;
  onPick: (name: SwatchName) => void;
}) {
  const name = useId();

  return (
    <fieldset className="cc-swatches">
      <legend className="desk-label">Colour</legend>
      <ul>
        {SWATCHES.map((swatch) => {
          const chosen = swatch.name === on;

          return (
            <li key={swatch.name}>
              <label className={chosen ? 'cc-swatch is-on' : 'cc-swatch'}>
                <input
                  type="radio"
                  className="desk-unseen"
                  name={name}
                  value={swatch.name}
                  checked={chosen}
                  onChange={() => onPick(swatch.name)}
                />
                <span className="cc-ring" aria-hidden="true">
                  <Fill swatch={swatch.name} className="cc-dot">
                    {chosen && <Glyph name="tick" size={22} weight={2.6} />}
                  </Fill>
                </span>
                {swatch.label}
              </label>
            </li>
          );
        })}
      </ul>
    </fieldset>
  );
}

function Hint({ words }: { words: string }) {
  return (
    <p className="cc-hint">
      <Glyph name="info" size={18} weight={2} />
      {words}
    </p>
  );
}

function CoverFields({
  saved,
  draft,
  photo,
  onDraft,
  onPhoto,
}: {
  saved: Saved;
  draft: Draft;
  photo: PhotoDraft;
  onDraft: (draft: Draft) => void;
  onPhoto: (photo: PhotoDraft) => void;
}) {
  const describe = useRef<HTMLInputElement>(null);
  const shown: Shown =
    draft.choice === 'colour'
      ? draft.swatch == null
        ? { kind: 'none' }
        : { kind: 'colour', swatch: draft.swatch }
      : draft.choice === 'photo'
        ? draft.photo == null
          ? saved.kind === 'colour'
            ? saved
            : { kind: 'default' }
          : { kind: 'photo', description: photo.description }
        : { kind: 'default' };
  const missing = missingLine(draft);
  const replaces = replacesLine(saved, draft);
  const upload = () => {
    onDraft({ ...draft, photo: 'new' });
    onPhoto({ position: COVER_MIDDLE, description: '' });
  };

  return (
    <>
      <CoverFrame shown={shown} />
      <Radios
        legend="Use as the cover"
        choices={CHOICES.map(({ key, title }) => [key, title] as const)}
        picked={draft.choice}
        onPick={(choice) => onDraft({ ...draft, choice })}
      />
      {draft.choice === 'default' && (
        <p className="desk-line">The default cover for this type of event, in its own colours.</p>
      )}
      {draft.choice === 'colour' && (
        <SwatchGroup on={draft.swatch} onPick={(swatch) => onDraft({ ...draft, swatch })} />
      )}
      {draft.choice === 'photo' &&
        (draft.photo == null ? (
          <>
            <button type="button" className="ev-upload" onClick={upload}>
              <Glyph name="photo" size={19} weight={2.2} />
              Upload a photo
            </button>
            <p className="desk-help">
              JPEG, PNG, WebP or HEIC, up to 15 MB, at least 1200 × 675 pixels.
            </p>
          </>
        ) : (
          <CoverPhotoFields
            position={photo.position}
            onPosition={(position) => {
              onPhoto({ ...photo, position });
              onDraft({ ...draft, photoEdited: true });
            }}
            description={photo.description}
            onDescription={(description) => {
              onPhoto({ ...photo, description });
              onDraft({ ...draft, photoEdited: true });
            }}
            tooLong={false}
            describeRef={describe}
            onChange={upload}
            onRemove={() => onDraft({ ...draft, choice: 'default', photo: null })}
          />
        ))}
      {missing != null && <Hint words={missing} />}
      {replaces != null && <Hint words={replaces} />}
    </>
  );
}

function NewEventCover({ start }: { start: CoverStart }) {
  const [draft, setDraft] = useState<Draft>(start.draft);
  const [photo, setPhoto] = useState<PhotoDraft>(photoFor(start.saved));
  const [created, setCreated] = useState<string | null>(null);
  const waiting = draft.choice !== 'default' && !canSave(start.saved, draft);

  return (
    <>
      <TitleRow title="New event" />
      <section className="desk-block" aria-labelledby="cc-new-cover">
        <Head title={<span id="cc-new-cover">Cover</span>} />
        <div className="ev-opened cc-opened">
          <CoverFields
            saved={start.saved}
            draft={draft}
            photo={photo}
            onDraft={(next) => {
              setDraft(next);
              setCreated(null);
            }}
            onPhoto={setPhoto}
          />
        </div>
      </section>
      <button
        type="button"
        className="button button-primary"
        onClick={() =>
          setCreated(
            waiting
              ? draft.choice === 'colour'
                ? 'Choose a colour, or pick Default, before the event is created.'
                : 'Upload a photo, or pick Default, before the event is created.'
              : `Created with the cover ${coverWords(savedOf(draft, photo.description))}.`,
          )
        }
      >
        Create event
      </button>
      {created != null && (
        <p className="cc-demo-only" role="status">
          {`In the demo nothing is created or sent. ${created}`}
        </p>
      )}
    </>
  );
}

function Overview({ start }: { start: CoverStart }) {
  const [saved, setSaved] = useState<Saved>(start.saved);
  const [open, setOpen] = useState(start.editing && start.canManage);
  const [draft, setDraft] = useState<Draft>(start.draft);
  const [photo, setPhoto] = useState<PhotoDraft>(photoFor(start.saved));
  const [refused, setRefused] = useState<string | null>(null);
  const [told, setTold] = useState<string | null>(null);

  return (
    <>
      <TitleRow title={SAMPLE.name} />
      <CoverFrame shown={saved} />
      <p className="desk-line">{KEY_LINE}</p>
      {told != null && <Quiet>{told}</Quiet>}
      <section className="desk-block" aria-labelledby="cc-name-cover">
        <Head title={<span id="cc-name-cover">Name and cover</span>} />
        <ul className="desk-rows ev-details">
          <PartRow
            lead={<Lead name="pen" />}
            title={SAMPLE.name}
            line="Event name"
            open={false}
            locked
            onOpen={() => undefined}
          />
          <PartRow
            lead={<Lead name="photo" />}
            title={coverWords(saved)}
            line="Cover"
            open={open}
            locked={!start.canManage}
            onOpen={() => {
              setDraft(draftFor(saved));
              setPhoto(photoFor(saved));
              setRefused(null);
              setOpen(true);
            }}
          >
            <Opened
              label="Cover"
              changed={canSave(saved, draft)}
              asking={start.asking}
              onCancel={() => setOpen(false)}
              onSave={() => {
                if (start.refuses) {
                  setRefused(REFUSED_LINE);
                  return;
                }
                const next = savedOf(draft, photo.description);
                setSaved(next);
                setTold(`Cover saved · ${coverWords(next)}`);
                setOpen(false);
              }}
            >
              {refused != null && <Broken>{refused}</Broken>}
              <CoverFields
                saved={saved}
                draft={draft}
                photo={photo}
                onDraft={setDraft}
                onPhoto={setPhoto}
              />
            </Opened>
          </PartRow>
        </ul>
        {!start.canManage && (
          <p className="desk-line">
            You can view this event. Someone who can manage it can change the cover.
          </p>
        )}
      </section>
    </>
  );
}

/** A saved swatch wherever the product shows the event's cover; a colour has no photo, so nothing describes it. */
function WhereItShows({ saved }: { saved: Saved }) {
  return (
    <>
      <TitleRow title="Where a saved colour shows" />
      <p className="desk-line">
        Berry, saved on another device. The same solid colour everywhere, whatever this viewer’s
        Personalisation scheme.
      </p>
      <div className="cc-surfaces">
        <section className="cc-surface">
          <h2>Event overview</h2>
          <CoverFrame shown={saved} title={SAMPLE.name} line={KEY_LINE} />
        </section>
        <section className="cc-surface">
          <h2>Events row</h2>
          <div className="cc-row">
            <CoverFrame shown={saved} shape="flat" />
            <div className="cc-card-words">
              <strong>{SAMPLE.name}</strong>
              <span>{`${SAMPLE.dateShort} · ${SAMPLE.starts} · Live`}</span>
            </div>
          </div>
        </section>
        <section className="cc-surface">
          <h2>Today cover</h2>
          <CoverFrame
            shown={saved}
            shape="today"
            title={SAMPLE.name}
            line={`Today · ${SAMPLE.starts} · ${SAMPLE.venue}`}
          />
        </section>
        <section className="cc-surface">
          <h2>Guest invitation page</h2>
          <div className="cc-card">
            <CoverFrame shown={saved} shape="wide" />
            <div className="cc-card-words">
              <strong>{SAMPLE.name}</strong>
              <span>{KEY_LINE}</span>
            </div>
          </div>
        </section>
        <section className="cc-surface">
          <h2>Link preview</h2>
          <div className="cc-bubble">
            <CoverFrame shown={saved} shape="link" />
            <div className="cc-card-words">
              <strong>{SAMPLE.name}</strong>
              <span>{SAMPLE.link}</span>
            </div>
          </div>
        </section>
      </div>
    </>
  );
}

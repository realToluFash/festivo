import type { FloorTapStep } from '@soirely/api-client';
import {
  type FloorGroup,
  type FloorGuest,
  type FloorRead,
  type FloorReversed,
  type FloorTable,
  type FloorWord,
  type Freshness,
  type HeldChoice,
  type PlateStage,
  type SentBackReason,
  type ServiceGuestRead,
  type ServiceOrderRead,
  type ServicePlateRead,
  type TapRefusal,
  HELD_CHOICES,
  SENT_BACK_REASONS,
  UNDO_MINUTES,
  floorGroups,
  freshnessKey,
  showsStrip,
  orderWaits,
  owesSentBack,
  notSentNames,
  refusalKey,
  roomCourse,
  sectionsMoved,
  seatAsks,
  stageLeftBy,
  undoStanding,
  listFormat,
} from '@soirely/domain';
import type { TFunction } from 'i18next';
import { useEffect, useId, useRef, useState, useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useParams, useSearchParams } from 'react-router';

import { Glyph } from '../../components/Glyph.tsx';
import { useDialogKeys } from '../../dialogFocus.ts';
import { dateLocale } from '../../i18n/index.ts';
import { sectionName } from '../../sectionName.ts';
import { restoreSession, retrySession, useSessionState } from '../../session.ts';
import { AnswerRefused, AskedAt, RunOutLine } from './AskAtSeat.tsx';
import { NotSignedIn } from './DoorCheckIn.tsx';
import { shiftAddress } from './doorCheckIn.ts';
import { type AnswerPress, seatAskKey, useAnswer } from './useAnswer.ts';
import { useFloor } from './useFloor.ts';
import { servingTableName as tableName } from '../app/events/servingTableName.ts';
import './floor.css';

/** Tablet landscape keeps the list beside the open table; floor.css draws the same width. */
export const FLOOR_WIDE = '(orientation: landscape) and (min-width: 900px)';

type Shape = 'clock' | 'ring' | 'dot' | 'hatched' | 'dashed' | 'grey' | 'filled';

const SHAPE_OF_WORD: Record<FloorWord, Shape> = {
  behind: 'clock',
  toServe: 'ring',
  onATray: 'dot',
  waitingOnTheKitchen: 'hatched',
  notHereYet: 'dashed',
  notFiredYet: 'grey',
  served: 'filled',
};

const SHAPE_OF_STAGE: Record<PlateStage, Shape> = {
  toServe: 'ring',
  dishing: 'dot',
  checked: 'dot',
  onItsWay: 'dot',
  served: 'filled',
};

const SAID_UNREAD = {
  loading: 'service.floor.title',
  failed: 'service.floor.loadFailed',
  refused: 'service.floor.refused.title',
} as const;

interface SendingBack {
  plate: ServicePlateRead;
  guest: string;
  table: string;
}

interface Undoable {
  subject: string;
  /** The step's kept tap: refused or dropped, it takes the Undo with it (sc-126043). */
  tapKey: string;
  /** The stage the step left its plate at, which the Undo says it saw (sc-4028). */
  stage: PlateStage;
  line: string;
  until: Date;
  reverses: FloorReversed;
}

function clock(at: Date): string {
  return new Intl.DateTimeFormat(dateLocale(), {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(at);
}

function seatName(t: TFunction, guest: ServiceGuestRead): string {
  return guest.name ?? t('service.floor.seat', { seat: guest.seat });
}

/** An item holding a guest by its name, Chef's choice for one with none, or its key when the course no longer lists it. */
function heldItem(t: TFunction, item: { name: string | null } | undefined, key: string): string {
  return item == null ? key : (item.name ?? t('service.floor.chefsChoice'));
}

function itemsOf(t: TFunction, plate: ServicePlateRead): string {
  return plate.items.map((one) => one.name ?? t('service.floor.chefsChoice')).join(', ');
}

function itemsInSentence(t: TFunction, plate: ServicePlateRead): string {
  return listFormat(dateLocale(), { type: 'conjunction' }).format(
    plate.items.map((one) => one.name ?? t('service.floor.chefsChoiceInSentence')),
  );
}

function listLine(t: TFunction, read: FloorRead): string {
  const course = roomCourse(read)?.course.name;

  return course == null ? read.event : t('service.floor.listLine', { event: read.event, course });
}

function movedLine(t: TFunction, sections: string[]): string {
  const section = new Intl.ListFormat(dateLocale(), { type: 'conjunction' }).format(sections);

  return t('service.floor.moved', { section });
}

function noSectionLine(t: TFunction, lead: string | null): string {
  return lead == null ? t('service.floor.noSectionNoLead') : t('service.floor.noSection', { lead });
}

function wordSaid(t: TFunction, table: FloorTable): string {
  const word = t(`service.floor.word.${table.word}`, { count: table.wait ?? 0 });

  return table.earlierCourse == null
    ? word
    : t('service.floor.earlier', { course: table.earlierCourse, word });
}

function useWide(): boolean {
  return useSyncExternalStore(
    (changed) => {
      const query = window.matchMedia?.(FLOOR_WIDE);
      query?.addEventListener('change', changed);

      return () => query?.removeEventListener('change', changed);
    },
    () => window.matchMedia?.(FLOOR_WIDE).matches ?? false,
  );
}

/** /floor/:eventId (sc-4021): Floor in a signed-in staff member's browser, as the app draws it; ?from=night gives it Your night's way back (sc-98893). */
export function FloorPage() {
  const { eventId = '' } = useParams();
  const session = useSessionState();

  useEffect(() => {
    void restoreSession();
  }, []);

  // Floor shows names, so it asks for sc-4235's sign-in before it reads anything.
  if (session.status === 'signedOut') return <NotSignedIn />;
  if (session.status === 'signedIn') return <Floor key={eventId} eventId={eventId} />;

  // A session the API never answers is not a sign-out: it reads as a Floor that did not load (sc-123011).
  const failed = session.status === 'unreachable' && !session.retrying;

  return <Unread unread={failed ? 'failed' : 'loading'} onRetry={() => void retrySession()} />;
}

function Unread({ unread, onRetry }: { unread: keyof typeof SAID_UNREAD; onRetry: () => void }) {
  const { t } = useTranslation();

  return (
    <main id="content" className="flr flr-centred">
      <p role="status">{t(SAID_UNREAD[unread])}</p>
      {unread === 'refused' && <p>{t('service.floor.refused.line')}</p>}
      {unread === 'failed' && (
        <button type="button" className="flr-button" onClick={onRetry}>
          {t('service.floor.tryAgain')}
        </button>
      )}
    </main>
  );
}

function Floor({ eventId }: { eventId: string }) {
  const { t } = useTranslation();
  const [params] = useSearchParams();
  const fromNight = params.get('from') === 'night';
  const floor = useFloor(eventId);
  const wide = useWide();
  const [open, setOpen] = useState<string | null>(null);
  const [sending, setSending] = useState<SendingBack | null>(null);
  const [offered, setOffered] = useState<Undoable | null>(null);
  const [heard, setHeard] = useState('');
  const [undoHeard, setUndoHeard] = useState<Undoable | null>(null);
  const [yours, setYours] = useState<{ ids: string[]; moved: string | null } | null>(null);
  const answering = useAnswer(eventId, floor.freshness, { say: setHeard, after: floor.retry });
  const opener = useRef<HTMLElement | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const undo = undoStanding(offered, floor.unsaved);
  const read = floor.seen.kind === 'shown' ? floor.seen.floor : null;

  if (read != null) {
    const ids = read.yours.map((one) => one.id);
    const now = yours == null ? null : sectionsMoved(yours.ids, read.yours);
    if (yours == null) setYours({ ids, moved: null });
    else if (now != null) {
      setYours({ ids, moved: now.length === 0 ? null : movedLine(t, now) });
      // Left on none, the no-tables line stands in Yours' place; it is only said here.
      if (now.length === 0 && !read.manage) setHeard(noSectionLine(t, read.floorLead));
    }
  }

  // A kept Undo names its plate in the body.
  const keptOn = new Set(
    floor.kept.flatMap((tap) => [tap.path.split('/')[2], tap.body.subject as string | undefined]),
  );

  // Said once when the step is made; a later flush of its kept tap does not say it again.
  if (undo !== undoHeard) {
    setUndoHeard(undo);
    if (undo != null) {
      const kept = keptOn.has(undo.subject);
      const until = t('service.floor.undoUntil', { time: clock(undo.until) });
      setHeard(
        kept
          ? t('service.floor.undoSaidKept', {
              line: undo.line,
              until,
              waiting: t('service.waitingToSend'),
            })
          : t('service.floor.undoSaid', { line: undo.line, until }),
      );
    }
  }

  useEffect(() => {
    if (undo == null) return;
    const timer = setTimeout(
      () => setOffered(null),
      Math.max(0, undo.until.getTime() - Date.now()),
    );

    return () => clearTimeout(timer);
  }, [undo]);

  useEffect(() => {
    if (open != null) heading.current?.focus();
  }, [open]);

  if (floor.seen.kind !== 'shown' || read == null) {
    const unread = floor.seen.kind === 'shown' ? 'loading' : floor.seen.kind;

    return <Unread unread={unread} onRetry={floor.retry} />;
  }

  const groups = floorGroups(read, dateLocale());
  const tables = groups.flatMap((g) => (g.kind === 'noSection' ? [] : g.tables));
  const shown = tables.find((one) => one.key === open) ?? (wide ? tables[0] : undefined) ?? null;
  const inFront = !wide && shown != null;

  const made = (
    step: FloorTapStep,
    plate: ServicePlateRead,
    line: string,
    reverses: FloorReversed,
  ) => {
    void floor.tap(step, { plates: { [plate.id]: plate.stage } }).then((tapKey) => {
      if (tapKey == null) return;
      setOffered({
        subject: plate.id,
        tapKey,
        stage: stageLeftBy(plate, reverses),
        reverses,
        line,
        until: new Date(Date.now() + UNDO_MINUTES * 60_000),
      });
    });
  };
  const openTable = (key: string | null) => {
    answering.clear();
    setOpen(key);
  };
  const closeSheet = (to: HTMLElement | null, options?: FocusOptions) => {
    setSending(null);
    to?.focus(options);
  };

  const undoLine = (
    <div className={undo == null ? 'flr-undo' : 'flr-undo is-shown'}>
      {undo != null && (
        <>
          <div className="flr-undo-words">
            <p className="flr-strong">{undo.line}</p>
            <p>{t('service.floor.undoUntil', { time: clock(undo.until) })}</p>
            {keptOn.has(undo.subject) && <p>{t('service.waitingToSend')}</p>}
          </div>
          <button
            type="button"
            className="flr-undo-button"
            aria-label={t('service.floor.undoLine', { line: undo.line })}
            onClick={() => {
              void floor.tap(
                { kind: 'undo', subject: undo.subject, reverses: undo.reverses },
                { plates: { [undo.subject]: undo.stage } },
              );
              setOffered(null);
              setHeard(t('service.floor.undone'));
              heading.current?.focus();
            }}
          >
            <Glyph name="undo" size={16} />
            <span aria-hidden="true">{t('service.floor.undo')}</span>
          </button>
        </>
      )}
    </div>
  );

  return (
    <main id="content" className={wide ? 'flr is-wide' : 'flr'}>
      <p className="visually-hidden" role="status">
        {heard}
      </p>
      {!inFront && (
        <div className="flr-list">
          <div className="flr-head">
            {fromNight && (
              <Link className="flr-back" to={shiftAddress(eventId)}>
                <Glyph name="back" size={22} />
                <span>{t('staffLink.night.title')}</span>
              </Link>
            )}
            <h1 ref={wide ? undefined : heading} tabIndex={-1}>
              {t('service.floor.title')}
            </h1>
            <p className="flr-quiet">{listLine(t, read)}</p>
            <Strip freshness={floor.freshness} />
          </div>
          <p className="flr-moved" role="status">
            {yours?.moved != null && (
              <>
                <Glyph name="user" className="flr-moved-glyph" />
                <span>{yours.moved}</span>
              </>
            )}
          </p>
          <NotSent refusals={floor.notSent} read={read} onDismiss={floor.dismissNotSent} />
          {!wide && undoLine}
          {groups.map((group) => (
            <Group
              key={group.kind === 'yours' ? group.section.id : group.kind}
              group={group}
              current={wide ? (shown?.key ?? null) : null}
              onOpen={openTable}
            />
          ))}
        </div>
      )}
      {shown != null && (
        <div className="flr-table">
          <TableView
            read={read}
            table={shown}
            wide={wide}
            freshness={floor.freshness}
            keptOn={keptOn}
            undoLine={undoLine}
            heading={heading}
            notSent={
              <NotSent refusals={floor.notSent} read={read} onDismiss={floor.dismissNotSent} />
            }
            answerRefused={answering.refused}
            onAnswer={(press) => void answering.answer(press)}
            onClose={() => openTable(null)}
            onChoose={(order, guest, choice) =>
              made(
                { kind: 'choice', plateId: order.id, choice },
                order,
                t('service.floor.step.choice', { guest, choice: t(`service.choice.${choice}`) }),
                { kind: 'choice', was: order.choice },
              )
            }
            onSendBack={(plate, guest, button) => {
              opener.current = button;
              setSending({ plate, guest, table: tableName(t, shown) });
            }}
          />
        </div>
      )}
      {sending != null && (
        <SendBackSheet
          sending={sending}
          lead={read.floorLead}
          onCancel={() => closeSheet(opener.current, { preventScroll: true })}
          onSend={(reason) => {
            made(
              { kind: 'sendBack', plateId: sending.plate.id, reason },
              sending.plate,
              t('service.floor.step.sentBack', {
                guest: sending.guest,
                items: itemsInSentence(t, sending.plate),
                reason: t(`service.sentBack.${reason}`),
              }),
              { kind: 'sendBack', was: sending.plate.owedReason },
            );
            closeSheet(heading.current);
          }}
        />
      )}
    </main>
  );
}

function Strip({ freshness }: { freshness: Freshness }) {
  const { t } = useTranslation();
  if (!showsStrip(freshness)) return null;
  const count = freshness.state === 'noConnection' ? freshness.waiting : 0;

  return (
    <p className={`flr-strip is-${freshness.state}`}>
      {t(freshnessKey(freshness), {
        time: freshness.state === 'notStarted' ? '' : clock(freshness.asOf),
        count,
      })}
    </p>
  );
}

function NotSent({
  refusals,
  read,
  onDismiss,
}: {
  refusals: TapRefusal[];
  read: FloorRead;
  onDismiss: () => void;
}) {
  const { t } = useTranslation();
  if (refusals.length === 0) return null;
  const line = (refusal: TapRefusal) => {
    const key = refusalKey(refusal);
    if (key == null) return refusal.kind === 'other' ? refusal.title : '';
    const names = notSentNames(refusal, read);
    const guest = names.guest;
    const who =
      guest == null
        ? ''
        : refusal.kind === 'replaced' && guest.name != null
          ? t('service.room.seatNamed', { seat: guest.seat, name: guest.name })
          : seatName(t, guest);

    return t(key, {
      who,
      by: 'by' in refusal ? refusal.by : '',
      item: names.item ?? t('service.floor.chefsChoiceInSentence'),
      instead: names.instead ?? t('service.floor.chefsChoiceInSentence'),
      name: 'name' in refusal ? refusal.name : '',
      count: UNDO_MINUTES,
    });
  };

  return (
    <div className="flr-card flr-notsent" role="alert">
      <p className="flr-strong">{t('service.notSent.heading')}</p>
      {refusals.map((refusal, i) => (
        <p key={i}>{line(refusal)}</p>
      ))}
      <button type="button" className="flr-button" onClick={onDismiss}>
        {t('service.floor.dismiss')}
      </button>
    </div>
  );
}

function WordLine({ shape, said }: { shape: Shape; said: string }) {
  return (
    <span className="flr-word">
      {shape === 'clock' ? (
        <Glyph name="clock" size={14} weight={2.2} className="flr-clock" />
      ) : (
        <span className={`flr-shape is-${shape}`} aria-hidden="true" />
      )}
      <span>{said}</span>
    </span>
  );
}

function FlagWords({ guest }: { guest: ServiceGuestRead }) {
  const { t } = useTranslation();
  const { allergens, allergenOther, diet, dietOther } = guest.flags;
  const words = [
    ...allergens.map((code) => t(`guestNeeds.allergen.${code}`)),
    ...(allergenOther == null ? [] : [allergenOther]),
    ...diet.map((code) => t(`guestNeeds.dietName.${code}`)),
    ...(dietOther == null ? [] : [dietOther]),
  ];

  return words.map((word) => (
    <p key={word} className="flr-flag">
      <Glyph name="alert" size={13} />
      <span>{word}</span>
    </p>
  ));
}

function Group({
  group,
  current,
  onOpen,
}: {
  group: FloorGroup;
  current: string | null;
  onOpen: (key: string) => void;
}) {
  const { t } = useTranslation();

  if (group.kind === 'noSection')
    return (
      <p className="flr-none">
        <Glyph name="user" className="flr-quiet" />
        <span>{noSectionLine(t, group.lead)}</span>
      </p>
    );

  return (
    <section className="flr-part">
      <h2>
        {group.kind === 'other'
          ? t('service.floor.other')
          : t('service.floor.yours', { section: group.section.name })}
      </h2>
      <ul className="flr-rows">
        {group.tables.map((table) => (
          <li key={table.key}>
            <Row
              table={table}
              other={group.kind === 'other'}
              current={current === table.key}
              onPress={() => onOpen(table.key)}
            />
          </li>
        ))}
      </ul>
    </section>
  );
}

function Row({
  table,
  other,
  current,
  onPress,
}: {
  table: FloorTable;
  other: boolean;
  current: boolean;
  onPress: () => void;
}) {
  const { t } = useTranslation();
  const served = t('service.floor.servedCount', { n: table.served, count: table.ordered });
  const covers = t('service.floor.covers', { count: table.covers });
  const name = tableName(t, table);
  const said = [
    name,
    wordSaid(t, table),
    served,
    covers,
    ...(table.flagged.length > 0
      ? [t('service.floor.flaggedSaid', { count: table.flagged.length })]
      : []),
    ...(other && table.section != null ? [table.section.name] : []),
  ].join(', ');

  return (
    <button
      type="button"
      className="flr-row"
      aria-label={said}
      aria-current={current ? 'true' : undefined}
      onClick={onPress}
    >
      <span className="flr-row-lines">
        <span className="flr-wrap">
          <span className="flr-name">{name}</span>
          {other && table.section != null && (
            <span className="flr-quiet">{table.section.name}</span>
          )}
        </span>
        <WordLine shape={SHAPE_OF_WORD[table.word]} said={wordSaid(t, table)} />
        <span className="flr-wrap flr-quiet">
          <span>{served}</span>
          <span>{covers}</span>
          {table.flagged.length > 0 && (
            <span className="flr-flag">
              <Glyph name="alert" size={13} />
              <span>{t('service.floor.flagged', { count: table.flagged.length })}</span>
            </span>
          )}
        </span>
      </span>
      <Glyph name="chevron" size={20} />
    </button>
  );
}

function stageOf(t: TFunction, guest: ServiceGuestRead): { shape: Shape; said: string } {
  if (guest.order?.held === true) return { shape: 'hatched', said: t('service.held') };
  if (guest.order != null)
    return {
      shape: SHAPE_OF_STAGE[guest.order.stage],
      said: t(`service.stage.${guest.order.stage}`),
    };

  // No order and no reason: they have arrived and nothing is fired for the table.
  if (guest.noOrder == null) return { shape: 'grey', said: t('service.floor.word.notFiredYet') };

  return { shape: 'dashed', said: t(`service.noOrder.${guest.noOrder}`) };
}

type Choose = (order: ServiceOrderRead, guest: string, choice: HeldChoice) => void;
type SendBackPress = (plate: ServicePlateRead, guest: string, button: HTMLElement) => void;

function TableView({
  read,
  table,
  wide,
  freshness,
  keptOn,
  heading,
  onClose,
  onChoose,
  onSendBack,
  notSent,
  undoLine,
  answerRefused,
  onAnswer,
}: {
  answerRefused: string | null;
  onAnswer: (press: AnswerPress) => void;
  notSent: React.ReactNode;
  undoLine: React.ReactNode;
  read: FloorRead;
  table: FloorTable;
  wide: boolean;
  freshness: Freshness;
  keptOn: Set<string | undefined>;
  heading: React.RefObject<HTMLHeadingElement | null>;
  onClose: () => void;
  onChoose: Choose;
  onSendBack: SendBackPress;
}) {
  const { t } = useTranslation();
  const { flagged, trays } = table;
  const section = sectionName(t, table.section);
  const Title = wide ? 'h2' : 'h1';

  return (
    <>
      <div className="flr-head">
        {!wide && (
          <button type="button" className="flr-back" onClick={onClose}>
            <Glyph name="back" size={22} />
            <span>{t('service.floor.back')}</span>
          </button>
        )}
        <Title ref={heading} className="flr-title" tabIndex={-1}>
          {tableName(t, table)}
        </Title>
        <WordLine shape={SHAPE_OF_WORD[table.word]} said={wordSaid(t, table)} />
        <p className="flr-quiet">
          {t('service.floor.header', {
            covers: t('service.floor.covers', { count: table.covers }),
            section,
          })}
        </p>
        <Strip freshness={freshness} />
      </div>
      {notSent}
      {undoLine}
      {flagged.length > 0 && (
        <section className="flr-part">
          <h3>{t('service.floor.flaggedGuests')}</h3>
          {flagged.map((guest) => (
            <div key={guest.id} className="flr-flagged">
              <p className="flr-wrap">
                <span className="flr-strong">{seatName(t, guest)}</span>
                {guest.name != null && (
                  <span className="flr-quiet">{t('service.floor.seat', { seat: guest.seat })}</span>
                )}
              </p>
              <FlagWords guest={guest} />
              {guest.order != null && <p>{itemsOf(t, guest.order)}</p>}
              <WordLine {...stageOf(t, guest)} />
            </div>
          ))}
        </section>
      )}
      {trays.length > 0 && (
        <section className="flr-part">
          <h3>{t('service.floor.trays')}</h3>
          {trays.map((tray) => (
            <p key={tray.id} className="flr-card">
              {t('service.floor.tray', {
                waiter: tray.waiter ?? t('service.unnamed'),
                plates: t('service.floor.plates', { count: tray.plates }),
                stage: tray.stage == null ? '' : t(`service.stage.${tray.stage}`),
              })}
            </p>
          ))}
        </section>
      )}
      <section className="flr-part">
        <h3>{t('service.floor.seats')}</h3>
        <AnswerRefused line={answerRefused} />
        <ul className="flr-seats">
          {table.guests.map((guest) => (
            <li key={guest.id}>
              <Seat
                guest={guest}
                read={read}
                table={table}
                keptOn={keptOn}
                onAnswer={onAnswer}
                onChoose={onChoose}
                onSendBack={onSendBack}
              />
            </li>
          ))}
        </ul>
      </section>
      <p className="flr-card flr-strong">
        {table.people.length === 0
          ? t('service.floor.onItNobody', { section })
          : t('service.floor.onIt', {
              section,
              people: table.people.map((one) => one.name).join(', '),
            })}
      </p>
    </>
  );
}

function Seat({
  guest,
  read,
  table,
  keptOn,
  onAnswer,
  onChoose,
  onSendBack,
}: {
  onAnswer: (press: AnswerPress) => void;
  guest: FloorGuest;
  read: FloorRead;
  table: FloorTable;
  keptOn: Set<string | undefined>;
  onChoose: Choose;
  onSendBack: SendBackPress;
}) {
  const { t } = useTranslation();
  const order = guest.order;
  const name = seatName(t, guest);
  const held = order?.held === true ? order : null;
  const course = read.courses.find((one) => one.course.id === table.courseId);
  const item = (key: string) => course?.items.find((one) => one.key === key);
  const anyReady = order?.items.some((one) => one.state === 'ready') ?? false;
  const readyIn = held?.holding.map((key) => item(key)?.readyIn).find((n) => n != null);
  const sendable = (plate: ServicePlateRead) => table.mayWrite && plate.stage === 'served';
  const owedBack = owesSentBack(guest);
  const nameId = useId();
  const nameLine = useRef<HTMLElement | null>(null);
  const focusHere = useRef(false);
  const [changing, setChanging] = useState<string | null>(null);
  const asks = seatAsks(read, table, guest.id);
  const asked = asks.filter((one) => one.answer == null);
  const askedHere = asked.filter((one) => one.course.course.id === table.courseId);
  const runOut = (held?.waitingForChoice ?? []).filter(
    (key) => !askedHere.some((one) => one.item.key === key),
  );
  const choosing =
    table.mayWrite &&
    (asked.length > 0 || asks.some((one) => one.answer != null && seatAskKey(one) === changing));
  const Name = choosing ? 'h4' : 'span';

  // A pressed choice, Change or Cancel leaves the page with the focus on it, which the browser drops to the body.
  useEffect(() => {
    if (focusHere.current && document.activeElement === document.body) nameLine.current?.focus();
  });

  const sendBack = (plate: ServicePlateRead) => (
    <button
      type="button"
      className="flr-button"
      onClick={(event) => onSendBack(plate, name, event.currentTarget)}
    >
      {t('service.floor.sendBack')}
    </button>
  );
  const waiting = <span className="flr-chip">{t('service.waitingToSend')}</span>;

  return (
    <div
      className="flr-seat"
      onFocus={() => {
        focusHere.current = true;
      }}
      onBlur={() => {
        focusHere.current = false;
      }}
    >
      <span className="flr-badge" aria-hidden="true">
        {guest.seat}
      </span>
      <div className="flr-seat-lines">
        <div className="flr-wrap">
          <Name
            id={nameId}
            ref={(line: HTMLElement | null) => {
              nameLine.current = line;
            }}
            className="flr-strong"
            tabIndex={-1}
          >
            {name}
          </Name>
          {guest.name != null && (
            <span className="flr-quiet">{t('service.floor.seat', { seat: guest.seat })}</span>
          )}
        </div>
        <FlagWords guest={guest} />
        {order != null && <p>{itemsOf(t, order)}</p>}
        <p className="flr-wrap">
          <WordLine {...stageOf(t, guest)} />
          {orderWaits(guest, keptOn) && waiting}
        </p>
        <AskedAt
          asks={asks}
          who={name}
          nameId={nameId}
          mayWrite={table.mayWrite}
          changing={changing}
          setChanging={setChanging}
          onAnswer={onAnswer}
        />
        {held != null && (
          <>
            {runOut.map((key) => (
              <RunOutLine key={key} item={heldItem(t, item(key), key)} asking={false} />
            ))}
            {runOut.length === 0 && askedHere.length === 0 && (
              <p className="flr-quiet">
                {[
                  held.holding.map((key) => heldItem(t, item(key), key)).join(', '),
                  ...(readyIn == null ? [] : [t('service.readyIn', { minutes: readyIn })]),
                ].join(' · ')}
              </p>
            )}
            {!table.mayWrite && held.choice != null && (
              <p className="flr-strong">{t(`service.choice.${held.choice}`)}</p>
            )}
            {table.mayWrite && (
              <div className="flr-wrap">
                {HELD_CHOICES.filter((choice) => choice !== 'whatsReadyNow' || anyReady).map(
                  (choice) => (
                    <button
                      key={choice}
                      type="button"
                      className="flr-button flr-choice"
                      aria-pressed={held.choice === choice}
                      onClick={() => onChoose(held, name, choice)}
                    >
                      {held.choice === choice && <Glyph name="tick" size={16} />}
                      <span>{t(`service.choice.${choice}`)}</span>
                    </button>
                  ),
                )}
              </div>
            )}
            {keptOn.has(held.id) && waiting}
          </>
        )}
        {order != null && !owedBack && sendable(order) && sendBack(order)}
        {guest.owed.map((plate) => {
          const last = plate.sentBack.at(-1);

          return (
            <div key={plate.id} className="flr-owed">
              <p>
                {[
                  ...(plate.courseId === table.courseId
                    ? []
                    : [
                        read.courses.find((c) => c.course.id === plate.courseId)?.course.name ?? '',
                      ]),
                  t(`service.owed.${plate.owedReason ?? 'toFollow'}`),
                  ...(plate.owedReason === 'sentBack' && last != null
                    ? [t(`service.sentBack.${last.reason}`)]
                    : []),
                  itemsOf(t, plate),
                ].join(' · ')}
              </p>
              <p className="flr-wrap">
                <WordLine
                  shape={SHAPE_OF_STAGE[plate.stage]}
                  said={t(`service.stage.${plate.stage}`)}
                />
                {keptOn.has(plate.id) && waiting}
              </p>
              {sendable(plate) && sendBack(plate)}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function SendBackSheet({
  sending,
  lead,
  onCancel,
  onSend,
}: {
  sending: SendingBack;
  lead: string | null;
  onCancel: () => void;
  onSend: (reason: SentBackReason) => void;
}) {
  const { t } = useTranslation();
  const [reason, setReason] = useState<SentBackReason | null>(null);
  const dialog = useRef<HTMLDivElement>(null);
  const title = useRef<HTMLHeadingElement>(null);

  useDialogKeys(dialog, onCancel, false);
  useEffect(() => title.current?.focus(), []);

  return (
    <>
      <div className="flr-scrim" aria-hidden="true" onClick={onCancel} />
      <div
        ref={dialog}
        className="flr-sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby="flr-sheet-title"
      >
        <h2 id="flr-sheet-title" ref={title} tabIndex={-1}>
          {t('service.floor.sendBackTitle', { items: itemsInSentence(t, sending.plate) })}
        </h2>
        <p className="flr-quiet">
          {t('service.floor.sendBackWho', { guest: sending.guest, table: sending.table })}
        </p>
        <div role="radiogroup" aria-labelledby="flr-sheet-title" className="flr-reasons">
          {SENT_BACK_REASONS.map((one) => (
            <label key={one} className="flr-reason">
              <input
                type="radio"
                name="flr-reason"
                checked={reason === one}
                onChange={() => setReason(one)}
              />
              <span>
                <span className="flr-strong">{t(`service.sentBack.${one}`)}</span>
                {one === 'allergyConcern' && (
                  <span className="flr-quiet flr-reason-hint">
                    {lead == null
                      ? t('service.floor.alertsTheLead')
                      : t('service.floor.alertsLead', { lead })}
                  </span>
                )}
              </span>
            </label>
          ))}
        </div>
        <div className="flr-sheet-actions">
          <button type="button" className="flr-button" onClick={onCancel}>
            {t('service.floor.cancel')}
          </button>
          <button
            type="button"
            className="flr-button flr-primary"
            disabled={reason == null}
            onClick={() => reason != null && onSend(reason)}
          >
            {t('service.floor.sendBack')}
          </button>
        </div>
      </div>
    </>
  );
}

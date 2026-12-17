import { ApiError, refusalSaid } from '@soirely/api-client';
import {
  type AskCount,
  type Freshness,
  type RunOutGuest,
  type RunOutPanelRead,
  type RunOutSnapshot,
  type ServiceFlags,
  formatTimeOfDay,
  freshnessKey,
  isRunOutReadRefusal,
  type runOutReads,
  showsStrip,
} from '@soirely/domain';
import type { TFunction } from 'i18next';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { api } from '../../../api.ts';
import { ActionPair } from '../../../components/ActionPair.tsx';
import { Glyph } from '../../../components/Glyph.tsx';
import { useDialogKeys } from '../../../dialogFocus.ts';
import { dateLocale } from '../../../i18n/index.ts';
import { itemName } from './howItsGoingRead.ts';
import {
  type BulkRow,
  type ChangedGuest,
  type ChooseOption,
  type RunOutTarget,
  bulkKey,
  bulkRows,
  chooseOptions,
  staysAsked,
} from './runOutChoice.ts';
import './runOut.css';

type Seen =
  | { kind: 'loading' | 'unloaded' }
  | { kind: 'refused'; line: string }
  | ({ kind: 'shown' } & RunOutSnapshot);

/** The choice panel for an item run out (sc-59384): docked at 520 beside the room, a dialog that gives focus back to what opened it. */
export function RunOutPanel({
  eventId,
  target,
  reads,
  online,
  freshness,
  onClose,
  onChanged,
  onAvailable,
}: {
  eventId: string;
  target: RunOutTarget;
  reads: ReturnType<typeof runOutReads>;
  online: boolean;
  freshness: Freshness;
  onClose: () => void;
  onChanged: () => void;
  onAvailable: (said: string) => void;
}) {
  const { t } = useTranslation();
  const box = useRef<HTMLDivElement>(null);
  const idle = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const focusTo = useRef('');
  const { course: courseId, item: itemKey } = target;
  const lastRead = useRef(0);
  const [seen, setSeen] = useState<Seen>(() => {
    if (online) return { kind: 'loading' };
    const cached = reads.cached({ courseId, item: itemKey });
    return cached == null ? { kind: 'unloaded' } : { kind: 'shown', ...cached };
  });
  const [refused, setRefused] = useState('');
  const [say, setSay] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState<BulkRow | null>(null);
  const [choosing, setChoosing] = useState<string | null>(null);
  const inner = confirm != null || choosing != null;
  const item = itemName(t, seen.kind === 'shown' ? seen.read.item.name : target.name);

  const read = useCallback(
    async (fresh = false) => {
      const request = ++lastRead.current;
      try {
        const next = await reads.read({ courseId, item: itemKey }, fresh);
        if (request !== lastRead.current) return;
        setSeen({ kind: 'shown', ...next });
      } catch (error) {
        if (request !== lastRead.current) return;
        const authoritative = isRunOutReadRefusal(error);
        setSeen((was) =>
          was.kind === 'shown' && !authoritative
            ? was
            : { kind: 'refused', line: refusedLine(t, error, null) ?? t('service.going.failed') },
        );
      }
    },
    [courseId, itemKey, reads, t],
  );

  const invalidateRead = useCallback(() => {
    lastRead.current++;
  }, []);

  useEffect(() => {
    if (!online) return;
    const first = setTimeout(() => {
      setRefused('');
      void read();
    }, 0);

    return () => {
      clearTimeout(first);
      invalidateRead();
    };
  }, [invalidateRead, online, read]);

  useDialogKeys(inner ? idle : box, onClose, inner || busy);
  useEffect(() => heading.current?.focus(), []);
  useEffect(() => {
    if (focusTo.current === '' || inner) return;
    const to = document.querySelector<HTMLElement>(focusTo.current) ?? heading.current;
    to?.focus();
    focusTo.current = '';
  });

  function refuse(line: string): void {
    setRefused(line);
    setSay(line);
  }

  function offline(doing: 'replace' | 'ask' = 'replace'): boolean {
    if (online) return false;
    refuse(t(`service.needsConnection.${doing}`));

    return true;
  }

  async function send(
    write: () => Promise<string>,
    guest: { name: string } | null,
    focus: string,
  ): Promise<void> {
    setBusy(true);
    try {
      const said = await write();
      setRefused('');
      setSay(said);
    } catch (error) {
      refuse(refusedLine(t, error, guest) ?? t('service.going.failed'));
    } finally {
      setBusy(false);
    }
    focusTo.current = focus;
    onChanged();
    await read(true);
  }

  function pressBulk(row: BulkRow): void {
    if (offline(row.kind === 'ask' ? 'ask' : 'replace')) return;
    setRefused('');
    setConfirm(row);
  }

  function confirmBulk(row: BulkRow): void {
    setConfirm(null);
    if (offline(row.kind === 'ask' ? 'ask' : 'replace')) {
      focusTo.current = `[data-bulk="${bulkKey(row)}"]`;
      return;
    }
    if (row.kind === 'ask') {
      void send(
        async () => {
          const answer = await api.askRunOut(
            eventId,
            target.course,
            { item: target.item, guest: null },
            crypto.randomUUID(),
          );

          return t('service.going.runOut.saidAsk', { count: answer.asked });
        },
        null,
        '#rout-title',
      );
      return;
    }
    void send(
      async () => {
        const answer = await api.replaceRunOut(
          eventId,
          target.course,
          { item: target.item, with: row.with, guest: null },
          crypto.randomUUID(),
        );

        return t('service.going.runOut.saidBulk', {
          choice: bulkLabel(t, row, item),
          count: answer.changed,
        });
      },
      null,
      '#rout-title',
    );
  }

  function askOne(guest: RunOutGuest): void {
    const focus = `[data-choose-for="${guest.guestId}"]`;
    if (offline('ask')) return;
    setRefused('');
    void send(
      async () => {
        await api.askRunOut(
          eventId,
          target.course,
          { item: target.item, guest: guest.guestId },
          crypto.randomUUID(),
        );

        return t('service.going.runOut.saidAskOne', { name: guest.name });
      },
      guest,
      focus,
    );
  }

  function pressChoose(guestId: string): void {
    if (offline()) return;
    setRefused('');
    setChoosing(guestId);
  }

  function choose(guest: RunOutGuest, option: ChooseOption): void {
    setChoosing(null);
    const focus = `[data-choose-for="${guest.guestId}"]`;
    if (offline()) {
      focusTo.current = focus;
      return;
    }
    void send(
      async () => {
        await api.replaceRunOut(
          eventId,
          target.course,
          { item: target.item, with: option.with, guest: guest.guestId },
          crypto.randomUUID(),
        );

        return option.with == null
          ? t('service.going.runOut.saidWithout', { name: guest.name, item })
          : t('service.going.runOut.saidNow', {
              name: guest.name,
              item: itemName(t, option.name),
            });
      },
      guest,
      focus,
    );
  }

  async function markAvailable(): Promise<void> {
    if (!online) {
      refuse(t('service.needsConnection.markAvailable', { item }));
      return;
    }
    setBusy(true);
    try {
      await api.markItemAvailable(eventId, target.course, target.item, crypto.randomUUID());
      invalidateRead();
      reads.forget({ courseId, item: itemKey });
      onChanged();
      onAvailable(t('service.going.runOut.saidAvailable', { item }));
    } catch (error) {
      refuse(refusedLine(t, error, null) ?? t('service.going.failed'));
      onChanged();
      await read(true);
    } finally {
      setBusy(false);
    }
  }

  const panel = seen.kind === 'shown' ? seen.read : null;
  const panelFreshness =
    freshness.state === 'noConnection' && seen.kind === 'shown'
      ? { ...freshness, asOf: seen.asOf }
      : freshness;
  const unloaded = seen.kind === 'unloaded' || (!online && seen.kind === 'loading');
  const everyone = [...(panel?.waiting ?? []), ...(panel?.changed ?? [])];
  const chosen = everyone.find((one) => one.guestId === choosing) ?? null;

  return (
    <>
      <div className="rout-scrim" aria-hidden="true" />
      <div
        ref={box}
        className="rout-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="rout-title"
        aria-busy={(online && seen.kind === 'loading') || undefined}
        tabIndex={-1}
      >
        <div className="rout-head">
          <div className="rout-head-words">
            <h2 id="rout-title" ref={heading} className="rout-title" tabIndex={-1}>
              <Glyph name="slash" size={22} />
              {t('service.going.runOut.title', { item })}
            </h2>
            {panel != null && <p className="hg-meta">{markedLine(t, panel)}</p>}
          </div>
          <button
            className="rout-close"
            type="button"
            aria-label={t('service.room.close')}
            onClick={onClose}
          >
            <Glyph name="clear" size={20} />
          </button>
        </div>
        <div className="rout-body">
          <Strip freshness={panelFreshness} />
          {(refused !== '' || seen.kind === 'refused') && (
            <div className="hg-refused" role="alert">
              <Glyph name={online ? 'slash' : 'wifiOff'} size={18} />
              <span>{refused !== '' ? refused : seen.kind === 'refused' ? seen.line : ''}</span>
            </div>
          )}
          {unloaded && (
            <section className="rout-part" aria-labelledby="rout-unloaded">
              <h3 id="rout-unloaded" className="rout-part-title rout-now">
                <Glyph name="slash" size={16} />
                {t('service.going.runOut.waiting', { count: target.waiting })}
              </h3>
              <p className="hg-meta">{t('service.going.runOut.unloaded')}</p>
            </section>
          )}
          {panel != null && (
            <>
              <AskCountLine asking={panel.asking} />
              <section className="rout-part" aria-labelledby="rout-bulk">
                <h3 id="rout-bulk" className="rout-part-title">
                  {t('service.going.runOut.everyone')}
                </h3>
                <ul className="rout-bulk-list">
                  {bulkRows(panel).map((row) => (
                    <li key={bulkKey(row)}>
                      {row.stands ? (
                        <div className="rout-stands">
                          <Glyph name="arrow" size={18} />
                          <span className="rout-stands-words">
                            <strong>{bulkLabel(t, row, item)}</strong>
                            <span>{t('service.going.runOut.stands')}</span>
                          </span>
                        </div>
                      ) : (
                        <button
                          className="rout-bulk"
                          type="button"
                          data-bulk={bulkKey(row)}
                          disabled={busy}
                          onClick={() => pressBulk(row)}
                        >
                          {bulkLabel(t, row, item)}
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              </section>

              <section className="rout-part" aria-labelledby="rout-waiting">
                <h3 id="rout-waiting" className="rout-part-title">
                  {t('service.going.runOut.waitingTitle', { count: panel.waiting.length })}
                </h3>
                {panel.waiting.length === 0 ? (
                  <p className="hg-meta">{t('service.going.runOut.nobodyWaiting')}</p>
                ) : (
                  <ul className="rout-guests">
                    {panel.waiting.map((guest) => (
                      <li key={guest.guestId} className="rout-guest">
                        <GuestWords guest={guest} />
                        <span className="rout-guest-acts">
                          <button
                            className="button rout-choose-for"
                            type="button"
                            data-choose-for={guest.guestId}
                            disabled={busy}
                            onClick={() => pressChoose(guest.guestId)}
                          >
                            {t('service.going.runOut.chooseFor', { name: guest.name })}
                          </button>
                          {guest.askedAt != null ? (
                            <span className="rout-asking">
                              <Glyph name="bubble" size={16} />
                              {t('service.going.runOut.asking')}
                            </span>
                          ) : (
                            <button
                              className="button"
                              type="button"
                              data-ask={guest.guestId}
                              disabled={busy}
                              onClick={() => askOne(guest)}
                            >
                              {t('service.going.runOut.askName', { name: guest.name })}
                            </button>
                          )}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              {panel.changed.length > 0 && (
                <section className="rout-part" aria-labelledby="rout-changed">
                  <h3 id="rout-changed" className="rout-part-title">
                    {t('service.going.runOut.alreadyChanged')}
                  </h3>
                  <ul className="rout-guests">
                    {panel.changed.map((guest) => (
                      <li key={guest.guestId} className="rout-guest rout-changed">
                        <span className="rout-guest-words">
                          <strong>{guest.name}</strong>
                          <span className="hg-meta">{whereLine(t, guest)}</span>
                          <span className="rout-now">
                            <Glyph name="tick" size={16} />
                            {nowLine(t, guest, item)}
                          </span>
                        </span>
                        {guest.canChoose && (
                          <button
                            className="hg-text-button"
                            type="button"
                            data-choose-for={guest.guestId}
                            disabled={busy}
                            onClick={() => pressChoose(guest.guestId)}
                          >
                            {t('service.going.runOut.chooseFor', { name: guest.name })}
                          </button>
                        )}
                      </li>
                    ))}
                  </ul>
                </section>
              )}
            </>
          )}
          {(panel != null || unloaded) && (
            <div className="rout-foot">
              <button
                className="button"
                type="button"
                disabled={busy}
                onClick={() => void markAvailable()}
              >
                {t('service.going.runOut.markAvailable')}
              </button>
            </div>
          )}
        </div>
      </div>

      {confirm != null && panel != null && (
        <ConfirmDialog
          row={confirm}
          item={item}
          staysAsked={staysAsked(panel, confirm)}
          onCancel={() => {
            setConfirm(null);
            focusTo.current = `[data-bulk="${bulkKey(confirm)}"]`;
          }}
          onGo={() => confirmBulk(confirm)}
        />
      )}
      {chosen != null && panel != null && (
        <ChooseDialog
          panel={panel}
          guest={chosen}
          item={item}
          onCancel={() => {
            setChoosing(null);
            focusTo.current = `[data-choose-for="${chosen.guestId}"]`;
          }}
          onPick={(option) => choose(chosen, option)}
        />
      )}
      <div className="visually-hidden" aria-live="polite">
        {say}
      </div>
    </>
  );
}

function Strip({ freshness }: { freshness: Freshness }) {
  const { t } = useTranslation();
  if (!showsStrip(freshness)) return null;
  const off = freshness.state === 'noConnection';

  return (
    <div className="rout-strip" role="status">
      {off ? (
        <Glyph name="wifiOff" size={16} />
      ) : (
        <span className="sf-status-dot" aria-hidden="true" />
      )}
      <span>
        {t(freshnessKey(freshness), {
          time:
            freshness.state === 'notStarted' ? '' : formatTimeOfDay(freshness.asOf, dateLocale()),
          count: off ? freshness.waiting : 0,
        })}
      </span>
    </div>
  );
}

/** "Choices at the table: {chosen} of {asked}" while anyone on the item is asked (sc-59426). */
export function AskCountLine({ asking }: { asking: AskCount | null | undefined }) {
  const { t } = useTranslation();
  if (asking == null) return null;

  return (
    <p className="rout-count">
      <Glyph name="bubble" size={16} />
      <span>
        {t('service.going.runOut.askCount', { chosen: asking.chosen, count: asking.asked })}
      </span>
    </p>
  );
}

function GuestWords({ guest }: { guest: RunOutGuest }) {
  const { t } = useTranslation();

  return (
    <span className="rout-guest-words">
      <strong>{guest.name}</strong>
      <span className="hg-meta">{whereLine(t, guest)}</span>
      <FlagTags flags={guest.flags} />
    </span>
  );
}

function FlagTags({ flags }: { flags: ServiceFlags }) {
  const { t } = useTranslation();
  const tags = [
    ...flags.allergens.map((code) => ({ kind: 'allergy', words: allergyWords(t, code) })),
    ...(flags.allergenOther == null
      ? []
      : [
          {
            kind: 'allergy',
            words: t('service.going.runOut.otherAllergy', { words: flags.allergenOther }),
          },
        ]),
    ...flags.diet.map((code) => ({ kind: 'diet', words: t(`guestNeeds.dietName.${code}`) })),
    ...(flags.dietOther == null ? [] : [{ kind: 'diet', words: flags.dietOther }]),
  ];
  if (tags.length === 0) return null;

  return (
    <span className="rout-flags">
      {tags.map((tag) => (
        <span key={tag.words} className="rout-flag" data-kind={tag.kind}>
          <Glyph name="flag" size={14} />
          {tag.words}
        </span>
      ))}
    </span>
  );
}

function ConfirmDialog({
  row,
  item,
  staysAsked,
  onCancel,
  onGo,
}: {
  row: BulkRow;
  item: string;
  staysAsked: boolean;
  onCancel: () => void;
  onGo: () => void;
}) {
  const { t } = useTranslation();
  const box = useRef<HTMLDivElement>(null);

  useDialogKeys(box, onCancel, false);
  useEffect(() => box.current?.focus(), []);

  return (
    <>
      <div className="dialog-scrim" aria-hidden="true" />
      <div
        ref={box}
        className="dialog rout-dialog"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="rout-confirm-title"
        aria-describedby={staysAsked ? 'rout-confirm-note' : undefined}
        tabIndex={-1}
      >
        <h2 id="rout-confirm-title" className="hg-dialog-title">
          {confirmTitle(t, row, item)}
        </h2>
        {staysAsked && (
          <p id="rout-confirm-note" className="hg-meta">
            {t('service.going.runOut.staysAsked')}
          </p>
        )}
        <ActionPair
          className="dialog-actions"
          dismiss={
            <button className="hg-text-button" type="button" onClick={onCancel}>
              {t('service.going.cancel')}
            </button>
          }
          confirm={
            <button className="button button-primary" type="button" onClick={onGo}>
              {bulkLabel(t, row, item)}
            </button>
          }
        />
      </div>
    </>
  );
}

function ChooseDialog({
  panel,
  guest,
  item,
  onCancel,
  onPick,
}: {
  panel: RunOutPanelRead;
  guest: RunOutGuest | ChangedGuest;
  item: string;
  onCancel: () => void;
  onPick: (option: ChooseOption) => void;
}) {
  const { t } = useTranslation();
  const box = useRef<HTMLDivElement>(null);

  useDialogKeys(box, onCancel, false);
  useEffect(() => box.current?.focus(), []);

  return (
    <>
      <div className="dialog-scrim" aria-hidden="true" />
      <div
        ref={box}
        className="dialog rout-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="rout-choose-title"
        tabIndex={-1}
      >
        <div className="rout-choose-head">
          <h2 id="rout-choose-title" className="hg-dialog-title">
            {t('service.going.runOut.chooseFor', { name: guest.name })}
          </h2>
          <span className="hg-meta">{whereLine(t, guest)}</span>
          <FlagTags flags={guest.flags} />
        </div>
        <ul className="rout-options" aria-labelledby="rout-choose-title">
          {chooseOptions(panel, guest).map((option) => (
            <li key={option.with ?? ''}>
              {option.refused == null ? (
                <button className="rout-bulk" type="button" onClick={() => onPick(option)}>
                  {option.kind === 'without'
                    ? t('service.going.runOut.without', { item })
                    : t('service.going.runOut.serve', { item: itemName(t, option.name) })}
                </button>
              ) : (
                <div className="rout-not-for">
                  <Glyph name="slash" size={18} />
                  <span className="rout-not-for-words">
                    <span className="rout-not-for-item">{itemName(t, option.name)}</span>
                    <strong>{notForLine(t, guest, option.refused)}</strong>
                    {option.refused.why === 'notStated' && (
                      <span className="hg-meta">
                        {t('service.going.runOut.notStated', { item: itemName(t, option.name) })}
                      </span>
                    )}
                  </span>
                </div>
              )}
            </li>
          ))}
        </ul>
        <button className="hg-text-button rout-cancel" type="button" onClick={onCancel}>
          {t('service.going.cancel')}
        </button>
      </div>
    </>
  );
}

function allergyWords(t: TFunction, code: string): string {
  return t('service.going.runOut.allergy', { allergen: t(`guestNeeds.allergen.${code}`) });
}

function notForLine(
  t: TFunction,
  guest: RunOutGuest,
  refused: NonNullable<ChooseOption['refused']>,
): string {
  const code = refused.why === 'allergen' ? refused.flag : guest.flags.allergens[0];
  const flag =
    code == null
      ? t('service.going.runOut.otherAllergy', { words: guest.flags.allergenOther ?? '' })
      : allergyWords(t, code);

  return t('service.going.runOut.notFor', { name: guest.name, flag });
}

function bulkLabel(t: TFunction, row: Pick<BulkRow, 'kind' | 'name'>, item: string): string {
  if (row.kind === 'ask') return t('service.going.runOut.askEach');

  return row.kind === 'without'
    ? t('service.going.runOut.without', { item })
    : t('service.going.runOut.serve', { item: itemName(t, row.name) });
}

function confirmTitle(t: TFunction, row: BulkRow, item: string): string {
  if (row.kind === 'ask')
    return row.covers > 0
      ? t('service.going.runOut.confirmAsk', { count: row.covers })
      : t('service.going.runOut.confirmAskLater');
  if (row.kind === 'without')
    return row.covers > 0
      ? t('service.going.runOut.confirmWithout', { item, count: row.covers })
      : t('service.going.runOut.confirmWithoutLater', { item });

  const substitute = itemName(t, row.name);

  return row.covers > 0
    ? t('service.going.runOut.confirmServe', { with: substitute, item, count: row.covers })
    : t('service.going.runOut.confirmServeLater', { with: substitute, item });
}

function whereLine(t: TFunction, guest: RunOutGuest): string {
  const table = guest.table?.name ?? null;
  if (table == null) return guest.seat == null ? '' : t('service.floor.seat', { seat: guest.seat });

  return guest.seat == null ? table : t('service.going.runOut.where', { table, seat: guest.seat });
}

function nowLine(t: TFunction, guest: ChangedGuest, item: string): string {
  return guest.with == null
    ? t('service.going.runOut.withoutNow', { item })
    : t('service.going.runOut.now', { item: itemName(t, guest.withName) });
}

function markedLine(t: TFunction, panel: RunOutPanelRead): string {
  const time = formatTimeOfDay(panel.runOut.at, dateLocale());
  const by = panel.runOut.by?.name;
  const station = panel.item.station?.name;

  return by == null || station == null
    ? t('service.going.runOut.markedAt', { time })
    : t('service.going.runOut.marked', { name: by, station, time });
}

function refusedLine(t: TFunction, error: unknown, guest: { name: string } | null): string | null {
  if (!(error instanceof ApiError)) return null;
  if (error.status === 403) return t('service.going.runOut.noManage');
  if (guest != null && error.is('plate_stage_invalid'))
    return t('service.going.runOut.dishing', { name: guest.name });

  return refusalSaid(error, t('service.going.failed'));
}

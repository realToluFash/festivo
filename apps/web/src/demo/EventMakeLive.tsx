import { useEffect, useId, useRef, useState } from 'react';

import { Glyph } from '../components/Glyph.tsx';
import { HostOneField } from '../components/HostOneField.tsx';
import { Ask, AskAlert } from '../components/SettingsParts.tsx';
import { type SmsLine, ctw } from './cannotText.ts';
import { type SampleEvent, ORGANISATION } from './events.ts';
import { type Offer, type Phase, LW, costOf, hostTyped, lw } from './makeLive.ts';
import { WhereGlyph } from './MessagesParts.tsx';
import { MW } from './messagesWords.ts';
import { rosterStoppedWhen } from './rosterStopped.ts';
import { RemindersTickBox } from './RemindersTick.tsx';
import { refusalWords } from './sendingStopped.ts';
import { StoppedNotice, StoppedRefusal } from './SendingStopped.tsx';
import './messagesWaits.css';
import './makeLive.css';

export const MAKING_MS = 600;

export interface MakeLiveProps {
  event: SampleEvent;
  phase: Phase;
  /** What the offer counts once the event is live; null makes no offer. */
  offer: Offer | null;
  /** The offer as Soirely counts it once the last country closes on Send them (sc-201616). */
  closedOffer?: Offer | null;
  /** Called as the event turns Live, with Host 1 as typed when it was asked. */
  onLive: (host: string | null) => void;
  onClose: () => void;
  onMadeLive: () => void;
  onSent: (offer: Offer) => void;
  onChangeDates: () => void;
  /** sc-156159: Soirely has stopped the organisation's messages, and the page knows. */
  stopped?: boolean;
}

const INVITE_REFUSAL = refusalWords('invitations', ORGANISATION);

/** Make live in the product's dialog (sc-3971): the question, then, once the event is live, the same dialog turned into the offer to send the invitations. */
export function MakeLiveAsk({
  event,
  phase: first,
  offer: opened,
  closedOffer = null,
  onLive,
  onClose,
  onMadeLive,
  onSent,
  onChangeDates,
  stopped = false,
}: MakeLiveProps) {
  const id = useId();
  const field = useRef<HTMLInputElement>(null);
  const timer = useRef<number | undefined>(undefined);
  const [phase, setPhase] = useState<Phase>(first);
  const [asksHost] = useState(event.hosts.length === 0);
  const [typed, setTyped] = useState('');
  const [blank, setBlank] = useState(first.at === 'ask' && first.blank);
  const [shut, setShut] = useState(false);
  const reachBlock = useRef<HTMLDivElement>(null);
  const offer = shut ? closedOffer : opened;
  const [refusals, setRefusals] = useState(0);
  const [ticked, setTicked] = useState(false);
  const [whatsAppTicked, setWhatsAppTicked] = useState(false);
  const asking = phase.at === 'ask' || phase.at === 'making';
  const told = phase.at === 'told' ? phase.why : null;
  const busy = phase.at === 'making' || phase.at === 'sending';
  const turned = !asking && told == null;

  useEffect(() => () => window.clearTimeout(timer.current), []);

  useEffect(() => {
    if (shut)
      reachBlock.current
        ?.closest('[role="alertdialog"]')
        ?.querySelector<HTMLElement>('h2')
        ?.focus();
  }, [shut]);

  function makeLive(): void {
    if (busy) return;

    const host = asksHost ? hostTyped(typed) : null;

    if (asksHost && host == null) {
      setBlank(true);
      field.current?.focus();
      return;
    }
    setPhase({ at: 'making' });
    timer.current = window.setTimeout(() => {
      onLive(host);
      if (offer == null) onMadeLive();
      else
        setPhase(
          offer.reached === 0 ? { at: 'cannot', why: 'nobody' } : { at: 'offer', failed: false },
        );
    }, MAKING_MS);
  }

  function send(): void {
    if (busy || offer == null) return;
    if (stopped) {
      setRefusals((was) => was + 1);
      return;
    }
    setPhase({ at: 'sending' });
    timer.current = window.setTimeout(() => {
      if (closedOffer == null) {
        onSent(offer);
        return;
      }
      setShut(true);
      setPhase({ at: 'cannot', why: 'nobody' });
    }, MAKING_MS);
  }

  const count = offer?.count ?? 0;
  const title =
    told === 'endPassed'
      ? LW.notMadeLive
      : told === 'changed'
        ? LW.changedElsewhere
        : asking
          ? lw.filled(LW.confirmTitle, { name: event.name })
          : phase.at === 'cannot'
            ? lw.many('cannotTitle', count)
            : lw.many('offerTitle', count);
  const line =
    told === 'endPassed'
      ? LW.endPassed
      : told === 'changed'
        ? LW.nowLive
        : asking
          ? LW.confirmLine
          : lw.filled(LW.isLive, { name: event.name });
  const cost = offer == null ? null : costOf(offer);
  const failed = (phase.at === 'ask' || phase.at === 'offer') && phase.failed;
  const verb =
    told === 'endPassed' ? LW.changeDates : asking ? LW.makeLive : lw.many('sendThem', count);
  const busyWord = phase.at === 'making' ? LW.making : LW.sending;
  const closes = phase.at === 'cannot' || told != null;
  const confirms = phase.at !== 'cannot' && told !== 'changed';

  return (
    <Ask
      title={title}
      line={line}
      told={told != null}
      red={false}
      titleFirst={turned}
      flat={!turned}
      first={asksHost && asking ? field : undefined}
      keepFirst
      describedBy={asksHost && asking ? `${id}-help` : undefined}
      failed={failed ? (asking ? LW.failed : LW.notSent) : undefined}
      keep={closes ? LW.close : LW.notYet}
      go={confirms ? verb : undefined}
      busy={busy ? busyWord : undefined}
      onKeep={onClose}
      onGo={told === 'endPassed' ? onChangeDates : asking ? makeLive : send}
    >
      {turned && stopped && phase.at === 'offer' && (
        <StoppedNotice organisation={ORGANISATION} when={rosterStoppedWhen(event.timeZone)} />
      )}
      {turned &&
        (phase.at === 'cannot' ? (
          <>
            <AskAlert>
              {cannotLine(phase.why, count, offer?.routes?.onlyEmailHelps === true)}
            </AskAlert>
            {phase.why === 'nobody' && offer?.routes?.line != null && (
              <div ref={reachBlock} role="alert">
                <OfferReach reach={offer.routes.line} />
              </div>
            )}
          </>
        ) : (
          cost != null && (
            <div className="ml-cost">
              {offer?.routes?.line != null && <OfferReach reach={offer.routes.line} />}
              {cost.credits != null && <p className="ml-credits">{cost.credits}</p>}
              {cost.either != null && (
                <p className="mg-waits-either">
                  <Glyph name="mail" size={15} weight={2} />
                  {cost.either}
                </p>
              )}
              {cost.waits?.map((line) => (
                <p key={line} className="mg-waits-line">
                  <Glyph name="clock" size={15} weight={2.2} />
                  {line}
                </p>
              ))}
              {cost.reminders != null && <p className="ml-credits">{cost.reminders}</p>}
              {cost.tick != null && (
                <RemindersTickBox
                  tick={cost.tick}
                  ticked={ticked}
                  onTick={setTicked}
                  disabled={phase.at === 'sending'}
                />
              )}
              {cost.whatsAppTick != null && (
                <RemindersTickBox
                  tick={cost.whatsAppTick}
                  ticked={whatsAppTicked}
                  onTick={setWhatsAppTicked}
                  disabled={phase.at === 'sending'}
                />
              )}
            </div>
          )
        ))}
      {refusals > 0 && phase.at === 'offer' && (
        <StoppedRefusal key={refusals} words={INVITE_REFUSAL} />
      )}
      {asksHost && asking && (
        <HostOneField
          id={id}
          host={{
            label: LW.host,
            value: typed,
            wrong: blank ? LW.hostEmpty : null,
            help: LW.hostExplainer,
            onType: (value) => {
              setTyped(value);
              setBlank(false);
            },
          }}
          field={field}
          readOnly={busy}
          onGo={makeLive}
        />
      )}
    </Ask>
  );
}

const NAMED = 2;

/** Who a text reaches and, by name, who it can't (sc-201616): two at most, then how many more. */
function OfferReach({ reach }: { reach: SmsLine }) {
  const more = reach.names.length - NAMED;

  return (
    <div className="ml-reach">
      <p className="ml-reach-line">
        <WhereGlyph where="sms" size={15} />
        {reach.line}
      </p>
      {reach.names.slice(0, NAMED).map((one) => (
        <p key={one.name}>{[one.name, ...one.why].join(' · ')}</p>
      ))}
      {more > 0 && <p>{ctw.many('andMore', more)}</p>}
    </div>
  );
}

function cannotLine(
  why: Extract<Phase, { at: 'cannot' }>['why'],
  count: number,
  onlyEmailHelps: boolean,
): string {
  if (why === 'forbidden') return LW.forbidden;
  if (why === 'notAvailable') return MW.failDeleted;

  return onlyEmailHelps ? ctw.many('noneReached', count) : lw.many('nobody', count);
}

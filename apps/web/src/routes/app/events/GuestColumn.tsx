import {
  ApiError,
  type ChangeNoticeScope,
  type CompanionSeat,
  GUEST_ANSWERS,
  GUEST_NAME_MAXIMUM,
  type GroupChoice,
  type Guest,
  type GuestAnswer,
  type GuestDetails,
  type GuestGroup,
  type GuestInvitationHow,
  type TaggedGuest,
  WHATSAPP_CONSENT_HOWS,
} from '@soirely/api-client';
import {
  GREET_AS_MAXIMUM,
  answeredAsHousehold,
  formatPhone,
  householdCount,
  householdRefused,
  invitationLine,
  type LimitRefusal,
  limitRefusalOf,
  listFormat,
  optOutLines,
  ownLanguageName,
  ownState,
  phoneE164,
  phoneFields,
  repliedRefusal,
} from '@soirely/domain';
import type { TFunction } from 'i18next';
import {
  type ReactNode,
  useEffect,
  useEffectEvent,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { useTranslation } from 'react-i18next';

import { api } from '../../../api.ts';
import { Glyph } from '../../../components/Glyph.tsx';
import { LimitRefusalDialog } from '../../../components/LimitRefusal.tsx';
import { Ask, CardStep, Head, RowWords } from '../../../components/SettingsParts.tsx';
import { dateLocale } from '../../../i18n/index.ts';
import { useHandOver } from '../../../layers.ts';
import { type Mesh } from '../../../mesh.ts';
import { offButton } from '../../../offButton.ts';
import { phoneProblemMessage } from '../../../phoneProblem.ts';
import { can, useSession } from '../../../session.ts';
import { TheirData } from '../settings/TheirData.tsx';
import { erasedWhen } from '../settings/theirData.ts';
import {
  ChoseNote,
  CompanionField,
  GreetAsField,
  GuestField,
  HouseholdSwitch,
  LanguageField,
  PhoneField,
  PlacesStepper,
} from './GuestFields.tsx';
import { Amber } from './Amber.tsx';
import {
  GuestEditRecoveryPanel,
  GuestEditRefreshPanel,
  type RefreshState,
} from './GuestEditRecoveryPanel.tsx';
import { recoverGuestEdit, type Values } from './guestEditRecovery.ts';
import { type HouseholdRefusal, householdRefusalOf } from './guestHousehold.ts';
import { GroupField } from './GuestGroups.tsx';
import { ReceiptRows } from './GuestReceipts.tsx';
import { RecordForm } from './GuestRecord.tsx';
import { AgreeForm } from './GuestWhatsApp.tsx';
import { whatsAppRowOf } from './whatsAppConsent.ts';
import { RemoveAsk, type Removing } from './GuestRemove.tsx';
import { choiceLine, groupRefusal, listOpen } from './guestGroups.ts';
import { type Copy, IconLead, Invitation } from './GuestInvitation.tsx';
import { languageNameInSentence } from '../settings/organisationDetails.ts';
import { type Replies, askAgainLine, closedLine, decideBy } from './guestReplyBy.ts';
import { TellSheet } from './TellGuests.tsx';
import { type InvitationEvent, whatsAppHref } from './whatsAppSend.ts';
import {
  type CompanionNeeds,
  CompanionNeedsSection,
  NeedsBlock,
  NeedsRefused,
  NeedsSection,
} from './GuestNeeds.tsx';
import { useNeedsOpen } from './guestNeeds.ts';
import {
  MOST_COMPANIONS,
  type Problem,
  type Problems,
  REPLY_KEY,
  type ReplyWord,
  type Typed,
  companionFieldWords,
  companionNameOrNull,
  companionPlacesSummary,
  companionShown,
  firstProblem,
  isListed,
  newGuestOf,
  problemsOf,
  replyDate,
  repliedKey,
  shownReply,
  staysBecause,
  violationProblems,
  NO_NEEDS,
  type NeedsProblems,
  type NeedsTyped,
  firstNeedsFailing,
  groupChanged,
  needsChips,
  needsFailingCount,
  needsInputOf,
  needsTypedOf,
  needsViolations,
  problemsByWho,
} from '@soirely/domain';

const SHOWN_COMPANIONS = 3;
const PIECES = [1, 2, 3, 4, 5, 6];

const MARK: Record<ReplyWord, string> = {
  coming: 'is-coming',
  maybe: 'is-maybe',
  notComing: 'is-not-coming',
  noReply: 'is-no-reply',
  held: 'is-held',
  notYetInvited: 'is-not-yet',
  walkIn: 'is-walk-in',
};

export function ReplyMark({
  reply,
  cover = false,
  size = cover ? 16 : 22,
}: {
  reply: ReplyWord;
  cover?: boolean;
  size?: 16 | 22;
}) {
  return (
    <span
      className={`gs-mark ${MARK[reply]}${size === 16 ? ' is-16' : ''}${cover ? ' on-cover' : ''}`}
      aria-hidden="true"
    >
      {reply === 'coming' && <Glyph name="tick" size={Math.round(size * 0.68)} weight={3.2} />}
      {reply === 'notComing' && <span className="gs-bar" />}
      {reply === 'maybe' && <Glyph name="question" size={Math.round(size * 0.8)} weight={2.8} />}
      {reply === 'walkIn' && <Door size={Math.round(size * 0.7)} />}
    </span>
  );
}

/** The door the Walk-in mark carries (spec §18.8): the shared glyphs have none. */
function Door({ size }: { size: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      aria-hidden="true"
      focusable="false"
      fill="none"
      stroke="currentColor"
      strokeWidth={2.2}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M4 21h16" />
      <path d="M6 21V4.5A1.5 1.5 0 0 1 7.5 3h9A1.5 1.5 0 0 1 18 4.5V21" />
      <path d="M14.5 12.5h.01" />
    </svg>
  );
}

export function MarkLead({ reply }: { reply: ReplyWord }) {
  return (
    <span className="gs-lead">
      <ReplyMark reply={reply} />
    </span>
  );
}

/** A guest's address on the list (sc-3773): opening it opens them beside the list. */
export function guestAddress(eventId: string, guestId: string): string {
  return `/app/events/${encodeURIComponent(eventId)}/guests?guest=${encodeURIComponent(guestId)}`;
}

type Pane =
  | { kind: 'loading' }
  | { kind: 'failed' }
  | { kind: 'notFound' }
  | { kind: 'guest'; tagged: TaggedGuest; gone?: boolean; recorded?: boolean }
  | { kind: 'edit'; tagged: TaggedGuest }
  | { kind: 'record'; tagged: TaggedGuest }
  | { kind: 'whatsApp'; tagged: TaggedGuest };

type Replace =
  | { kind: 'none' }
  | { kind: 'asking'; busy: boolean }
  | { kind: 'failed' }
  | { kind: 'replaced'; sent: boolean };

type Unmark =
  | { kind: 'none' }
  | { kind: 'unmarked' }
  | { kind: 'replied'; reply: GuestAnswer; at: string }
  | { kind: 'failed' };

/** The guest beside the list: their card, the wrong-person notice (sc-1526), Details (sc-3773), then Invitation for those who can add guests (sc-1526); or Edit in their place. */
export function GuestColumn({
  eventId,
  guestId,
  timeZone,
  event,
  replies,
  mesh,
  manages,
  guests,
  groups,
  country,
  stamp,
  invites,
  draft,
  flagged,
  conversationSection,
  seatSection,
  companionSeat,
  onSendInvitation,
  onSendReminder,
  onCopy,
  onLink,
  onReplace,
  onMark,
  onUnmark,
  asked,
  onAsked,
  onSentMarked,
  focus,
  onDirty,
  onAsk,
  onSaved,
  onChanged,
  onShown,
  onClose,
  backOnList,
  onRemove,
  onRemovedAlready,
}: {
  eventId: string;
  guestId: string;
  timeZone: string;
  /** What the WhatsApp invitation says (sc-26025). */
  event: InvitationEvent;
  replies: Replies;
  mesh: Mesh;
  manages: boolean;
  guests: readonly Guest[];
  groups: readonly GuestGroup[];
  country: string;
  /** Raised on each change published to the list; the guest is read again unless being edited. */
  stamp: number;
  invites: boolean;
  /** On a Draft, somebody who cannot add guests sees only why the marks are not theirs (sc-3788). */
  draft: boolean;
  /** Someone who opened this guest's link pressed Tell them; only ever true for those who can add guests. */
  flagged: boolean;
  /** sc-4025's Seat, under Reply; null without seating.read or anywhere to sit. */
  seatSection: ReactNode;
  conversationSection: ReactNode;
  companionSeat: ((id: string) => string) | null;
  /** Send invitation (sc-3971): New message on the invitation to this guest; null without messages.manage. */
  onSendInvitation: (() => void) | null;
  /** Send reminder (sc-3981): New message with this guest alone chosen; null without messages.manage or while the event cannot send. */
  onSendReminder: (() => void) | null;
  /** The whole link; refused 409 on a phase that does not invite. */
  onCopy: () => Promise<string>;
  /** The same link, read for Send on WhatsApp's address before any press, so a refusal says nothing. */
  onLink: () => Promise<string>;
  onReplace: () => Promise<void>;
  /** Mark as invited (sc-3788); refused 409 on a phase that does not invite. */
  onMark: (how: GuestInvitationHow) => Promise<TaggedGuest>;
  onUnmark: () => Promise<TaggedGuest>;
  /** "Sent to {name} on WhatsApp?" is open for this guest, kept by the page so a reload keeps it. */
  asked: boolean;
  onAsked: (open: boolean) => void;
  onSentMarked: () => void;
  focus: (...keys: string[]) => void;
  onDirty: (dirty: boolean) => void;
  /** Asks "Discard your changes?" and runs `then` only on Discard. */
  onAsk: (then: () => void) => void;
  onSaved: (guest: GuestDetails) => void;
  /** A change made from the details, not by Save: the list shows it with no Saved. */
  onChanged: (guest: GuestDetails) => void;
  /** Once the guest, or why they cannot be shown, first replaces the loading bones. */
  onShown: () => void;
  onClose: () => void;
  /** Reopened by Undo (sc-3774). */
  backOnList: boolean;
  /** Remove from the list; refused 404 when somebody removed them already. */
  onRemove: (guest: GuestDetails) => Promise<void>;
  onRemovedAlready: () => void;
}) {
  const { t } = useTranslation();
  const [pane, setPane] = useState<Pane>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const editing = useRef(false);
  const missed = useRef(false);
  const afterRead = useRef<string[] | null>(null);
  const read = useEffectEvent(() => {
    const keys = afterRead.current;

    afterRead.current = null;
    if (keys != null) focus(...keys);
  });
  const shown = pane.kind !== 'loading';
  const showing = useEffectEvent(onShown);

  useEffect(() => {
    editing.current = pane.kind === 'edit' || pane.kind === 'record' || pane.kind === 'whatsApp';
  });

  useEffect(() => {
    if (shown) showing();
  }, [shown]);

  useEffect(() => {
    if (editing.current) {
      missed.current = true;
      return;
    }
    let current = true;

    api.guest(eventId, guestId).then(
      (tagged) => {
        if (!current) return;
        setPane((was) => ({
          kind: 'guest',
          tagged,
          recorded:
            was.kind === 'guest' &&
            was.recorded === true &&
            was.tagged.guest.id === tagged.guest.id,
        }));
        read();
      },
      (error: unknown) => {
        if (!current) return;
        setPane((was) =>
          error instanceof ApiError && error.status === 404
            ? was.kind === 'guest'
              ? { ...was, gone: true }
              : { kind: 'notFound' }
            : was.kind === 'guest'
              ? was
              : { kind: 'failed' },
        );
        read();
      },
    );

    return () => {
      current = false;
    };
  }, [eventId, guestId, stamp, attempt]);

  if (pane.kind === 'loading') {
    return (
      <div className="desk-loading gs-bones" role="status" aria-busy="true">
        <span className="desk-unseen">{t('pending.loading')}</span>
        <span className="desk-sunk gs-bone-guest" aria-hidden="true" />
        <ul className="desk-rows gs-rows" aria-hidden="true">
          {[1, 2, 3].map((bone) => (
            <li key={bone} className="desk-row is-bones">
              <span className="desk-sunk gs-bone-icon" />
              <span className="desk-row-words">
                <span className={`desk-sunk is-title b${bone}`} />
                <span className={`desk-sunk is-line b${bone}`} />
              </span>
            </li>
          ))}
        </ul>
      </div>
    );
  }

  if (pane.kind === 'failed') {
    return (
      <div className="desk-failed gs-failed" role="alert">
        <h2 tabIndex={-1} data-focus="guest-heading">
          {t('guestList.loadFailed')}
        </h2>
        <p className="desk-line">{t('guestList.loadFailedLine')}</p>
        <button
          type="button"
          className="desk-text"
          onClick={() => {
            setPane({ kind: 'loading' });
            setAttempt((n) => n + 1);
          }}
        >
          {t('events.retry')}
        </button>
      </div>
    );
  }

  if (pane.kind === 'notFound') {
    return (
      <div className="gs-gone" role="alert">
        <h2 tabIndex={-1} data-focus="guest-heading">
          {t('guestList.notFound')}
        </h2>
        <p className="desk-line">{t('guestList.notFoundLine')}</p>
        <button type="button" className="gs-pill is-secondary" onClick={onClose}>
          {t('guestList.backToGuests')}
        </button>
      </div>
    );
  }

  if (pane.kind === 'edit') {
    const leave = (tagged: TaggedGuest): void => {
      onDirty(false);
      setPane({ kind: 'guest', tagged });
      if (missed.current) {
        missed.current = false;
        setAttempt((n) => n + 1);
      }
    };

    return (
      <EditForm
        eventId={eventId}
        tagged={pane.tagged}
        guests={guests}
        groups={groups}
        country={country}
        focus={focus}
        onDirty={onDirty}
        manages={manages}
        onLatest={(tagged) => {
          setPane({ kind: 'edit', tagged });
          onChanged(tagged.guest);
        }}
        onCancel={(dirty, refreshing) => {
          const back = () => {
            if (refreshing) {
              onDirty(false);
              setPane({ kind: 'loading' });
              setAttempt((n) => n + 1);
              return;
            }
            leave(pane.tagged);
            focus('edit');
          };

          if (dirty) onAsk(back);
          else back();
        }}
        onGone={() => {
          onDirty(false);
          setPane({ kind: 'notFound' });
          focus('guest-heading');
        }}
        onSaved={(tagged, changed) => {
          leave(tagged);
          if (changed) onSaved(tagged.guest);
          focus(tagged.guest.erasedAt == null ? 'edit' : 'guest-heading');
        }}
      />
    );
  }

  if (pane.kind === 'record') {
    const back = (tagged: TaggedGuest, recorded: boolean): void => {
      onDirty(false);
      setPane({ kind: 'guest', tagged, recorded });
      if (missed.current) {
        missed.current = false;
        setAttempt((n) => n + 1);
      }
    };

    return (
      <RecordForm
        eventId={eventId}
        tagged={pane.tagged}
        timeZone={timeZone}
        focus={focus}
        onDirty={onDirty}
        onCancel={(dirty) => {
          const leave = () => {
            back(pane.tagged, false);
            focus('record', 'record-not-yet', 'step');
          };

          if (dirty) onAsk(leave);
          else leave();
        }}
        onGone={() => {
          onDirty(false);
          setPane({ kind: 'notFound' });
          focus('guest-heading');
        }}
        onSaved={(tagged) => {
          back(tagged, true);
          onChanged(tagged.guest);
          focus('guest-heading');
        }}
      />
    );
  }

  if (pane.kind === 'whatsApp') {
    const back = (tagged: TaggedGuest): void => {
      setPane({ kind: 'guest', tagged });
      if (missed.current) {
        missed.current = false;
        setAttempt((n) => n + 1);
      }
    };

    return (
      <AgreeForm
        key={pane.tagged.guest.id}
        eventId={eventId}
        tagged={pane.tagged}
        focus={focus}
        onCancel={() => {
          back(pane.tagged);
          focus('whatsapp-agree');
        }}
        onGone={() => {
          setPane({ kind: 'notFound' });
          focus('guest-heading');
        }}
        onStale={() => {
          missed.current = true;
          afterRead.current = ['whatsapp-opted-out', 'guest-heading'];
          back(pane.tagged);
        }}
        onSaved={(tagged) => {
          back(tagged);
          onSaved(tagged.guest);
          focus('whatsapp');
        }}
      />
    );
  }

  return (
    <GuestView
      eventId={eventId}
      guest={pane.tagged.guest}
      recorded={pane.recorded === true}
      onRecord={() => {
        setPane({ kind: 'record', tagged: pane.tagged });
        focus(`answer-${GUEST_ANSWERS[0]}`);
      }}
      timeZone={timeZone}
      event={event}
      replies={replies}
      mesh={mesh}
      manages={manages}
      invites={invites}
      draft={draft}
      flagged={flagged}
      conversationSection={conversationSection}
      seatSection={seatSection}
      companionSeat={companionSeat}
      onSendInvitation={onSendInvitation}
      onSendReminder={onSendReminder}
      onCopy={onCopy}
      onLink={onLink}
      onReplace={onReplace}
      onMark={(how) =>
        onMark(how).then((tagged) => {
          setPane({ kind: 'guest', tagged });
          onChanged(tagged.guest);
        })
      }
      asked={asked}
      onAsked={onAsked}
      onSentMarked={onSentMarked}
      onReopen={() =>
        api.reopenGuestReplies(eventId, guestId).then((tagged) => {
          setPane({ kind: 'guest', tagged });
          onChanged(tagged.guest);
        })
      }
      onUnmark={() =>
        onUnmark().then(
          (tagged) => {
            setPane({ kind: 'guest', tagged });
            onChanged(tagged.guest);
          },
          (error: unknown) => {
            setAttempt((n) => n + 1);
            throw error;
          },
        )
      }
      focus={focus}
      onEdit={() => {
        setPane({ kind: 'edit', tagged: pane.tagged });
        focus('fullName');
      }}
      onAgree={() => {
        setPane({ kind: 'whatsApp', tagged: pane.tagged });
        focus(`agree-${WHATSAPP_CONSENT_HOWS[0]}`);
      }}
      backOnList={backOnList}
      onRemove={onRemove}
      onRemovedAlready={onRemovedAlready}
      onReadAgain={() =>
        api.guest(eventId, guestId).then((tagged) => {
          setPane({ kind: 'guest', tagged });
          onChanged(tagged.guest);
          return tagged.guest;
        })
      }
      gone={pane.gone === true}
      onNotFound={() => {
        setPane({ kind: 'notFound' });
        focus('guest-heading');
      }}
    />
  );
}

function companionDisplayName(t: TFunction, name: string | null, erased?: boolean): string {
  return erased === true ? t('theirData.erasedGuest') : (name ?? '');
}

function GuestView({
  eventId,
  guest,
  recorded,
  onRecord,
  timeZone,
  event,
  replies,
  mesh,
  manages,
  invites,
  draft,
  flagged,
  conversationSection,
  seatSection,
  companionSeat,
  onSendInvitation,
  onSendReminder,
  onCopy,
  onLink,
  onReplace,
  onMark,
  onUnmark,
  onReopen,
  asked,
  onAsked,
  onSentMarked,
  focus,
  onEdit,
  onAgree,
  backOnList,
  onRemove,
  onRemovedAlready,
  onReadAgain,
  gone,
  onNotFound,
}: {
  eventId: string;
  guest: GuestDetails;
  /** Just recorded by Record a reply (sc-3787): "Reply recorded." above the card. */
  recorded: boolean;
  onRecord: () => void;
  timeZone: string;
  event: InvitationEvent;
  replies: Replies;
  mesh: Mesh;
  manages: boolean;
  invites: boolean;
  draft: boolean;
  flagged: boolean;
  seatSection: ReactNode;
  conversationSection: ReactNode;
  companionSeat: ((id: string) => string) | null;
  /** Send invitation (sc-3971): New message on the invitation to this guest; null without messages.manage. */
  onSendInvitation: (() => void) | null;
  /** Send reminder (sc-3981): New message with this guest alone chosen; null without messages.manage or while the event cannot send. */
  onSendReminder: (() => void) | null;
  onCopy: () => Promise<string>;
  onLink: () => Promise<string>;
  onReplace: () => Promise<void>;
  onMark: (how: GuestInvitationHow) => Promise<void>;
  onUnmark: () => Promise<void>;
  /** Let them change their reply, once replies have closed (sc-3780). */
  onReopen: () => Promise<void>;
  asked: boolean;
  onAsked: (open: boolean) => void;
  onSentMarked: () => void;
  focus: (...keys: string[]) => void;
  onEdit: () => void;
  /** The guest agreed to WhatsApp (sc-3950): the column becomes its form. */
  onAgree: () => void;
  backOnList: boolean;
  onRemove: (guest: GuestDetails) => Promise<void>;
  onRemovedAlready: () => void;
  onReadAgain: () => Promise<GuestDetails>;
  /** Read again as not found, from another host's change: an open "Remove {full name}?" turns into the 404's refusal. */
  gone: boolean;
  onNotFound: () => void;
}) {
  const { t } = useTranslation();
  const heading = useId();
  const [copy, setCopy] = useState<Copy>({ kind: 'none' });
  const [replace, setReplace] = useState<Replace>({ kind: 'none' });
  const [linkNotice, setLinkNotice] = useState<ChangeNoticeScope | null>(null);
  const [marking, setMarking] = useState(false);
  const [markFailed, setMarkFailed] = useState(false);
  const [unmark, setUnmark] = useState<Unmark>({ kind: 'none' });
  const [reopening, setReopening] = useState<'busy' | 'failed' | null>(null);
  const [removing, setRemoving] = useState<Removing | null>(null);
  const session = useSession();
  const organisation = session.organisation;
  // A guest's request is answered by an Owner or an Admin, whatever their role on the event (sc-30193).
  const answers = can(session, 'organisation.manage');
  const erasedAt = guest.erasedAt ?? null;
  const acts = manages && erasedAt == null;
  const shown: Removing | null =
    gone && removing?.kind === 'asking' && !removing.busy ? { kind: 'gone' } : removing;
  const notFound = useEffectEvent(onNotFound);
  const [link, setLink] = useState<string | null>(null);
  const [linkTurn, setLinkTurn] = useState(0);
  const sends = acts && invites && guest.mobile != null;
  const fetchLink = useEffectEvent(onLink);

  useEffect(() => {
    if (replace.kind === 'replaced' && linkNotice == null) focus('replace');
  }, [replace.kind, linkNotice, focus]);

  useEffect(() => {
    if (gone && removing == null) notFound();
  }, [gone, removing]);

  // The address has to be whole before the press, so the link is read with the guest rather than on it.
  useEffect(() => {
    if (!sends) return;
    let current = true;

    fetchLink().then(
      (url) => current && setLink(url),
      () => undefined,
    );

    return () => {
      current = false;
    };
  }, [sends, linkTurn]);

  function copied(): void {
    onCopy().then(
      (url) => {
        const byHand = () => setCopy({ kind: 'byHand', url });

        if (navigator.clipboard == null) byHand();
        else navigator.clipboard.writeText(url).then(() => setCopy({ kind: 'copied' }), byHand);
      },
      () => setCopy({ kind: 'failed' }),
    );
  }

  function replaced(): void {
    setReplace({ kind: 'asking', busy: true });
    onReplace().then(
      () => {
        setCopy({ kind: 'none' });
        setLink(null);
        setLinkTurn((n) => n + 1);
        setReplace({ kind: 'replaced', sent: false });
        if (onSendInvitation == null) return;
        const scope: ChangeNoticeScope = { kind: 'link', guestId: guest.id };
        void api.untoldChanges(eventId, scope).then(
          (pending) => {
            if (pending.guests > 0) setLinkNotice(scope);
          },
          () => undefined,
        );
      },
      () => setReplace({ kind: 'failed' }),
    );
  }

  function marked(how: GuestInvitationHow): void {
    setMarkFailed(false);
    setUnmark({ kind: 'none' });
    onMark(how).then(
      () => {
        setMarking(false);
        setCopy({ kind: 'none' });
        focus('guest-heading');
      },
      (error: unknown) => {
        if (error instanceof ApiError && error.is('event_state_invalid')) setMarking(false);
        else setMarkFailed(true);
      },
    );
  }

  function sentOnWhatsApp(): Promise<void> {
    return onMark('whatsapp').then(
      () => {
        onAsked(false);
        setCopy({ kind: 'none' });
        onSentMarked();
      },
      (error: unknown) => {
        if (error instanceof ApiError && error.is('event_state_invalid')) onAsked(false);
        throw error;
      },
    );
  }

  function unmarked(): void {
    onUnmark().then(
      () => {
        setUnmark({ kind: 'unmarked' });
        focus('guest-heading');
      },
      (error: unknown) => {
        const refused = repliedRefusal(error);

        setUnmark(refused == null ? { kind: 'failed' } : { kind: 'replied', ...refused });
      },
    );
  }

  function removed(): void {
    setRemoving({ kind: 'asking', busy: true, failed: false });
    onRemove(guest).then(
      () => setRemoving(null),
      (error: unknown) =>
        setRemoving(
          error instanceof ApiError && error.status === 404
            ? { kind: 'gone' }
            : error instanceof ApiError && error.code === 'guest_arrived'
              ? { kind: 'stays', why: arrivedWhy(error) }
              : { kind: 'asking', busy: false, failed: true },
        ),
    );
  }

  const ask = () => setReplace({ kind: 'asking', busy: false });
  const added = new Intl.DateTimeFormat(dateLocale(), {
    month: 'short',
    day: 'numeric',
  }).format(new Date(guest.added.at));
  const names = guest.companions.map((one) => companionDisplayName(t, one.fullName, one.erased));
  const household = answeredAsHousehold(guest);
  const companionRows = guest.companions.map((companion, at) => (
    <li
      key={companion.id}
      className="desk-row"
      {...(companion.arrival != null && guest.arrival == null
        ? { tabIndex: -1, 'data-focus': `arrival-${companion.id}` }
        : {})}
    >
      <MarkLead reply={companion.state} />
      <div className="gs-row-words">
        <RowWords
          title={companionShown(t, guest.fullName, names, at)}
          lines={[
            companion.state === 'held'
              ? t('guestList.heldCompanion')
              : t('guestList.companionLine', { reply: t(REPLY_KEY[companion.state]) }),
            ...(companion.arrival == null ? [] : [t('guestList.arrived')]),
            ...(companionSeat == null ? [] : [companionSeat(companion.id)]),
          ]}
        />
        {companion.namedByGuest && (
          <span className="gs-named-by">{t('guestList.namedByGuest')}</span>
        )}
      </div>
    </li>
  ));
  const optOuts = optOutLines(guest);
  const dayOf = (at: string) => replyDate(at, timeZone, dateLocale());
  const whatsApp = optOuts.whatsApp == null ? whatsAppRowOf(t, guest, dayOf) : null;
  const replied =
    guest.repliedAt == null ? null : replyDate(guest.repliedAt, timeZone, dateLocale());
  const reply = shownReply(guest);
  const stays = staysBecause(guest);
  const notYet = reply === 'notYetInvited';
  const closed = notYet ? null : closedLine(t, guest, replies, manages, timeZone, dateLocale());
  const reopens = acts && !notYet && replies.closedOn != null && guest.repliesReopened == null;
  const records = acts && !notYet && !draft && !reopens;
  const recordedBy = guest.replyRecorded;
  const decides =
    askAgainLine(t, guest, dateLocale()) ?? decideBy(t, guest, replies.replyBy, dateLocale());
  const cardLine =
    (erasedAt == null
      ? null
      : t('theirData.erased', { when: erasedWhen(t, erasedAt, dateLocale(), session.timezone) })) ??
    closed ??
    (replied != null
      ? recordedBy != null
        ? t('guestList.recordedLine', {
            reply: t(REPLY_KEY[guest.reply]),
            name: recordedBy.by,
            how: t(`guestList.toldInLine.${recordedBy.how}`),
            date: replied,
          })
        : t(repliedKey(guest), {
            reply: t(REPLY_KEY[guest.reply]),
            date: replied,
          })
      : notYet
        ? manages && invites
          ? t('guestList.copyFirst')
          : null
        : invitationLine(t, guest, timeZone, dateLocale()));

  function reopen(): void {
    setReopening('busy');
    onReopen().then(
      () => {
        setReopening(null);
        focus('guest-heading');
      },
      () => setReopening('failed'),
    );
  }

  return (
    <div className="gs-guest">
      {replace.kind === 'replaced' && (
        <p className="gs-ok" role="status">
          <Glyph name="tick" size={17} weight={2.6} />
          {t(replace.sent ? 'guestList.linkReplacedSent' : 'guestList.linkReplaced', {
            name: guest.fullName,
          })}
        </p>
      )}
      {backOnList && (
        <p className="gs-ok" role="status">
          <Glyph name="tick" size={17} weight={2.6} />
          {t('guestList.backOnList')}
        </p>
      )}
      {unmark.kind === 'unmarked' && (
        <p className="gs-ok" role="status">
          <Glyph name="tick" size={17} weight={2.6} />
          {t('guestList.unmarked')}
        </p>
      )}
      {recorded && (
        <p className="gs-ok" role="status">
          <Glyph name="tick" size={17} weight={2.6} />
          {t('guestList.replyRecorded')}
        </p>
      )}
      <section
        className={`ev-card today-cover is-${mesh} gs-card is-guest`}
        aria-labelledby={heading}
      >
        <span className="ev-scrim" aria-hidden="true" />
        {PIECES.map((piece) => (
          <span key={piece} className={`desk-piece p${piece}`} aria-hidden="true" />
        ))}
        <div className="ev-card-inner gs-card-inner">
          <ul className="desk-glass-tags">
            <li className="desk-glass">
              <ReplyMark reply={reply} cover />
              {t(REPLY_KEY[reply])}
            </li>
            {guest.group != null && (
              <li className="desk-glass gg-pill">
                <span className="visually-hidden">{t('guestGroups.group')}: </span>
                {guest.group.name}
              </li>
            )}
          </ul>
          <h2 id={heading} className="gs-name" tabIndex={-1} data-focus="guest-heading">
            {guest.fullName}
          </h2>
          {cardLine != null && <p className="desk-on-card">{cardLine}</p>}
          {acts && invites && notYet && !asked && (
            <div className="ev-card-foot" data-focus="step">
              <CardStep label={t('guestList.markAsInvited')} onClick={() => setMarking(true)} />
            </div>
          )}
          {reopens && (
            <div className="ev-card-foot" data-focus="step">
              <CardStep
                label={t('guestList.letThemChange')}
                busy={reopening === 'busy'}
                onClick={reopen}
              />
            </div>
          )}
          {records && (guest.reply === 'noReply' || guest.repliesReopened != null) && (
            <div className="ev-card-foot" data-focus="step">
              <CardStep label={t('guestList.recordReply')} onClick={onRecord} />
            </div>
          )}
        </div>
      </section>
      {acts && flagged && <WrongPerson name={guest.fullName} heading={heading} onReplace={ask} />}
      {replace.kind === 'failed' && (
        <p className="desk-error gs-refused" role="alert">
          <Glyph name="alert" size={15} weight={2.2} />
          {t('guestList.notReplaced')}
        </p>
      )}
      {unmark.kind === 'replied' && (
        <p className="desk-error gs-refused" role="alert">
          <Glyph name="alert" size={15} weight={2.2} />
          {t('guestList.unmarkRefused', {
            name: guest.fullName,
            reply: t(REPLY_KEY[unmark.reply]),
            date: replyDate(unmark.at, timeZone, dateLocale()),
          })}
        </p>
      )}
      {reopening === 'failed' && (
        <p className="desk-error gs-refused" role="alert">
          <Glyph name="alert" size={15} weight={2.2} />
          {t('guestList.loadFailedLine')}
        </p>
      )}
      {unmark.kind === 'failed' && (
        <p className="desk-error gs-refused" role="alert">
          <Glyph name="alert" size={15} weight={2.2} />
          {t('guestList.loadFailedLine')}
        </p>
      )}
      {replied != null && (
        <section className="desk-block" aria-labelledby={`${heading}-reply`}>
          <Head
            level={3}
            title={<span id={`${heading}-reply`}>{t('guestList.replyHeading')}</span>}
          />
          <ul className="desk-rows gs-rows">
            <li className="desk-row">
              <MarkLead reply={guest.reply} />
              <RowWords
                title={t(REPLY_KEY[guest.reply])}
                lines={[
                  recordedBy != null
                    ? t('guestList.recordedOn', {
                        name: recordedBy.by,
                        how: t(`guestList.toldInLine.${recordedBy.how}`),
                        date: replied,
                      })
                    : ((guest.whatsAppReplySource == null ? decides : null) ??
                      t(repliedKey(guest, true), { date: replied })),
                ]}
              />
            </li>
            {household && (
              <li className="desk-row">
                <IconLead name="house" />
                <RowWords title={t('guestList.answeredAsHousehold')} />
              </li>
            )}
            {manages && guest.replyReceipts != null && (
              <ReceiptRows receipts={guest.replyReceipts} timeZone={timeZone} />
            )}
          </ul>
          {records && (
            <button type="button" className="desk-text" data-focus="record" onClick={onRecord}>
              {t('guestList.recordReply')}
            </button>
          )}
        </section>
      )}
      {household && (
        <section className="desk-block" aria-labelledby={`${heading}-household`}>
          <Head
            level={3}
            title={
              <span id={`${heading}-household`}>
                {t('guestList.householdHeading')}
                <span className="gs-group-count">
                  {' · '}
                  {t('guestList.householdComing', householdCount(guest))}
                </span>
              </span>
            }
          />
          <ul className="desk-rows gs-rows">
            <li className="desk-row">
              <MarkLead reply={ownState(guest)} />
              <RowWords
                title={guest.fullName}
                lines={[t('guestList.holderLine', { reply: t(REPLY_KEY[ownState(guest)]) })]}
              />
            </li>
            {companionRows}
          </ul>
        </section>
      )}
      {seatSection}
      <section className="desk-block" aria-labelledby={`${heading}-details`}>
        <Head level={3} title={<span id={`${heading}-details`}>{t('guestList.details')}</span>}>
          {acts && (
            <button type="button" className="desk-text" data-focus="edit" onClick={onEdit}>
              {t('guestList.edit')}
            </button>
          )}
        </Head>
        <ul className="desk-rows gs-rows">
          <li className={guest.greetAs == null ? 'desk-row is-none' : 'desk-row'}>
            <IconLead name="message" />
            <RowWords
              title={
                guest.greetAs == null
                  ? t('guestList.greetsByFullName')
                  : t('guestList.greetsThemAs', { greetAs: guest.greetAs })
              }
              lines={[t('guestList.greetAs')]}
            />
          </li>
          {acts && (
            <>
              <li className={guest.email == null ? 'desk-row is-none' : 'desk-row'}>
                <IconLead name="mail" />
                <RowWords
                  title={guest.email ?? t('guestList.none')}
                  lines={[t('guestList.emailAddress')]}
                />
              </li>
              {optOuts.email != null && (
                <OptOutRow
                  title={t('guestList.optedOutEmail', { date: dayOf(optOuts.email.at) })}
                  closes={optOuts.email.closes}
                />
              )}
              <li className={guest.mobile == null ? 'desk-row is-none' : 'desk-row'}>
                <IconLead name="phone" />
                <RowWords
                  title={guest.mobile == null ? t('guestList.none') : formatPhone(guest.mobile)}
                  lines={[t('guestList.mobileNumber')]}
                />
              </li>
              {optOuts.texts != null && (
                <OptOutRow
                  title={t('guestList.optedOutTexts', { date: dayOf(optOuts.texts.at) })}
                  closes={optOuts.texts.closes}
                />
              )}
              {optOuts.whatsApp != null && (
                <li className="desk-row" tabIndex={-1} data-focus="whatsapp-opted-out">
                  <IconLead name="whatsApp" />
                  <RowWords
                    title={t('guestList.optedOutWhatsApp', { date: dayOf(optOuts.whatsApp) })}
                    lines={[t('guestList.onlyTheGuest')]}
                  />
                </li>
              )}
              {whatsApp != null && (
                <li className="desk-row gs-whatsapp" tabIndex={-1} data-focus="whatsapp">
                  <IconLead name="whatsApp" />
                  <div className="gs-row-words">
                    <RowWords title={whatsApp.title} lines={[whatsApp.line]} />
                    {whatsApp.agree && (
                      <button
                        type="button"
                        className="desk-text gs-agree"
                        data-focus="whatsapp-agree"
                        onClick={onAgree}
                      >
                        {t('guestList.whatsAppGuestAgreed')}
                      </button>
                    )}
                  </div>
                </li>
              )}
              <li className={guest.language == null ? 'desk-row is-none' : 'desk-row'}>
                <IconLead name="globe" />
                <div className="gs-row-words">
                  <RowWords
                    title={
                      ownLanguageName(guest.language) ??
                      t('guestList.languageNotSetLine', {
                        language: languageNameInSentence(t, guest.organisationLanguage ?? 'en'),
                      })
                    }
                    lines={[t('language.label')]}
                  />
                  {guest.chosenLanguage != null && <ChoseNote chose={guest.chosenLanguage} />}
                </div>
              </li>
            </>
          )}
          {!household && (
            <>
              {guest.companions.length > 0 && (
                <li className="desk-row">
                  <IconLead name="users" />
                  <RowWords
                    title={companionPlacesSummary(t, guest.companions)}
                    lines={[t('guestList.placesFor')]}
                  />
                </li>
              )}
              {companionRows}
            </>
          )}
          {guest.arrival != null && (
            <li className="desk-row">
              <IconLead name="tick" />
              <RowWords title={t('guestList.arrived')} lines={[t('guestList.arrival')]} />
            </li>
          )}
          {manages && (
            <li className="desk-row">
              <IconLead name="user" />
              <RowWords
                title={
                  guest.added.by == null
                    ? added
                    : t('guestList.addedBy', { date: added, name: guest.added.by })
                }
                lines={[t('guestList.added')]}
              />
            </li>
          )}
        </ul>
        {acts && (
          <div className="gr-foot">
            {stays == null ? (
              <button
                type="button"
                className="gs-pill is-secondary"
                data-focus="remove"
                onClick={() => setRemoving({ kind: 'asking', busy: false, failed: false })}
              >
                {t('guestList.removeFromList')}
              </button>
            ) : (
              <p className="gr-stays">
                {t(
                  stays === 'arrived'
                    ? 'guestList.staysArrived'
                    : 'guestList.staysCompanionArrived',
                )}
              </p>
            )}
          </div>
        )}
      </section>
      {acts && (
        <NeedsBlock
          guest={guest}
          heading={heading}
          nameOf={(at) => companionShown(t, guest.fullName, names, at)}
          timeZone={timeZone}
        />
      )}
      {erasedAt == null && (manages || !draft) ? (
        <Invitation
          guest={guest}
          timeZone={timeZone}
          heading={heading}
          manages={manages}
          invites={invites}
          copy={copy}
          copyByHand={copy.kind === 'byHand' && <CopyByHand url={copy.url} />}
          marking={marking}
          markFailed={markFailed}
          send={sends && link != null ? whatsAppHref(guest, event, link) : null}
          asked={asked}
          onSendInvitation={guest.walkIn === true ? null : onSendInvitation}
          onSendReminder={onSendReminder}
          onCopy={copied}
          onSend={() => {
            if (!notYet) return;
            setMarking(false);
            onAsked(true);
            focus('send-question');
          }}
          onNotSent={() => {
            onAsked(false);
            focus('send');
          }}
          onSent={sentOnWhatsApp}
          onReplace={ask}
          onMarking={(on) => {
            setMarkFailed(false);
            setMarking(on);
            if (!on) focus('mark');
          }}
          onMark={marked}
          onUnmark={unmarked}
          onRecord={onRecord}
        />
      ) : (
        !manages && <p className="gs-inset gs-read-only">{t('guestList.readOnlyInvited')}</p>
      )}
      {acts && conversationSection}
      {answers && organisation != null && (
        <TheirData
          organisationId={organisation.id}
          organisation={organisation.name}
          start={{ guest: guest.id }}
          level={3}
          onErased={() => {
            if (erasedAt == null) void onReadAgain().catch(() => undefined);
          }}
        />
      )}
      {shown != null && (
        <RemoveAsk
          guest={guest}
          removing={shown}
          onKeep={() => {
            setRemoving(null);
            focus('remove');
          }}
          onRemove={removed}
          onGone={onRemovedAlready}
          onBack={() => {
            const back = (details: GuestDetails) => {
              const arrived = details.companions.find((one) => one.arrival != null);

              setRemoving(null);
              if (details.arrival == null && arrived != null)
                focus(`arrival-${arrived.id}`, 'guest-heading');
              else focus('guest-heading');
            };

            // The details were read before the arrival that refused the removal.
            onReadAgain().then(back, () => back(guest));
          }}
        />
      )}
      {linkNotice != null && (
        <TellSheet
          eventId={eventId}
          timeZone={timeZone}
          scope={linkNotice}
          onClose={(_, submitted) => {
            setLinkNotice(null);
            if (submitted) setReplace({ kind: 'replaced', sent: true });
          }}
        />
      )}
      {replace.kind === 'asking' && (
        <Ask
          title={t('guestList.replaceTitle', { name: guest.fullName })}
          line={t('guestList.replaceLine')}
          keep={t('guestList.keepIt')}
          go={t('guestList.replace')}
          red={false}
          busy={replace.busy ? t('guestList.replace') : undefined}
          onKeep={() => setReplace({ kind: 'none' })}
          onGo={replaced}
        />
      )}
    </div>
  );
}

/** sc-3969: a channel the guest stopped, under the row it concerns; a record, not a control. */
function OptOutRow({ title, closes }: { title: string; closes: boolean }) {
  const { t } = useTranslation();

  return (
    <li className="desk-row">
      <IconLead name="slash" />
      <RowWords title={title} lines={closes ? [t('guestList.onlyTheGuest')] : []} />
    </li>
  );
}

/** Marked by the triangle and the words, not the amber alone; there when the page opens, so a region, not an alert. */
function WrongPerson({
  name,
  heading,
  onReplace,
}: {
  name: string;
  heading: string;
  onReplace: () => void;
}) {
  const { t } = useTranslation();

  return (
    <section className="gs-amber" aria-labelledby={`${heading}-flag`}>
      <h3 id={`${heading}-flag`} className="gs-amber-head">
        <Glyph name="warn" size={17} weight={2.2} />
        {t('guestList.flaggedTitle')}
      </h3>
      <p className="gs-amber-line">{t('guestList.flaggedLine', { name })}</p>
      <button type="button" className="desk-text" data-focus="flag-replace" onClick={onReplace}>
        {t('guestList.replaceLink')}
      </button>
    </section>
  );
}

/** The browser kept the clipboard, so the link is selected to copy by hand. */
function CopyByHand({ url }: { url: string }) {
  const { t } = useTranslation();
  const id = useId();
  const field = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    field.current?.focus();
    field.current?.select();
  }, []);

  return (
    <div className="desk-field gs-by-hand">
      <label htmlFor={id} className="desk-label">
        {t('guestList.invitationLink')}
      </label>
      <textarea
        ref={field}
        id={id}
        className="gs-link"
        readOnly
        rows={2}
        value={url}
        aria-describedby={`${id}-help`}
        onFocus={(event) => event.target.select()}
      />
      <p id={`${id}-help`} className="desk-help">
        {t('guestList.clipboardRefused')}
      </p>
    </div>
  );
}

function valuesOf(guest: GuestDetails, country: string): Values {
  const phone = guest.mobile == null ? null : phoneFields(guest.mobile);

  return {
    fullName: guest.fullName,
    email: guest.email ?? '',
    country: phone?.country ?? country,
    number: phone?.number ?? guest.mobile ?? '',
    companions: guest.companions.map((one) => ({
      id: one.id,
      name: companionNameOrNull(one) ?? '',
      needs: one.erased === true ? NO_NEEDS : needsTypedOf(one.needs),
      arrived: one.arrival != null,
      ...(one.erased === true ? { erased: true } : {}),
    })),
    language: guest.language,
    greetAs: guest.greetAs ?? '',
    needs: needsTypedOf(guest.needs),
    household: guest.invitedAsHousehold === true,
  };
}

/** What the API would keep of the switch: off with no places (sc-5223). */
function householdOf(values: Values): boolean {
  return values.household && values.companions.length > 0;
}

/** Invited as a household goes off with the last place (sc-5223). */
function settled(values: Values): Values {
  return values.companions.length === 0 && values.household
    ? { ...values, household: false }
    : values;
}

function needsOf(values: Values, who: string): NeedsTyped {
  return who === 'guest'
    ? values.needs
    : (values.companions[Number(who.slice(1))]?.needs ?? NO_NEEDS);
}

function needsProblemsByWho(values: Values): Record<string, NeedsProblems> {
  return problemsByWho([values.needs, ...values.companions.map((one) => one.needs)]);
}

function needsWords(t: TFunction, needs: NeedsTyped): string {
  return needsChips(t, needs)
    .filter((chip) => chip.kind !== 'note')
    .map((chip) => chip.word)
    .join(', ');
}

function factsOf(needs: NeedsTyped): string {
  const kept = needsInputOf(needs);

  return JSON.stringify([
    [...kept.allergies].sort(),
    [...kept.diet].sort(),
    [...kept.access].sort(),
    kept.otherAllergy,
    kept.otherDiet,
    kept.otherAccess,
  ]);
}

/** One person's Needs and Private note rows on a 412, each shown when its record differs, since two different records can read the same words. */
function needsDiffers(
  t: TFunction,
  theirs: NeedsTyped,
  yours: NeedsTyped,
  name: string | null,
): Differs {
  const none = t('guestList.none');
  const theirNote = needsInputOf(theirs).note;
  const myNote = needsInputOf(yours).note;

  return [
    ...(factsOf(theirs) === factsOf(yours)
      ? []
      : [
          {
            key: 'needs' as const,
            field: name == null ? t('guestNeeds.needs') : t('guestNeeds.needsOf', { name }),
            theirs: needsWords(t, theirs) || none,
            yours: needsWords(t, yours) || none,
          },
        ]),
    ...(theirNote === myNote
      ? []
      : [
          {
            key: 'needs' as const,
            field:
              name == null ? t('guestNeeds.privateNote') : t('guestNeeds.privateNoteOf', { name }),
            theirs: theirNote ?? none,
            yours: myNote ?? none,
          },
        ]),
  ];
}

function typedOf(values: Values): Typed {
  return { ...values, companions: values.companions.map((one) => one.name) };
}

function mobileOf(values: Values): string | null {
  const number = values.number.trim();

  return number === ''
    ? null
    : (phoneE164(number, values.country) ?? `${values.country} ${number}`);
}

type Field =
  'fullName' | 'greetAs' | 'email' | 'mobile' | 'language' | 'companions' | 'household' | 'needs';

const FIELDS: readonly Field[] = [
  'fullName',
  'greetAs',
  'email',
  'mobile',
  'language',
  'companions',
  'household',
  'needs',
];

/** What the API would keep of each field, so a save that changes nothing sends nothing. */
function keptOf(values: Values): Record<Field, string> {
  const sent = newGuestOf(typedOf(values), false);

  return {
    fullName: sent.fullName,
    greetAs: JSON.stringify(sent.greetAs ?? null),
    email: JSON.stringify(sent.email),
    mobile: JSON.stringify(mobileOf(values)),
    language: JSON.stringify(values.language),
    companions: JSON.stringify(
      values.companions.map((one, at) => [one.id, sent.companions?.[at]?.fullName ?? null]),
    ),
    household: JSON.stringify(householdOf(values)),
    needs: JSON.stringify([
      needsInputOf(values.needs),
      ...values.companions.map((one) => needsInputOf(one.erased === true ? NO_NEEDS : one.needs)),
    ]),
  };
}

function kept(values: Values): string {
  return JSON.stringify(keptOf(values));
}

/** The fields this host changed against the version they opened or took with Use theirs, with those held through a Keep mine. */
function changedOf(values: Values, base: Values, held: readonly Field[] = []): readonly Field[] {
  const now = keptOf(values);
  const was = keptOf(base);

  return FIELDS.filter((field) => held.includes(field) || now[field] !== was[field]);
}

function samePlaces(opened: Values, draft: Values): boolean {
  return (
    opened.companions.length === draft.companions.length &&
    opened.companions.every((one, at) => one.id === draft.companions[at]?.id)
  );
}

function renamedPlaces(opened: Values, draft: Values, latest: Values) {
  const original = new Map(opened.companions.map((one) => [one.id, one.name.trim()]));
  const current = new Map(latest.companions.map((one) => [one.id, one]));
  return draft.companions.flatMap((one) => {
    const place = current.get(one.id);
    const name = one.name.trim();
    return one.id != null &&
      place?.erased !== true &&
      name !== original.get(one.id) &&
      name !== place?.name.trim()
      ? [{ theirs: place?.name.trim(), yours: name }]
      : [];
  });
}

function keptNeeds(needs: Values['needs']): string {
  return JSON.stringify(needsInputOf(needs));
}

function mergedOf(
  values: Values,
  theirs: Values,
  changed: readonly Field[],
  opened: Values,
): Values {
  const mine = (field: Field) => changed.includes(field);
  const current = new Map(theirs.companions.map((one) => [one.id, one]));
  const prior = new Map(opened.companions.map((one) => [one.id, one]));
  const drafted = new Map(values.companions.map((one) => [one.id, one]));
  const matchingPlaces = samePlaces(opened, values);
  const removedRenames = mine('companions')
    ? values.companions
        .filter(
          (one) =>
            one.id != null &&
            !current.has(one.id) &&
            one.name.trim() !== prior.get(one.id)?.name.trim(),
        )
        .map((one) => ({ ...one, id: null, erased: false }))
    : [];

  return {
    fullName: mine('fullName') ? values.fullName : theirs.fullName,
    greetAs: mine('greetAs') ? values.greetAs : theirs.greetAs,
    email: mine('email') ? values.email : theirs.email,
    country: mine('mobile') ? values.country : theirs.country,
    number: mine('mobile') ? values.number : theirs.number,
    language: mine('language') ? values.language : theirs.language,
    companions:
      mine('companions') && !matchingPlaces
        ? values.companions.map((one) => {
            if (one.id == null) return one;
            const latest = current.get(one.id);

            if (latest?.erased === true) return latest;
            return latest == null ? { ...one, id: null, erased: false } : one;
          })
        : [
            ...theirs.companions.map((one) => {
              const draft = drafted.get(one.id);
              const before = prior.get(one.id);
              if (one.erased === true || draft == null || before == null) return one;

              return {
                ...one,
                name: draft.name.trim() !== before.name.trim() ? draft.name : one.name,
                needs:
                  mine('needs') && keptNeeds(draft.needs) !== keptNeeds(before.needs)
                    ? draft.needs
                    : one.needs,
              };
            }),
            ...removedRenames,
          ],
    needs: mine('needs') ? values.needs : theirs.needs,
    household: mine('household') ? values.household : theirs.household,
  };
}

type Differs = readonly { key: Field | 'group'; field: string; theirs: string; yours: string }[];

/** Edit (sc-3773), in place in the guest's column: refused before sending, a duplicate asked about, a colleague's change (412) held at the top. */
function EditForm({
  eventId,
  tagged,
  guests,
  groups,
  country,
  focus,
  onDirty,
  onCancel,
  manages,
  onLatest,
  onGone,
  onSaved,
}: {
  eventId: string;
  tagged: TaggedGuest;
  guests: readonly Guest[];
  groups: readonly GuestGroup[];
  country: string;
  focus: (...keys: string[]) => void;
  onDirty: (dirty: boolean) => void;
  onCancel: (dirty: boolean, refreshing: boolean) => void;
  manages: boolean;
  onLatest: (tagged: TaggedGuest) => void;
  onGone: () => void;
  onSaved: (tagged: TaggedGuest, changed: boolean) => void;
}) {
  const { t } = useTranslation();
  const [host, setHost] = useState(tagged.guest);
  const [base, setBase] = useState(() => valuesOf(tagged.guest, country));
  const [values, setValues] = useState<Values>(base);
  const [tag, setTag] = useState(tagged.tag);
  const [tried, setTried] = useState(false);
  const [refused, setRefused] = useState<Problems>({});
  const [duplicate, setDuplicate] = useState<'asked' | 'kept' | null>(null);
  const [held, setHeld] = useState<readonly Field[]>([]);
  const [conflict, setConflict] = useState<{
    theirs: TaggedGuest;
    differs: Differs;
    sent: Values;
    changed: readonly Field[];
    opened: Values;
  } | null>(null);
  const [saveRefused, setSaveRefused] = useState(false);
  const recoveryStarted = useRef(false);
  const [recovery, setRecovery] = useState<{ dropped: boolean } | null>(null);
  const [refresh, setRefresh] = useState<{
    at: RefreshState;
    erased: boolean;
    apply: (latest: TaggedGuest) => void;
  } | null>(null);
  const mounted = useRef(false);
  useLayoutEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const [recoveryConflict, setRecoveryConflict] = useState<{
    rows: Differs;
    chooseTheirs: (values: Values) => Values;
    groupConflict: boolean;
  } | null>(null);
  const [failed, setFailed] = useState<boolean | string>(false);
  const [limited, setLimited] = useState<LimitRefusal | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const [household, setHousehold] = useState<{ at: HouseholdRefusal; words: string } | null>(null);
  const [quiet, setQuiet] = useState(0);
  const [busy, setBusy] = useState(false);
  const form = useRef<HTMLDivElement>(null);
  const handOver = useHandOver();

  function focusInEdit(key: string): void {
    handOver(() => form.current?.querySelector<HTMLElement>(`[data-focus="${key}"]`) ?? null);
  }

  const typed = typedOf(values);
  const problems: Problems = { ...(tried ? problemsOf(typed) : {}), ...refused };
  const [needsRefused, setNeedsRefused] = useState<Record<string, NeedsProblems>>({});
  const opened = useNeedsOpen();
  const needsProblems: Record<string, NeedsProblems> = {
    ...(tried ? needsProblemsByWho(values) : {}),
    ...needsRefused,
  };
  const [group, setGroup] = useState<GroupChoice | undefined>(undefined);
  const [groupRefused, setGroupRefused] = useState<string | undefined>(undefined);
  const householdBeforeEmptying = useRef<boolean | null>(null);
  const draft = useRef({ values, group });
  useLayoutEffect(() => {
    draft.current = { values, group };
  }, [values, group]);

  const refreshing = refresh != null;
  const saving = refresh == null ? busy : !refresh.erased && refresh.at === 'loading';
  const saveHeld =
    !manages || saveRefused || refreshing || recoveryConflict != null || conflict != null;
  const regrouped = groupChanged(host.group, group);
  const groupLine = groupRefused ?? (tried ? choiceLine(t, groups, group) : undefined);
  const dirty = kept(values) !== kept(base) || regrouped;

  useEffect(() => onDirty(dirty), [dirty, onDirty]);

  const onEscape = useEffectEvent((key: globalThis.KeyboardEvent) => {
    if (key.key !== 'Escape' || key.defaultPrevented || listOpen(key)) return;
    key.preventDefault();
    onCancel(dirty, refreshing);
  });

  useEffect(() => {
    const at = form.current;
    const listen = (key: globalThis.KeyboardEvent) => onEscape(key);

    at?.addEventListener('keydown', listen);

    return () => at?.removeEventListener('keydown', listen);
  });

  function change(next: Partial<Values>): void {
    if (next.household != null || (next.companions != null && next.companions.length > 0)) {
      householdBeforeEmptying.current = null;
    } else if (next.companions?.length === 0 && values.household) {
      householdBeforeEmptying.current = values.household;
    }
    setValues((was) => settled({ ...was, ...next }));
    setRefused({});
    setNeedsRefused({});
    setHousehold(null);
    if (next.fullName != null && duplicate === 'asked') setDuplicate(null);
  }

  /** Refuses a change that would leave the Chief case untrue (sc-5223), under the control pressed. */
  function householdRefuses(
    next: { household: boolean; companions: readonly { id: string | null }[] },
    at: HouseholdRefusal,
  ): boolean {
    setHousehold(null);
    if (at !== 'places') setQuiet((was) => was + 1);
    if (!householdRefused(host, next)) return false;
    setHousehold({ at, words: t('guestList.householdWithout', { name: host.fullName }) });
    focus(at);
    return true;
  }

  function words(key: string): string | undefined {
    const problem: Problem | undefined = problems[key];

    if (problem == null) return undefined;
    if (typeof problem === 'object') return problem.refused;
    if (problem === 'blank') return t('guestList.blankName');
    if (problem === 'tooLong') return t('guestList.nameTooLong', { most: GUEST_NAME_MAXIMUM });
    if (problem === 'greetAsTooLong')
      return t('guestList.greetAsTooLong', { count: GREET_AS_MAXIMUM });
    if (problem === 'emailShape') return t('forms.emailShape');

    return (
      phoneProblemMessage(
        problem === 'phoneTooShort'
          ? 'tooShort'
          : problem === 'phoneTooLong'
            ? 'tooLong'
            : 'noCountry',
        values.country,
        t,
      ) ?? undefined
    );
  }

  function differs(
    theirs: GuestDetails,
    sent: Values,
    changed: readonly Field[],
    opened?: Values,
  ): Differs {
    const mine = newGuestOf(typedOf(sent), false);
    const erasedIds = new Set(
      theirs.companions.filter((one) => one.erased === true).map((one) => one.id),
    );
    const theirPlaces = theirs.companions.map((one) =>
      companionDisplayName(t, one.fullName, one.erased),
    );
    const myPlaces = sent.companions.map((one) =>
      companionDisplayName(
        t,
        one.name,
        one.erased === true || (one.id != null && erasedIds.has(one.id)),
      ),
    );
    const theirNames = theirPlaces.map((_, at) =>
      companionShown(t, theirs.fullName, theirPlaces, at),
    );
    const myNames = myPlaces.map((_, at) => companionShown(t, mine.fullName, myPlaces, at));
    const none = t('guestList.none');
    const mobile = mobileOf(sent);
    const current = valuesOf(theirs, country);
    const pairs = opened != null && samePlaces(opened, sent);
    const namesToCompare = pairs ? renamedPlaces(opened, sent, current) : null;
    const rows: Differs = [
      {
        key: 'fullName',
        field: t('account.fullName'),
        theirs: theirs.fullName,
        yours: mine.fullName,
      },
      {
        key: 'greetAs',
        field: t('guestList.greetAs'),
        theirs: theirs.greetAs ?? none,
        yours: mine.greetAs ?? none,
      },
      {
        key: 'email',
        field: t('guestList.emailAddress'),
        theirs: theirs.email ?? none,
        yours: mine.email ?? none,
      },
      {
        key: 'mobile',
        field: t('guestList.mobileNumber'),
        theirs: theirs.mobile == null ? none : formatPhone(theirs.mobile),
        yours: mobile == null ? none : formatPhone(mobile),
      },
      {
        key: 'language',
        field: t('language.label'),
        theirs: ownLanguageName(theirs.language) ?? t('guestList.languageNotSet'),
        yours: ownLanguageName(sent.language) ?? t('guestList.languageNotSet'),
      },
      {
        key: 'companions',
        field: t('guestList.companionsTitle'),
        theirs:
          (namesToCompare?.map(({ theirs }) => theirs || none) ?? theirNames).join(', ') || none,
        yours: (namesToCompare?.map(({ yours }) => yours || none) ?? myNames).join(', ') || none,
      },
      {
        key: 'household',
        field: t('guestList.invitedAsHousehold'),
        theirs:
          theirs.invitedAsHousehold === true
            ? t('guestList.householdOn')
            : t('guestList.householdOff'),
        yours:
          sent.household && sent.companions.length > 0
            ? t('guestList.householdOn')
            : t('guestList.householdOff'),
      },
    ];
    const needs: Differs = changed.includes('needs')
      ? [
          ...needsDiffers(t, current.needs, sent.needs, null),
          ...sent.companions.flatMap((one, at) =>
            needsDiffers(
              t,
              (one.id == null ? null : current.companions.find((c) => c.id === one.id)?.needs) ??
                NO_NEEDS,
              one.needs,
              myNames[at] ?? one.name,
            ),
          ),
        ]
      : [];

    return [
      ...rows.filter(
        (row) => row.key !== 'group' && changed.includes(row.key) && row.theirs !== row.yours,
      ),
      ...needs,
    ];
  }

  function recoverLatest(latest: TaggedGuest, opened: Values, original: GuestDetails): void {
    if (latest.guest.erasedAt != null) {
      onLatest(latest);
      onSaved(latest, false);
      return;
    }

    const current = valuesOf(latest.guest, country);
    const groupOf = (guest: GuestDetails) => (guest.group == null ? null : { id: guest.group.id });
    const recovered = recoverGuestEdit(
      draft.current.values,
      opened,
      current,
      keptOf,
      draft.current.group,
      groupOf(original),
      groupOf(latest.guest),
      householdBeforeEmptying.current,
    );
    householdBeforeEmptying.current = null;
    const yours = settled(recovered.values);
    const alternative = recovered.chooseTheirs(yours);
    const names = (values: Values) =>
      listFormat(dateLocale(), { style: 'long', type: 'conjunction' }).format(
        values.companions
          .filter((one) => one.id != null && recovered.names.includes(one.id))
          .map((one) => one.name),
      );
    const none = t('guestList.none');
    const group = recovered.group;
    const groupName =
      group == null
        ? none
        : 'name' in group
          ? group.name
          : (groups.find((one) => one.id === group.id)?.name ?? none);
    const rows: Differs = [
      ...differs(latest.guest, yours, recovered.fields),
      ...(recovered.names.length === 0
        ? []
        : [
            {
              key: 'companions' as const,
              field: t('guestList.companionsTitle'),
              theirs: names(current),
              yours: names(yours),
            },
          ]),
      ...needsDiffers(t, alternative.needs, yours.needs, null),
      ...yours.companions.flatMap((one, at) => {
        const other = alternative.companions[at];

        return other == null || one.erased === true
          ? []
          : needsDiffers(
              t,
              other.needs,
              one.needs,
              companionShown(
                t,
                yours.fullName,
                yours.companions.map((place) => place.name),
                at,
              ),
            );
      }),
      ...(recovered.groupConflict
        ? [
            {
              key: 'group' as const,
              field: t('guestGroups.group'),
              theirs: latest.guest.group?.name ?? none,
              yours: groupName,
            },
          ]
        : []),
    ];

    setHost(latest.guest);
    setBase(current);
    setTag(latest.tag);
    setValues(yours);
    setGroup(recovered.group);
    setHeld([]);
    setRecovery({ dropped: recovered.dropped });
    setRecoveryConflict(
      rows.length === 0
        ? null
        : {
            rows,
            chooseTheirs: recovered.chooseTheirs,
            groupConflict: recovered.groupConflict,
          },
    );
    onLatest(latest);
    focusInEdit(rows.length === 0 ? 'recovery' : 'conflict');
  }

  async function loadLatest(
    erased: boolean,
    apply: (latest: TaggedGuest) => void,
    keepFocus = false,
  ): Promise<void> {
    const heading = erased ? 'recovery' : 'refresh';
    setBusy(false);
    setRefresh({ at: 'loading', erased, apply });
    setConflict(null);
    setRecovery(null);
    setRecoveryConflict(null);
    setDuplicate((was) => (!erased && was === 'kept' ? was : null));
    setTried(false);
    setRefused({});
    setNeedsRefused({});
    setGroupRefused(undefined);
    setHousehold(null);
    setSaid(null);
    opened.closeAll();
    if (!keepFocus) focusInEdit(heading);

    let latest: TaggedGuest;
    try {
      latest = await api.guest(eventId, host.id);
    } catch (error) {
      if (!mounted.current) return;
      if (error instanceof ApiError && error.status === 404) onGone();
      else {
        setRefresh({ at: 'failed', erased, apply });
        focusInEdit(heading);
      }
      return;
    }
    if (!mounted.current) return;
    setRefresh(null);
    apply(latest);
  }

  function applyStale(
    latest: TaggedGuest,
    original: GuestDetails,
    opened: Values,
    changed: readonly Field[],
  ): void {
    if (
      latest.guest.erasedAt != null ||
      latest.guest.companions.some(
        (one) =>
          one.erased === true &&
          !opened.companions.some((place) => place.id === one.id && place.erased === true),
      )
    ) {
      recoveryStarted.current = true;
      setDuplicate(null);
      recoverLatest(latest, opened, original);
      return;
    }

    const { values: sent, group: nextGroup } = draft.current;
    const fields = changedOf(sent, opened, changed);
    const rows = differs(latest.guest, sent, fields, opened);
    const none = t('guestList.none');
    const groupRows: Differs =
      nextGroup !== undefined && groupChanged(latest.guest.group, nextGroup)
        ? [
            {
              key: 'group',
              field: t('guestGroups.group'),
              theirs: latest.guest.group?.name ?? none,
              yours:
                nextGroup == null
                  ? none
                  : 'name' in nextGroup
                    ? nextGroup.name
                    : (groups.find((one) => one.id === nextGroup.id)?.name ?? none),
            },
          ]
        : [];
    const comparison = [...rows, ...groupRows];

    if (comparison.length === 0) {
      onLatest(latest);
      onSaved(latest, false);
    } else {
      setConflict({ theirs: latest, differs: comparison, sent, changed: fields, opened });
      onLatest(latest);
      focusInEdit('conflict');
    }
  }

  function resolveRecovery(useTheirs: boolean): boolean {
    if (recoveryConflict == null) return false;
    if (useTheirs) {
      setValues((values) => settled(recoveryConflict.chooseTheirs(values)));
      if (recoveryConflict.groupConflict) setGroup(undefined);
    }
    setRecoveryConflict(null);
    focusInEdit(
      useTheirs && recoveryConflict.rows[0]?.key !== 'fullName' ? 'recovery' : 'fullName',
    );
    return true;
  }

  async function send(
    allowDuplicate: boolean,
    against: string,
    {
      from = 'save',
      sending = values,
      changed = changedOf(values, base, held),
      baseAtWrite = base,
      original = host,
    }: {
      from?: 'save' | 'keepMine' | 'duplicate';
      sending?: Values;
      changed?: readonly Field[];
      baseAtWrite?: Values;
      original?: GuestDetails;
    } = {},
  ): Promise<void> {
    if (!manages || saveRefused || refreshing || recoveryConflict != null || busy) return;
    setBusy(true);
    setFailed(false);
    try {
      const sent = newGuestOf(typedOf(sending), allowDuplicate);
      const saved = await api.updateGuest(
        eventId,
        host.id,
        {
          ...sent,
          ...(group !== undefined && groupChanged(original.group, group) ? { group } : {}),
          needs: needsInputOf(sending.needs),
          erasedCompanionIds: baseAtWrite.companions.flatMap((one) =>
            one.erased === true && one.id != null ? [one.id] : [],
          ),
          companions: sending.companions.map((one, at) =>
            one.erased === true
              ? { id: one.id, fullName: null }
              : {
                  id: one.id,
                  fullName: sent.companions?.[at]?.fullName ?? null,
                  needs: needsInputOf(one.needs),
                },
          ),
          ...(householdOf(sending) === (original.invitedAsHousehold === true)
            ? {}
            : { invitedAsHousehold: householdOf(sending) }),
        },
        against,
      );

      if (mounted.current) onSaved(saved, true);
    } catch (error) {
      if (!mounted.current) return;
      setConflict(null);
      if (from === 'keepMine') focusInEdit('save');
      const limit = limitRefusalOf(error, 'guestAdded', t, dateLocale());

      if (limit != null) setLimited(limit);
      else if (error instanceof ApiError && error.status === 404) onGone();
      else if (error instanceof ApiError && error.status === 403 && recoveryStarted.current) {
        setSaveRefused(true);
        setDuplicate(null);
        setFailed(true);
      } else if (
        error instanceof ApiError &&
        error.status === 409 &&
        error.code === 'guest_erased'
      ) {
        recoveryStarted.current = true;
        void loadLatest(true, (latest) => recoverLatest(latest, baseAtWrite, original));
      } else if (error instanceof ApiError && error.status === 412) {
        void loadLatest(
          false,
          (latest) => applyStale(latest, original, baseAtWrite, changed),
          from === 'save',
        );
      } else if (error instanceof ApiError && error.code === 'guest_arrived') {
        setFailed(error.problem.detail ?? true);
      } else if (error instanceof ApiError && error.code === 'guest_already_listed') {
        setDuplicate('asked');
        focus('duplicate');
      } else if (
        error instanceof ApiError &&
        error.status === 422 &&
        householdRefusalOf(error.problem.violations ?? []) != null
      ) {
        const refusal = householdRefusalOf(error.problem.violations ?? []);

        if (refusal != null) {
          setHousehold({ at: refusal.at, words: refusal.message });
          focus(refusal.at);
        }
      } else if (error instanceof ApiError && error.status === 422) {
        const violations = error.problem.violations ?? [];
        const found = violationProblems(violations, typedOf(sending));
        const at = firstProblem(found, sending.companions.length);
        const theirNeeds = needsViolations(violations, (who) => needsOf(sending, who));
        const needsAt = firstNeedsFailing(theirNeeds);
        const groupAt = groupRefusal(error);

        if (at == null && groupAt == null && needsAt == null) setFailed(true);
        else {
          setRefused(found);
          setNeedsRefused(theirNeeds);
          setGroupRefused(groupAt ?? undefined);
          opened.openFailing(theirNeeds);
          if (at != null) focus(at === 'mobile' && found.mobile === 'noCountry' ? 'country' : at);
          else if (groupAt != null) focus('group');
          else if (needsAt != null) focus(needsAt);
        }
      } else setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  function save(): void {
    if (busy || saveHeld) return;
    const found = problemsOf(typed);
    const first = firstProblem(found, values.companions.length);
    const needsFound = needsProblemsByWho(values);
    const needsFirst = firstNeedsFailing(needsFound);
    const groupFirst = choiceLine(t, groups, group);

    if (first != null || groupFirst != null || needsFirst != null) {
      setTried(true);
      setRefused({});
      setNeedsRefused({});
      setGroupRefused(undefined);
      opened.openFailing(needsFound);
      if (first != null)
        focus(first === 'mobile' && found.mobile === 'noCountry' ? 'country' : first);
      else if (groupFirst != null) focus('group');
      else if (needsFirst != null) focus(needsFirst);
      return;
    }
    if (!dirty) {
      onSaved({ guest: host, tag }, false);
      return;
    }
    const renamed = newGuestOf(typed, false).fullName !== host.fullName;
    const others = guests.filter((one) => one.id !== host.id);

    if (renamed && duplicate !== 'kept' && isListed(others, values.fullName)) {
      setDuplicate('asked');
      focus('duplicate');
      return;
    }
    void send(duplicate === 'kept', tag);
  }

  return (
    <div ref={form} className="gs-form">
      <div className="gs-col-head">
        <h2 className="gs-col-title" tabIndex={-1} data-focus="form-heading">
          {t('guestList.editGuest')}
        </h2>
        <div className="gs-col-actions">
          <button type="button" className="desk-text" onClick={() => onCancel(dirty, refreshing)}>
            {t('guestList.cancel')}
          </button>
          <button
            type="button"
            className={saveHeld ? 'desk-text is-held' : 'desk-text'}
            aria-busy={saving || undefined}
            data-focus="save"
            {...offButton(saveHeld || busy, { dim: false })}
            onClick={save}
          >
            {saving ? t('guestList.saving') : t('guestList.save')}
          </button>
        </div>
      </div>
      <GuestEditRefreshPanel
        at={refresh?.at ?? null}
        erased={refresh?.erased ?? false}
        onRetry={() => {
          if (refresh?.at === 'failed') void loadLatest(refresh.erased, refresh.apply);
        }}
      />
      {recovery != null && <GuestEditRecoveryPanel dropped={recovery.dropped} nothing={!dirty} />}
      {failed && (
        <p className="desk-error gs-refused" role="alert">
          <Glyph name="alert" size={15} weight={2.2} />
          {typeof failed === 'string' ? failed : t('guestList.notSaved')}
        </p>
      )}
      <NeedsRefused count={needsFailingCount(needsProblems)} />
      {(conflict != null || recoveryConflict != null) && (
        <Amber title={t('guestList.conflict')} focusKey="conflict">
          <dl className="gs-differ">
            {(recoveryConflict?.rows ?? conflict?.differs ?? []).map((row, at) => (
              <div key={`${row.field}-${at}`} className="gs-differ-field">
                <dt>{row.field}</dt>
                <dd>
                  <span className="gs-who">{t('guestList.theirs')}</span>
                  {row.theirs}
                </dd>
                <dd>
                  <span className="gs-who">{t('guestList.yours')}</span>
                  {row.yours}
                </dd>
              </div>
            ))}
          </dl>
          <p className="gs-amber-line">
            {t(
              recoveryConflict == null
                ? 'guestList.conflictLine'
                : 'guestList.erasureRecovery.conflictLine',
            )}
          </p>
          <div className="gs-pair">
            <button
              type="button"
              className="gs-pill is-secondary"
              {...offButton(busy)}
              onClick={() => {
                if (busy || resolveRecovery(true) || conflict == null) return;
                const theirs = valuesOf(conflict.theirs.guest, country);

                setHost(conflict.theirs.guest);
                setBase(theirs);
                setValues(theirs);
                setGroup(undefined);
                setHeld([]);
                setTag(conflict.theirs.tag);
                setConflict(null);
                setDuplicate(null);
                setTried(false);
                setRefused({});
                focusInEdit('fullName');
              }}
            >
              {t('guestList.useTheirs')}
            </button>
            <button
              type="button"
              className="gs-pill is-secondary"
              aria-busy={busy || undefined}
              {...offButton(busy)}
              onClick={() => {
                if (busy || resolveRecovery(false) || conflict == null) return;
                const original = conflict.theirs.guest;
                const against = conflict.theirs.tag;
                const theirs = valuesOf(original, country);
                const sending = mergedOf(conflict.sent, theirs, conflict.changed, conflict.opened);

                setHost(original);
                setBase(theirs);
                setHeld(conflict.changed);
                setValues(sending);
                draft.current = { values: sending, group };
                setTag(against);
                void send(duplicate === 'kept', against, {
                  from: 'keepMine',
                  sending,
                  changed: conflict.changed,
                  baseAtWrite: theirs,
                  original,
                });
              }}
            >
              {t('guestList.keepMine')}
            </button>
          </div>
        </Amber>
      )}
      {duplicate === 'asked' && (
        <Amber
          title={t('guestList.duplicate', { name: values.fullName.trim() })}
          focusKey="duplicate"
        >
          <p className="gs-amber-line">{t('guestList.duplicateLine')}</p>
          <div className="gs-pair">
            <button
              type="button"
              className="gs-pill is-secondary"
              aria-busy={busy || undefined}
              onClick={() => {
                setDuplicate('kept');
                void send(true, tag, { from: 'duplicate' });
              }}
            >
              {t('guestList.saveAnyway')}
            </button>
            <button
              type="button"
              className="gs-pill is-secondary"
              onClick={() => {
                setDuplicate(null);
                focus('fullName');
              }}
            >
              {t('guestList.changeName')}
            </button>
          </div>
        </Amber>
      )}
      <div className="desk-fields gs-fields">
        <GuestField
          label={t('account.fullName')}
          value={values.fullName}
          error={words('fullName')}
          focusKey="fullName"
          onChange={(fullName) => change({ fullName })}
        />
        <GreetAsField
          value={values.greetAs}
          error={words('greetAs')}
          onChange={(greetAs) => change({ greetAs })}
        />
        <GuestField
          label={t('guestList.emailAddress')}
          value={values.email}
          optional
          type="email"
          error={words('email')}
          focusKey="email"
          onChange={(email) => change({ email })}
        />
        <PhoneField
          country={values.country}
          number={values.number}
          error={words('mobile')}
          help={t('guestList.keepsLink')}
          onCountry={(code) => change({ country: code })}
          onNumber={(number) => change({ number })}
        />
        <LanguageField
          value={values.language}
          chose={host.chosenLanguage}
          onChange={(language) => change({ language })}
        />
        <GroupField
          groups={groups}
          value={group === undefined && host.group != null ? { id: host.group.id } : group}
          error={groupLine}
          onChange={(next) => {
            setGroup(next);
            setGroupRefused(undefined);
          }}
        />
        <NeedsSection
          title={t('guestNeeds.needs')}
          needs={values.needs}
          problems={needsProblems.guest ?? {}}
          open={opened.open.has('guest')}
          focusKey="needs"
          onOpen={(open) => opened.toggle('guest', open)}
          onChange={(needs) => change({ needs })}
        />
        {refreshing ? (
          <p className="gs-amber-line">{t('guestList.erasureRecovery.placesWait')}</p>
        ) : (
          <EditCompanions
            host={values.fullName.trim()}
            companions={values.companions}
            goesWith={(id) => {
              const one = host.companions.find((each) => each.id === id);
              const seat = one?.seat ?? null;
              const meal = one?.meal === true;

              return seat == null && !meal ? null : { seat, meal };
            }}
            arrivedOf={(id) => host.companions.some((one) => one.id === id && one.arrival != null)}
            said={said}
            words={words}
            needs={{ problems: needsProblems, open: opened.open, toggle: opened.toggle }}
            focus={focus}
            household={values.household}
            householdAt={household}
            householdRefuses={householdRefuses}
            householdClears={() => setHousehold(null)}
            quiet={quiet}
            onSaid={setSaid}
            onChange={(next) => change(next)}
          />
        )}
      </div>
      {limited != null && (
        <LimitRefusalDialog
          refusal={limited}
          guestsAt={`/app/events/${eventId}/guests`}
          eventId={eventId}
          onBack={() => setLimited(null)}
        />
      )}
    </div>
  );
}

/** sc-1468's places, filled in: three shown, then "{n} more companions"; a companion with a seat or a meal is asked about first, and the seat is freed and the meal dropped only when the edit is saved (sc-4013, sc-3907). */
function EditCompanions({
  host,
  companions,
  goesWith,
  arrivedOf,
  said,
  words,
  needs,
  focus,
  household,
  householdAt,
  householdRefuses,
  householdClears,
  quiet,
  onSaid,
  onChange,
}: {
  host: string;
  companions: Values['companions'];
  goesWith: (id: string | null) => GoesWith | null;
  arrivedOf: (id: string | null) => boolean;
  said: string | null;
  words: (key: string) => string | undefined;
  needs: CompanionNeeds;
  focus: (...keys: string[]) => void;
  household: boolean;
  householdAt: { at: HouseholdRefusal; words: string } | null;
  householdRefuses: (
    next: { household: boolean; companions: readonly { id: string | null }[] },
    at: HouseholdRefusal,
  ) => boolean;
  householdClears: () => void;
  quiet: number;
  onSaid: (said: string) => void;
  onChange: (next: Partial<Values>) => void;
}) {
  const { t } = useTranslation();
  const [all, setAll] = useState(false);
  const [asking, setAsking] = useState<{
    asks: ({ name: string } & GoesWith)[];
    after: Values['companions'];
    at: number | null;
  } | null>(null);
  const asked = asking?.asks[0];
  const count = companions.length;
  const seen = (at: number) => all || at < SHOWN_COMPANIONS || companions[at]?.id == null;
  const unseen = companions.filter((_, at) => !seen(at)).length;
  const names = companions.map((one) => one.name);
  const displayNames = companions.map((one) => companionDisplayName(t, one.name, one.erased));
  const labelAt = (at: number) => t('guestList.companionName', { nth: at + 1, total: count });
  function fieldWords(at: number) {
    const field = companionFieldWords(t, host, displayNames, at, labelAt(at));

    return companions[at]?.erased === true ? { ...field, placeholder: field.shown } : field;
  }

  return (
    <fieldset className="gs-fieldset gs-companions">
      <legend className="gs-legend">{t('guestList.companionsTitle')}</legend>
      <PlacesStepper
        host={host}
        names={names}
        arrived={companions.map((one) => arrivedOf(one.id))}
        refusal={householdAt?.at === 'places' ? householdAt.words : undefined}
        onPress={householdClears}
        quiet={quiet}
        refuses={(kept, added) => {
          const after = [
            ...kept.flatMap((at) => companions[at] ?? []),
            ...Array.from({ length: added }, () => ({ id: null })),
          ];

          return householdRefuses(
            { household: household && after.length > 0, companions: after },
            'places',
          );
        }}
        onStep={(kept, added) => {
          const after = [
            ...kept.flatMap((at) => companions[at] ?? []),
            ...Array.from({ length: added }, () => ({ id: null, name: '', needs: NO_NEEDS })),
          ];
          const asks = companions.flatMap((one, at) => {
            const goes = kept.includes(at) ? null : goesWith(one.id);

            if (goes == null) return [];
            const { shown } = fieldWords(at);

            return [{ name: shown, ...goes }];
          });

          if (asks.length > 0) setAsking({ asks, after, at: null });
          else onChange({ companions: after });
        }}
      />
      {count > 0 && (
        <HouseholdSwitch
          on={household}
          refusal={householdAt?.at === 'household' ? householdAt.words : undefined}
          onPress={() => {
            if (householdRefuses({ household: !household, companions }, 'household')) return;
            onChange({ household: !household });
          }}
        />
      )}
      {companions.map((companion, at) => {
        if (!seen(at)) return null;
        const label = labelAt(at);
        const { placeholder, removeLabel, shown } = fieldWords(at);

        return (
          <div key={companion.id ?? `new-${at}`} className="gs-companion-block">
            <CompanionField
              at={at}
              name={companion.name}
              readOnly={companion.erased === true}
              label={label}
              placeholder={placeholder}
              removeLabel={removeLabel}
              error={words(`companion-${at}`)}
              staysName={arrivedOf(companion.id) ? shown : undefined}
              refusal={householdAt?.at === `remove-${at}` ? householdAt.words : undefined}
              onChange={(name) =>
                onChange({
                  companions: companions.map((each, index) =>
                    index === at ? { ...each, name } : each,
                  ),
                })
              }
              onRemove={() => {
                const after = companions.filter((_, index) => index !== at);
                const goes = goesWith(companion.id);

                if (
                  householdRefuses(
                    { household: household && after.length > 0, companions: after },
                    `remove-${at}`,
                  )
                )
                  return;

                if (goes != null) {
                  setAsking({ asks: [{ name: shown, ...goes }], after, at });
                  return;
                }
                onChange({ companions: after });
                onSaid(t('guestList.removed', { name: shown }));
                focus(`companion-${at + 1 < count ? at : at - 1}`, 'places');
              }}
            />
            <CompanionNeedsSection
              at={at}
              typed={companion.needs}
              needs={needs}
              onChange={(next) =>
                onChange({
                  companions: companions.map((each, index) =>
                    index === at ? { ...each, needs: next } : each,
                  ),
                })
              }
            />
          </div>
        );
      })}
      {unseen > 0 && (
        <button
          type="button"
          className="desk-text gs-more"
          onClick={() => {
            const next = companions.findIndex((_, at) => !seen(at));

            setAll(true);
            focus(`companion-${next}`);
          }}
        >
          {t('guestList.moreCompanions', { count: unseen })}
        </button>
      )}
      {asking != null && asked != null && (
        <Ask
          key={asking.asks.length}
          title={t('guestList.removeTitle', { name: asked.name })}
          line={goesLine(t, asked)}
          keep={t('guestList.cancel')}
          go={t('guestList.remove')}
          onKeep={() => setAsking(null)}
          onGo={() => {
            const { asks, after, at } = asking;

            if (asks.length > 1) {
              setAsking({ ...asking, asks: asks.slice(1) });
              return;
            }
            setAsking(null);
            onChange({ companions: after });
            if (at == null) {
              focus('places');
              return;
            }
            onSaid(t('guestList.removed', { name: asked.name }));
            focus(`companion-${at + 1 < count ? at : at - 1}`, 'places');
          }}
        />
      )}
      {said != null && (
        <p className="gs-ok" role="status">
          <Glyph name="tick" size={17} weight={2.6} />
          {said}
        </p>
      )}
      {count >= MOST_COMPANIONS && (
        <p className="gs-most">{t('guestList.mostCompanions', { most: MOST_COMPANIONS })}</p>
      )}
    </fieldset>
  );
}

/** What leaves with a companion removed in Edit: a seat (sc-4013), a meal chosen (sc-3907), or both. */
type GoesWith = { seat: CompanionSeat | null; meal: boolean };

function goesLine(t: TFunction, { name, seat, meal }: { name: string } & GoesWith): string {
  if (seat == null) return t('guestList.mealLine', { name });
  const table = seat.kind === 'row' ? t('seating.rowName', { label: seat.name }) : seat.name;

  return t(meal ? 'guestList.seatedMealLine' : 'guestList.seatedLine', { name, table });
}

/** Which arrival a 409 `guest_arrived` names; the guest's own wins over a companion's (sc-1454). */
function arrivedWhy(error: ApiError): 'arrived' | 'companionArrived' {
  return (error.problem as { why?: unknown }).why === 'companionArrived'
    ? 'companionArrived'
    : 'arrived';
}

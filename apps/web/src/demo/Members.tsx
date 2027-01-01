import { Glyph } from '../components/Glyph.tsx';
import { DemoBell } from './DemoBell.tsx';
import { DemoOffline } from './DemoOffline.tsx';
import { formattingLocale } from '@soirely/domain';
import {
  type ReactNode,
  type RefObject,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from 'react';

import { HandoverAsk, NotLoadedAsk } from './Handover.tsx';
import { useLeadsCheck } from './useLeadsCheck.ts';
import {
  type Handed,
  handedOver,
  HANDOVER_WORDS,
  handStart,
  type Leads,
  ledBy,
  offeredFor,
} from './handover.ts';
import { focusLost, focusWhenFree, useDeskSplit } from '../layers.ts';
import { ClaimDialog, InviteDialog, RecoveryAsk, RequestDialog } from './MembersDialogs.tsx';
import { PersonPage, RoleDialog } from './MembersPerson.tsx';
import { At320 } from './WrapAction.tsx';
import { SupportReference } from './SupportReference.tsx';
import { referenceOf } from './supportReference.ts';
import './members.css';
import {
  approvalRoles,
  ALSO_MEMBER,
  approved,
  type CardStep,
  counts,
  EMPTY,
  type Filter,
  filtersFor,
  filterWord,
  firstName,
  handoverAsk,
  INVITATIONS_NOTE,
  type Invitation,
  invitationRow,
  invited,
  isShown,
  type Load,
  LOSES,
  MANAGED_REFUSAL,
  membersCard,
  type MembersDialog,
  membersStart,
  type More,
  MORE_WORDS,
  NOT_DELIVERED,
  organisationOf,
  at320,
  type Notice,
  ORGANISATION,
  type Person,
  type PersonEvent,
  PEOPLE_PAGE,
  PROOF_MINUTES,
  RECOVERY_WORDS as RR,
  type Recovery,
  type RecoveryAnswer,
  recoveryRow,
  removed,
  removedElsewhere,
  removesLine,
  removeWords,
  restoredBy,
  revoked,
  rowLine,
  showingLine,
  suspendAsk,
  suspendedBy,
  tagOf,
  waitingLine,
} from './members.ts';
import { type SettingsSay, settingsSayIn, type Viewer } from './settings.ts';
import {
  Ask,
  Avatar,
  BackRow,
  Head,
  Menu,
  RowWords,
  Tag,
  TextAction,
  TitleRow,
} from '../components/SettingsParts.tsx';
import type { Tell } from '../components/SettingsParts.tsx';
import {
  MemberRow,
  MembersCardView,
  MembersEmpty,
  MembersFailed,
  MembersLoading,
} from '../components/MembersParts.tsx';

const RETRY_MS = 1200;

const buttonNamed = (label: string) =>
  [...document.querySelectorAll<HTMLElement>('.desk-main button')].find(
    (one) => one.textContent === label,
  ) ?? null;
const requestOf = (id: string) => document.getElementById(`request-${id}`);
const answerOf = (id: string, answer: RecoveryAnswer) =>
  requestOf(id)?.querySelectorAll<HTMLElement>('.desk-text')[answer === 'approve' ? 0 : 1] ?? null;
const cardWords = () => document.querySelector<HTMLElement>('.desk-main .desk-said-lines');

/** Members at a desk in B (Web-Members-*.dc.html): the list, a person in its place, and every dialog, on sample data. */
export function Members({ viewer, state, tell }: { viewer: Viewer; state: string; tell: Tell }) {
  const say = useMemo(() => settingsSayIn(formattingLocale('en', navigator.language)), []);
  const [start] = useState(() => membersStart(state, viewer));
  const [load, setLoad] = useState<Load | 'retrying'>(start.load);
  const [leadsLoad, setLeadsLoad] = useState<Load | 'retrying'>(start.leadsLoad);
  const [people, setPeople] = useState(start.people);
  const [recoveries, setRecoveries] = useState(start.recoveries);
  const [lit, setLit] = useState<string | null>(null);
  const [invitations, setInvitations] = useState(start.invitations);
  const [filter, setFilter] = useState(start.filter);
  const [menu, setMenu] = useState(start.menu);
  const [open, setOpen] = useState(start.open);
  const [event, setEvent] = useState(start.event);
  const [notice, setNotice] = useState(start.notice);
  const [claim, setClaim] = useState(start.claim);
  /** Become the owner refused as managed: shown under the card, said again at each press. */
  const [refused, setRefused] = useState(start.managed == null ? null : { at: 0 });
  const [dialog, setDialog] = useState<MembersDialog | null>(start.dialog);
  const [proved, setProved] = useState(false);
  const [leads, setLeads] = useState(start.leads);
  const [handed, setHanded] = useState(start.handed);
  const [paging, setPaging] = useState({ filter: start.filter, pages: 1, more: start.more });
  const [asked, setAsked] = useState(0);
  const rows = useRef<HTMLUListElement>(null);
  const firstNew = useRef(0);
  const page = paging.filter === filter ? paging : { filter, pages: 1, more: 'idle' as More };
  const split = useDeskSplit();
  const landsOnCard =
    start.dialog == null &&
    (start.notice?.kind === 'recovered' ||
      (start.notice?.kind === 'removed' && start.notice.handed != null));
  const toSays = useRef(landsOnCard);
  const moved = useRef(landsOnCard);
  const backTo = useRef<string | null>(null);

  useEffect(() => {
    if (leadsLoad !== 'retrying') return;
    const timer = setTimeout(() => setLeadsLoad('loaded'), RETRY_MS);

    return () => clearTimeout(timer);
  }, [leadsLoad]);

  useEffect(() => {
    if (load !== 'retrying') return;
    const timer = setTimeout(() => setLoad('loaded'), RETRY_MS);

    return () => clearTimeout(timer);
  }, [load]);

  useEffect(() => {
    if (asked === 0) return;
    const timer = setTimeout(() => {
      setPaging((now) => ({ ...now, pages: now.pages + 1, more: 'idle' }));
      window.requestAnimationFrame(() => {
        const row = rows.current?.children[firstNew.current];
        row?.querySelector<HTMLElement>('button')?.focus();
      });
    }, RETRY_MS);

    return () => clearTimeout(timer);
  }, [asked]);

  useEffect(() => {
    if (!proved) return;
    const timer = setTimeout(() => setProved(false), PROOF_MINUTES * 60_000);

    return () => clearTimeout(timer);
  }, [proved]);

  useEffect(() => {
    if (!moved.current) return;
    moved.current = false;
    const row = [
      ...(rows.current?.querySelectorAll<HTMLElement>('button[data-member]') ?? []),
    ].find((one) => one.dataset.member === backTo.current);
    backTo.current = null;
    if (toSays.current) focusWhenFree(cardWords);
    else if (open == null && row != null) row.focus();
    else if (!split || open == null) document.querySelector<HTMLElement>('.desk-main h1')?.focus();
    else if (focusLost())
      focusWhenFree(() => rows.current?.querySelector<HTMLElement>('[aria-current]') ?? null);
    toSays.current = false;
  }, [open, split]);

  const close = useCallback(() => setDialog(null), []);
  const person = open == null ? null : (people.find((one) => one.id === open) ?? null);
  const removeCheck = useLeadsCheck(
    start.removeChecking,
    () => {
      if (open != null) setDialog({ kind: 'remove', id: open });
    },
    open,
  );

  const openPerson = (id: string) => {
    moved.current = true;
    setOpen(id);
    setEvent(null);
    setNotice(null);
  };
  const back = () => {
    moved.current = true;
    setOpen(null);
    setEvent(null);
  };
  const answer = (id: string) =>
    setDialog({ kind: 'request', id, picked: approvalRoles(viewer)[0] ?? '', ask: null });
  const step = (does: CardStep) => {
    switch (does.does) {
      case 'answer':
        return answer(does.id);
      case 'recover':
        setLit(does.id);
        return focusWhenFree(() => requestOf(does.id));
      case 'see':
        return openPerson(does.id);
      case 'former':
        setNotice(null);
        return setFilter('former');
      case 'become':
        if (start.managed != null) return setRefused({ at: Date.now() });
        setClaim('open');
        return setDialog({ kind: 'claim', check: 'resting', copied: null, ask: false });
      case 'check':
        return setDialog({ kind: 'claim', check: 'checking', copied: null, ask: false });
    }
  };
  const showMore = () => {
    if (page.more === 'loading') return;
    firstNew.current = page.pages * PEOPLE_PAGE;
    setPaging({ ...page, more: 'loading' });
    setAsked((count) => count + 1);
  };
  const list = {
    viewer,
    people,
    pages: page.pages,
    more: page.more,
    rowsRef: rows,
    onMore: showMore,
    recoveries,
    lit,
    invitations,
    filter,
    menu,
    say,
    picked: open,
    onMenu: setMenu,
    onFilter: setFilter,
    onPerson: openPerson,
    onAnswer: answer,
    onRecovery: (id: string, answer: RecoveryAnswer) =>
      setDialog({ kind: 'recovery', id, answer, phase: 'asking' }),
    onMoveOn: () => setLit(null),
    onRevoke: (email: string) => setInvitations((now) => revoked(now, email)),
    onAgain: (invitation: Invitation) =>
      setDialog({ kind: 'invite', email: invitation.email, role: invitation.role, problem: null }),
  };
  const invite = viewer.manages ? (
    <TextAction
      label="Invite somebody"
      before="plus"
      onClick={() => setDialog({ kind: 'invite', email: '', role: 'Member', problem: null })}
    />
  ) : undefined;
  const card = membersCard({ people, recoveries, viewer, notice, claim, say });
  const dialogs = (
    <MembersDialogs
      dialog={dialog}
      viewer={viewer}
      people={people}
      leads={leads}
      recoveries={recoveries}
      proved={proved}
      organisation={organisationOf(state)}
      say={say}
      tell={tell}
      onClose={close}
      goneElsewhere={start.goneElsewhere}
      onRemoveAgain={removeCheck.tap}
      onPeople={(next, then) => {
        setPeople(next);
        if (then.leads != null) setLeads(then.leads);
        if (then.handed != null) setHanded(then.handed);
        if (then.says === true) toSays.current = true;
        if (then.event != null) setEvent(then.event);
        if (then.notice != null) setNotice(then.notice);
        if (then.notice?.kind === 'removed') {
          const gone = then.notice.id;
          setRecoveries((now) => now.filter((one) => one.id !== gone));
        }
        if (then.leave === true) back();
        if (then.proved === true) setProved(true);
      }}
      onInvited={(email, role, proof) => {
        setInvitations((now) => invited(now, email, role, viewer.id));
        setNotice({ kind: 'sent', email: email.trim() });
        setFilter('all');
        if (proof) setProved(true);
      }}
      onClaim={setClaim}
      onRecoveryKept={(id, answer) => {
        close();
        focusWhenFree(() => answerOf(id, answer));
      }}
      onRecovered={(id, answer) => {
        setRecoveries((now) => now.filter((one) => one.id !== id));
        setNotice({ kind: 'recovered', id, answer });
        setLit(null);
        close();
        focusWhenFree(cardWords);
      }}
      onRecoveryGone={(id) => {
        const next = recoveries.find((one) => one.id !== id);
        setRecoveries((now) => now.filter((one) => one.id !== id));
        setNotice((was) => (was?.kind === 'recovered' ? was : null));
        setLit(null);
        close();
        focusWhenFree(() => (next == null ? cardWords() : requestOf(next.id)));
      }}
    />
  );

  if (load !== 'loaded')
    return (
      <Page>
        <DemoOffline />
        <TitleRow title="Members" bell={<DemoBell tell={tell} />} />
        {load === 'failed' ? (
          <MembersFailed onRetry={() => setLoad('retrying')} />
        ) : (
          <MembersLoading words="Loading members…" />
        )}
      </Page>
    );

  if (person != null) {
    const personPage = (
      <PersonPage
        person={person}
        people={people}
        viewer={viewer}
        event={event}
        handed={handed}
        events={ledBy(leads, person.id)}
        leadsLoad={leadsLoad}
        onLoadLeads={() => setLeadsLoad('retrying')}
        alsoMember={state === 'alsoMember' ? (ALSO_MEMBER[person.id] ?? null) : null}
        organisation={organisationOf(state)}
        say={say}
        level={split ? 2 : 1}
        tell={tell}
        onRole={() =>
          setDialog({
            kind: 'role',
            id: person.id,
            picked: person.role ?? '',
            ask: false,
            proving: null,
          })
        }
        onRestore={() => {
          setPeople((now) => restoredBy(now, person.id, viewer.id));
          setEvent('restored');
        }}
        onSuspend={() => setDialog({ kind: 'suspend', id: person.id })}
        onRemove={removeCheck.tap}
        removeChecking={removeCheck.checking}
        onHandOver={() => setDialog({ kind: 'handOver', id: person.id })}
      />
    );
    const page = at320(state) ? <At320>{personPage}</At320> : personPage;

    return split ? (
      <>
        <Column title={<TitleRow title="Members" action={invite} compact />}>
          <MembersCard card={card} size="column" onStep={step} />
          <MembersBlocks {...list} column />
        </Column>
        <Page>
          <DemoOffline />
          <div className="desk-top is-end">
            <DemoBell tell={tell} />
          </div>
          {page}
        </Page>
        {dialogs}
      </>
    ) : (
      <Page>
        <DemoOffline />
        <BackRow
          to="Members"
          onBack={() => {
            if (person.status === 'former') backTo.current = person.id;
            back();
          }}
          bell={<DemoBell tell={tell} />}
        />
        {page}
        {dialogs}
      </Page>
    );
  }

  return (
    <Page>
      <DemoOffline />
      <TitleRow title="Members" action={invite} bell={<DemoBell tell={tell} />} />
      <MembersCard card={card} onStep={step} />
      {claim === 'unclaimed' && refused != null && start.managed != null && (
        <div key={refused.at} className="demo-claim-refused">
          <p className="desk-error" role="alert">
            <Glyph name="alert" size={15} weight={2.2} />
            {MANAGED_REFUSAL}
          </p>
          <SupportReference reference={referenceOf(start.managed.correlationId)} desk />
        </div>
      )}
      {claim === 'found' && (
        <TextAction label="Withdraw my claim" onClick={() => setDialog({ kind: 'withdraw' })} />
      )}
      <MembersBlocks {...list} column={false} />
      {dialogs}
    </Page>
  );
}

function Page({ children }: { children: ReactNode }) {
  return (
    <div className="desk-page">
      <div className="desk-column">{children}</div>
    </div>
  );
}

function Column({ title, children }: { title: ReactNode; children: ReactNode }) {
  return (
    <div className="desk-split">
      {title}
      {children}
    </div>
  );
}

function MembersCard({
  card,
  size = 'page',
  onStep,
}: {
  card: ReturnType<typeof membersCard>;
  size?: 'page' | 'column';
  onStep: (step: CardStep) => void;
}) {
  return (
    <MembersCardView
      card={{
        ...card,
        faces: card.faces.map((face) => ({
          key: face.id,
          initials: face.initials,
          tone: face.tone,
        })),
      }}
      size={size}
      onStep={onStep}
    />
  );
}

interface BlocksProps {
  viewer: Viewer;
  people: readonly Person[];
  recoveries: readonly Recovery[];
  lit: string | null;
  invitations: readonly Invitation[];
  filter: Filter;
  menu: boolean;
  say: SettingsSay;
  picked: string | null;
  column: boolean;
  pages: number;
  more: More;
  rowsRef: RefObject<HTMLUListElement | null>;
  onMore: () => void;
  onMenu: (open: boolean) => void;
  onFilter: (filter: Filter) => void;
  onPerson: (id: string) => void;
  onAnswer: (id: string) => void;
  onRecovery: (id: string, answer: RecoveryAnswer) => void;
  onMoveOn: () => void;
  onRevoke: (email: string) => void;
  onAgain: (invitation: Invitation) => void;
}

/** Requests to get back in, then Waiting, People with its filter, and the invitations: the list's blocks under the card. */
function MembersBlocks(props: BlocksProps) {
  const { viewer, people, invitations, filter, menu, say, column, onMenu, onFilter } = props;
  const waiting = viewer.manages ? people.filter((one) => one.status === 'pendingApproval') : [];
  const shown = people.filter((one) => isShown(one.status, filter));
  const numbers = counts(people, invitations);
  const items = filtersFor(viewer).map((key) => ({
    key,
    word: filterWord(key),
    count: numbers[key],
  }));
  const empty = filter === 'all' ? null : EMPTY[filter];
  const onClose = useCallback(() => onMenu(false), [onMenu]);

  return (
    <>
      {props.recoveries.length > 0 && <RecoveryBlock {...props} />}
      {waiting.length > 0 && (
        <section className="desk-block">
          <Head title="Waiting" />
          <ul className="desk-rows has-lead">
            {waiting.map((one) => (
              <li key={one.id}>
                <WaitingRow person={one} say={say} onAnswer={props.onAnswer} />
              </li>
            ))}
          </ul>
          <p className="desk-foot">{removesLine(say)}</p>
        </section>
      )}
      <section className="desk-block">
        <Head title="People">
          <Menu
            items={items}
            picked={filter}
            open={menu}
            onOpen={() => onMenu(true)}
            onClose={onClose}
            onPick={(key) => onFilter(key as Filter)}
          />
        </Head>
        {filter === 'invited' && invitations.length > 0 ? (
          <>
            <InvitationRows {...props} />
            <p className="desk-foot">{INVITATIONS_NOTE}</p>
          </>
        ) : filter !== 'invited' && shown.length > 0 ? (
          <>
            <PeopleRows {...props} shown={shown.slice(0, props.pages * PEOPLE_PAGE)} />
            {shown.length > props.pages * PEOPLE_PAGE && (
              <MorePeople
                shown={props.pages * PEOPLE_PAGE}
                total={shown.length}
                more={props.more}
                onMore={props.onMore}
              />
            )}
          </>
        ) : (
          empty != null && (
            <MembersEmpty
              title={empty.title}
              line={empty.line ?? undefined}
              onEveryone={() => onFilter('all')}
            />
          )
        )}
      </section>
      {filter === 'all' && !column && invitations.length > 0 && (
        <section className="desk-block">
          <Head title="Invitations" />
          <InvitationRows {...props} />
          <p className="desk-foot">{INVITATIONS_NOTE}</p>
        </section>
      )}
    </>
  );
}

/** The product's paragraph once, at the top, and read with each request; each request a row that holds its own answers. */
function RecoveryBlock({
  viewer,
  people,
  recoveries,
  lit,
  say,
  column,
  onRecovery,
  onMoveOn,
}: BlocksProps) {
  const intro = useId();

  return (
    <section className="desk-block">
      <Head title={RR.cardTitle} />
      <p id={intro} className="desk-line desk-request-intro">
        {RR.intro}
      </p>
      <ul className="desk-rows has-lead">
        {recoveries.map((one) => {
          const row = recoveryRow(one, people, viewer, say);
          const face = people.find((person) => person.id === one.id);

          return (
            <li key={one.id}>
              <article
                id={`request-${one.id}`}
                className={one.id === lit ? 'desk-row desk-request is-on' : 'desk-row desk-request'}
                tabIndex={-1}
                aria-labelledby={`request-${one.id}-name`}
                aria-describedby={intro}
                onBlur={(event) => {
                  const to = event.relatedTarget;
                  const away =
                    to instanceof Element &&
                    !event.currentTarget.contains(to) &&
                    to.closest('.desk-layers') == null;

                  if (one.id === lit && away) onMoveOn();
                }}
              >
                <Avatar
                  initials={face?.initials ?? ''}
                  tone={face?.tone ?? 0}
                  size={column ? 'small' : 'row'}
                />
                <div className="desk-row-words">
                  <span className="desk-row-title">
                    <span id={`request-${one.id}-name`} className="desk-row-name">
                      {row.name}
                    </span>
                    <Tag kind="waiting" word={RR.mark} />
                  </span>
                  {row.lines.map((line) => (
                    <span key={line} className="desk-row-line">
                      {line}
                    </span>
                  ))}
                  {row.own == null ? (
                    <div className="desk-request-answers">
                      <TextAction
                        label={RR.approve}
                        onClick={() => onRecovery(one.id, 'approve')}
                      />
                      <TextAction
                        label={RR.turnDown}
                        onClick={() => onRecovery(one.id, 'turnDown')}
                      />
                    </div>
                  ) : (
                    <p className="desk-request-own">{row.own}</p>
                  )}
                </div>
              </article>
            </li>
          );
        })}
      </ul>
      <p className="desk-foot">{RR.cardNote}</p>
    </section>
  );
}

function WaitingRow({
  person,
  say,
  onAnswer,
}: {
  person: Person;
  say: SettingsSay;
  onAnswer: (id: string) => void;
}) {
  return (
    <MemberRow
      initials={person.initials}
      tone={person.tone}
      name={person.name}
      tag={<Tag {...tagOf(person)} />}
      line={waitingLine(person, say)}
      onPress={() => onAnswer(person.id)}
    />
  );
}

/** Under the rows while more remain: their shapes while the next page comes, Show more, why it failed, and how far down the list is. */
function MorePeople({
  shown,
  total,
  more,
  onMore,
}: {
  shown: number;
  total: number;
  more: More;
  onMore: () => void;
}) {
  return (
    <div className="members-more">
      {more === 'loading' && (
        <ul className="desk-rows has-lead" aria-hidden="true">
          {[1, 2].map((bar) => (
            <li key={bar} className="desk-row is-bones">
              <span className="desk-sunk is-face" />
              <span className="desk-row-words">
                <span className={`desk-sunk is-title b${bar}`} />
                <span className={`desk-sunk is-line b${bar}`} />
              </span>
            </li>
          ))}
        </ul>
      )}
      <TextAction label={MORE_WORDS.showMore} onClick={onMore} />
      {more === 'failed' && (
        <p className="desk-error" role="alert">
          <Glyph name="alert" size={15} weight={2.2} />
          {MORE_WORDS.failed}
        </p>
      )}
      <p className="desk-note" role="status">
        {more === 'loading' ? MORE_WORDS.loading : showingLine(shown, total)}
      </p>
    </div>
  );
}

function PeopleRows({
  shown,
  viewer,
  say,
  picked,
  column,
  rowsRef,
  onPerson,
  onAnswer,
}: BlocksProps & { shown: readonly Person[] }) {
  return (
    <ul className="desk-rows has-lead" ref={rowsRef}>
      {shown.map((one) => {
        const tag = one.status === 'active' ? undefined : <Tag {...tagOf(one)} />;
        const on = column && one.id === picked;

        return (
          <li key={one.id}>
            {one.status === 'pendingApproval' ? (
              <WaitingRow person={one} say={say} onAnswer={onAnswer} />
            ) : (
              <MemberRow
                initials={one.initials}
                tone={one.tone}
                name={one.name}
                tag={tag}
                line={rowLine(one, viewer)}
                member={one.id}
                size={column ? 'small' : 'row'}
                on={on}
                onPress={() => onPerson(one.id)}
              />
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** An invitation's address, its role and sender, when it was sent and ends; Revoke while it is pending, Invite again after. */
function InvitationRows({ invitations, people, viewer, say, onRevoke, onAgain }: BlocksProps) {
  return (
    <ul className="desk-rows">
      {invitations.map((invitation) => {
        const row = invitationRow(invitation, people, viewer, say);

        return (
          <li key={invitation.email} className="desk-row">
            <RowWords
              title={invitation.email}
              tag={row.tag == null ? undefined : <Tag kind="ended" word={row.tag} />}
              lines={[
                row.line,
                row.notDelivered ? (
                  <NotDeliveredDates ended={row.ended} />
                ) : (
                  `${row.sent} · ${row.ended}`
                ),
              ]}
            />
            {viewer.manages &&
              (invitation.status === 'pending' ? (
                <TextAction label="Revoke" red onClick={() => onRevoke(invitation.email)} />
              ) : (
                <TextAction label="Invite again" onClick={() => onAgain(invitation)} />
              ))}
          </li>
        );
      })}
    </ul>
  );
}

/** The broken mark before Not delivered, as a field error has it, so the reading is a shape with its word (sc-46109). */
function NotDeliveredDates({ ended }: { ended: string }) {
  return (
    <span className="not-delivered">
      <span className="mark mark-broken" aria-hidden="true">
        ✕
      </span>
      <span>
        <span className="not-delivered-word">{NOT_DELIVERED}</span> · {ended}
      </span>
    </span>
  );
}

interface MembersDialogsProps {
  dialog: MembersDialog | null;
  viewer: Viewer;
  people: readonly Person[];
  leads: Leads;
  recoveries: readonly Recovery[];
  proved: boolean;
  organisation: string;
  say: SettingsSay;
  tell: Tell;
  onClose: () => void;
  goneElsewhere: string | null;
  onRemoveAgain: () => void;
  onPeople: (people: Person[], then: Then) => void;
  onInvited: (email: string, role: string, proved: boolean) => void;
  onClaim: (claim: 'found' | 'withdrawn') => void;
  onRecoveryKept: (id: string, answer: RecoveryAnswer) => void;
  onRecovered: (id: string, answer: RecoveryAnswer) => void;
  onRecoveryGone: (id: string) => void;
}

interface Then {
  event?: PersonEvent;
  notice?: Notice;
  leave?: boolean;
  proved?: boolean;
  leads?: Leads;
  handed?: Handed;
  says?: boolean;
}

function MembersDialogs(props: MembersDialogsProps) {
  const { dialog, viewer, people, leads, organisation, onClose, onPeople } = props;
  const person =
    dialog != null && 'id' in dialog ? people.find((one) => one.id === dialog.id) : null;
  const events = person == null ? [] : ledBy(leads, person.id);
  const handing = (kind: 'remove' | 'hand', hand = handStart(viewer.id)) =>
    person != null && (
      <HandoverAsk
        words={handoverAsk(kind, person.name, events.length, organisation)}
        events={events}
        offered={offeredFor(people, person.id)}
        viewer={viewer.id}
        start={hand}
        onKeep={() => {
          onClose();
          const opener =
            kind === 'hand' ? HANDOVER_WORDS.handOverNow : `Remove from ${organisation}…`;
          focusWhenFree(() => buttonNamed(opener));
        }}
        onDone={(chosen) => {
          const to = chosen ?? viewer.id;
          const moved = { to, count: events.length };

          onClose();
          if (kind === 'hand')
            onPeople([...people], {
              event: 'handedOver',
              handed: moved,
              leads: handedOver(leads, person.id, to),
            });
          else
            onPeople(removed(people, person.id, viewer.id), {
              notice: { kind: 'removed', id: person.id, handed: moved },
              leave: true,
              leads: handedOver(leads, person.id, to),
              says: true,
            });
        }}
      />
    );

  switch (dialog?.kind) {
    case undefined:
      return null;
    case 'invite':
      return <InviteDialog {...props} start={dialog} />;
    case 'request':
      return (
        person != null && (
          <RequestDialog
            {...props}
            person={person}
            start={dialog}
            onApprove={(role) =>
              onPeople(approved(people, person.id, role, viewer.id), {
                notice: { kind: 'approved', id: person.id, role },
              })
            }
            onTurnDown={() =>
              onPeople(removed(people, person.id, viewer.id), {
                notice: { kind: 'turnedDown', id: person.id },
              })
            }
          />
        )
      );
    case 'role':
      return person != null && <RoleDialog {...props} person={person} start={dialog} />;
    case 'handOver':
      return handing('hand', dialog.hand);
    case 'remove':
      if (dialog.hand?.phase === 'notLoaded')
        return (
          person != null && (
            <NotLoadedAsk
              words={handoverAsk('remove', person.name, events.length, organisation)}
              onKeep={() => {
                onClose();
                focusWhenFree(() => buttonNamed(`Remove from ${organisation}…`));
              }}
              onTryAgain={() => {
                onClose();
                focusWhenFree(() => buttonNamed(`Remove from ${organisation}…`));
                props.onRemoveAgain();
              }}
            />
          )
        );
      if (events.length > 0) return handing('remove', dialog.hand);

      return (
        person != null && (
          <Ask
            {...removeWords(person.name, organisation)}
            line={LOSES.replaceAll(ORGANISATION, organisation)}
            onKeep={onClose}
            onGo={() => {
              onClose();
              onPeople(removed(people, person.id, viewer.id), {
                notice: { kind: 'removed', id: person.id },
                leave: true,
              });
            }}
          />
        )
      );
    case 'suspend':
      return (
        person != null && (
          <Ask
            {...suspendAsk(person.name, organisation)}
            keep={`Keep ${firstName(person.name)}`}
            go="Suspend"
            onKeep={onClose}
            onGo={() => {
              onClose();
              if (person.id === props.goneElsewhere)
                onPeople(removedElsewhere(people, person.id, viewer), { event: 'alreadyRemoved' });
              else onPeople(suspendedBy(people, person.id, viewer.id), { event: 'justSuspended' });
            }}
          />
        )
      );
    case 'claim':
      return <ClaimDialog {...props} start={dialog} />;
    case 'recovery': {
      const { answer } = dialog;

      return (
        person != null && (
          <RecoveryAsk
            name={person.name}
            answer={answer}
            phase={dialog.phase}
            ended={props.recoveries.find((one) => one.id === person.id)?.ended ?? true}
            onKeep={() => props.onRecoveryKept(person.id, answer)}
            onAnswer={() => props.onRecovered(person.id, answer)}
            onGone={() => props.onRecoveryGone(person.id)}
          />
        )
      );
    }
    case 'withdraw':
      return (
        <Ask
          title="Withdraw your claim?"
          line={`You won’t become the owner of ${ORGANISATION}. Any admin, you included, can start a new claim.`}
          keep="Keep my claim"
          go="Withdraw"
          onKeep={onClose}
          onGo={() => {
            onClose();
            props.onClaim('withdrawn');
          }}
        />
      );
  }
}

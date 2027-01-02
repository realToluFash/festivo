/** A locked Enterprise page Ask an owner can be pressed on; the owners' email names it (sc-72241). */
export type LockedPage = 'data_and_control' | 'email_domains' | 'audit_log' | 'guest_data_deletion';

/** What a locked Enterprise card offers: Contact Soirely on the web for whoever can change the plan, the app's line in its place, Ask an owner for anyone else who can open the page. */
export type LockStep = 'contact' | 'appLine' | 'ask' | null;

export function lockStepOf(
  viewer: { billing: boolean; manages: boolean },
  client: 'web' | 'app',
): LockStep {
  if (viewer.billing) return client === 'web' ? 'contact' : 'appLine';

  return viewer.manages ? 'ask' : null;
}

/** Ask an owner about Enterprise as it stands on one card. */
export type EnterpriseAsk =
  | { now: 'ready' | 'sending' | 'notSent'; owners?: never }
  | { now: 'sent' | 'asked'; owners: number };

export interface EnterpriseAskAnswer {
  sent: boolean;
  owners: number;
}

export type SendEnterpriseAsk = (
  organisationId: string,
  page: LockedPage,
) => Promise<EnterpriseAskAnswer>;

/** The words under a card's Ask an owner once it is answered; the one/other family is on the owners actually sent it. */
export function enterpriseAskOf(answer: EnterpriseAskAnswer): EnterpriseAsk {
  if (answer.owners === 0) return { now: 'notSent' };

  return { now: answer.sent ? 'sent' : 'asked', owners: answer.owners };
}

/** One card's press of Ask an owner, handing `show` each state. It sends nothing while a send is under way or once answered; a failure, or no owner to send to, can be pressed again. */
export function enterpriseAskPress(
  show: (ask: EnterpriseAsk) => void,
): (organisationId: string, page: LockedPage, send: SendEnterpriseAsk) => void {
  let closed = false;

  const settle = (ask: EnterpriseAsk) => {
    closed = ask.now !== 'notSent';
    show(ask);
  };

  return (organisationId, page, send) => {
    if (closed) return;
    closed = true;
    show({ now: 'sending' });
    send(organisationId, page).then(
      (answer) => settle(enterpriseAskOf(answer)),
      () => settle({ now: 'notSent' }),
    );
  };
}

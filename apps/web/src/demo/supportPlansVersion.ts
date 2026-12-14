import type { DemoLink } from './settings.ts';
import { type SupportBilling, type Told, day, sampleFor } from './supportBilling.ts';

/** sc-147458: Support moves one organisation's subscription to another plans version, on sc-3952's Billing page. */
export const SUPPORT_VERSION_STATES = [
  'versionChange',
  'versionRefused',
  'versionWithdrawn',
  'versionListFailed',
  'versionMoveFailed',
  'versionMoved',
  'versionNoBilling',
] as const;

export type SupportVersionState = (typeof SUPPORT_VERSION_STATES)[number];

export function versionStateOf(raw: string | null): SupportVersionState | null {
  return SUPPORT_VERSION_STATES.find((state) => state === raw) ?? null;
}

export const NOW = '2026-12-11T10:42:00Z';
export const AGENT = 'Ana Lima';

/** One published plans version of sc-3928's catalogue: `catalogue_versions` rows with part `plans`. A withdrawn one is deleted, so it is never listed. */
export interface PlansVersion {
  name: string;
  publishedAt: string;
}

/** Newest first. For plans a version applies from its publication, so the newest is the one in force (`Catalogue::inForce`). */
export const PUBLISHED: readonly PlansVersion[] = [
  { name: '2026-12-08', publishedAt: '2026-12-08T09:15:00Z' },
  { name: '2026-10-19', publishedAt: '2026-10-19T08:00:00Z' },
  { name: '2026-09-01', publishedAt: '2026-09-01T08:00:00Z' },
];

export const WITHDRAWN_MEANWHILE = '2026-09-01';

export function inForce(versions: readonly PlansVersion[], now: string): string | null {
  const applying = versions.filter((version) => version.publishedAt <= now);

  return (
    applying.reduce<PlansVersion | null>(
      (latest, version) =>
        latest == null || version.publishedAt > latest.publishedAt ? version : latest,
      null,
    )?.name ?? null
  );
}

export interface VersionForm {
  to: string | null;
  reason: string;
}

export type VersionField = 'to' | 'reason';
export type VersionErrors = Partial<Record<VersionField, string>>;

/** What the client knows for certain before it sends: a version chosen, not the one it is on, and a reason. A withdrawn version only the API knows. */
export function checkVersion(form: VersionForm, on: string): VersionErrors {
  const errors: VersionErrors = {};
  if (form.to == null) errors.to = VERSION_WORDS.chooseOne;
  else if (form.to === on) errors.to = VERSION_WORDS.alreadyOn(on);
  if (form.reason.trim() === '') errors.reason = VERSION_WORDS.enterReason;

  return errors;
}

/** The API's answer to a move the client let through: refused when the version is gone, as `findOneByName` finds nothing. */
export function answer(
  to: string,
  published: readonly PlansVersion[],
): { kind: 'moved' } | { kind: 'withdrawn'; left: readonly PlansVersion[] } {
  if (to === WITHDRAWN_MEANWHILE) {
    return { kind: 'withdrawn', left: published.filter((version) => version.name !== to) };
  }

  return { kind: 'moved' };
}

/** The move as sc-3928's command makes it for each subscription: the version changes, one history line of kind `catalogue_version`, nothing else. */
export function moved(
  billing: SupportBilling,
  to: PlansVersion,
  reason: string,
  now: string,
): SupportBilling {
  return {
    ...billing,
    plansVersion: { name: to.name, from: to.publishedAt.slice(0, 10) },
    history: [
      {
        id: `moved-${now}`,
        at: now,
        kind: 'catalogue_version',
        from: billing.plansVersion.name,
        to: to.name,
        agent: { name: AGENT, reason },
      },
      ...billing.history,
    ],
  };
}

export function auditLine(org: string, from: string, to: string, reason: string): string {
  return `Moved ${org} to another plans version · Soirely support · ${from} → ${to} · Reason: ${reason}`;
}

const VERSION_FORMS: Partial<Record<SupportVersionState, VersionForm>> = {
  versionChange: {
    to: '2026-12-08',
    reason: 'Promised December’s terms before their renewal, ticket 4311',
  },
  versionRefused: { to: '2026-10-19', reason: '' },
  versionWithdrawn: {
    to: WITHDRAWN_MEANWHILE,
    reason: 'Moved to 2026-10-19 by mistake on 1 Dec, ticket 4319',
  },
  versionMoveFailed: {
    to: '2026-12-08',
    reason: 'Promised December’s terms before their renewal, ticket 4311',
  },
};

export function versionFormFor(state: SupportVersionState | null): VersionForm {
  return (state == null ? undefined : VERSION_FORMS[state]) ?? { to: null, reason: '' };
}

export const OPENS_REFUSED: readonly SupportVersionState[] = ['versionRefused', 'versionWithdrawn'];

/** The list as the page loaded it: `?state=versionWithdrawn` opens after the API refused, so the withdrawn version is already gone, and `?state=versionListFailed` loaded none. */
export function publishedOnOpen(state: SupportVersionState | null): readonly PlansVersion[] {
  if (state === 'versionListFailed') return [];
  const answered = state === 'versionWithdrawn' ? answer(WITHDRAWN_MEANWHILE, PUBLISHED) : null;

  return answered?.kind === 'withdrawn' ? answered.left : PUBLISHED;
}

export const OPENS_DIALOG: readonly SupportVersionState[] = [
  'versionChange',
  'versionRefused',
  'versionWithdrawn',
  'versionListFailed',
  'versionMoveFailed',
];

export function versionSampleFor(state: SupportVersionState): SupportBilling {
  const filled = sampleFor('filled', null);
  if (filled == null) throw new Error('The filled sample is missing.');
  if (state !== 'versionMoved') return filled;

  const to = PUBLISHED.find((version) => version.name === '2026-12-08');
  if (to == null) throw new Error('2026-12-08 is missing.');

  return moved(filled, to, VERSION_FORMS.versionChange?.reason ?? '', NOW);
}

/** `?state=versionMoved` opens on the card as a move leaves it: the notice, and the audit line under it. */
export function versionToldFor(
  state: SupportVersionState | null,
  billing: SupportBilling,
): Told | null {
  if (state !== 'versionMoved') return null;
  const last = billing.history[0];

  return {
    words: VERSION_WORDS.movedNotice(billing.organisation.name, billing.plansVersion.name),
    audit: auditLine(
      billing.organisation.name,
      last?.from ?? '',
      billing.plansVersion.name,
      last?.agent?.reason ?? '',
    ),
  };
}

export const VERSION_WORDS = {
  action: 'Change plans version…',
  title: 'Change plans version',
  verb: 'Move',
  organisation: 'Organisation',
  legend: 'Plans version',
  published: (iso: string) => `Published ${day(iso)}`,
  inForce: 'In force',
  onIt: 'This subscription is on it',
  reason: 'Reason',
  reasonHelp:
    'Kept with your name for Soirely staff. The organisation’s Audit log shows Soirely support.',
  line: (org: string, from: string, to: string | null) =>
    to == null || to === from
      ? `Only ${org} moves, at once, onto the terms of the version you choose. Its plan and current period stay as they are.`
      : `Only ${org} moves, at once, from ${from} to ${to}. Its plan and current period stay as they are.`,
  chooseOne: 'Choose a plans version.',
  alreadyOn: (name: string) => `This subscription is already on ${name}. Choose another version.`,
  enterReason: 'Enter a reason.',
  withdrawn: (name: string) =>
    `${name} has been withdrawn since this list loaded, so nothing changed. Choose another version.`,
  listFailed: 'The plans versions did not load. Close this and try again.',
  moveFailed: 'The move did not go through, so nothing changed. Try again.',
  movedNotice: (org: string, to: string) => `${org} is now on plans version ${to}.`,
};

const NAMES: Record<SupportVersionState, string> = {
  versionChange:
    'Change plans version: every published version, In force and This subscription is on it marked, and a reason',
  versionRefused: 'Refused before it sends: the version it is on, and no reason',
  versionWithdrawn: 'Refused by the API: the version was withdrawn while the dialog was open',
  versionListFailed:
    'The list did not load: an alert at the top, no versions, and closing and opening again loads them',
  versionMoveFailed:
    'The move failed for a reason other than a refusal: an alert at the top, the choice and reason kept, and Move tries again',
  versionMoved: 'Moved: one Plans version line in History, with the agent and the reason',
  versionNoBilling: 'Staff without the billing permission: the web’s not-found page',
};

export const supportVersionAt = (state: SupportVersionState) =>
  `/demo/support/billing?state=${state}`;

export const SUPPORT_VERSION_PAGES: readonly { name: string; states: readonly DemoLink[] }[] = [
  {
    name: 'Change plans version on Billing in the support console (sc-147458)',
    states: SUPPORT_VERSION_STATES.map((state) => ({
      to: supportVersionAt(state),
      name: NAMES[state],
    })),
  },
];

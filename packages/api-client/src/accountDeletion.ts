import type { HeldFactors, Provider } from './client.ts';

/** An organisation this account is the only owner of, and what its deletion takes with it. */
export interface DeletionOrganisation {
  id: string;
  name: string;
  events: number;
  guests: number;
  members: number;
  /** False when nobody else is an active member to transfer it to. */
  canTransfer: boolean;
}

/** What deleting this account asks for and leaves (sc-206806). */
export interface AccountDeletionRead {
  ways: {
    password: boolean;
    providers: Provider[];
    sso: { organisation: string; provider: string } | null;
    /** The masked number a code goes to, only for an account with no other way. */
    phone: string | null;
    email: string | null;
  };
  /** Null while two-factor is off. */
  twoFactor: HeldFactors | null;
  contact: string | null;
  canTell: boolean;
  /** `confirmed` once Apple's own sign-in has left Soirely something to revoke. */
  apple: 'not_linked' | 'confirmed' | 'needed';
  member: boolean;
  leads: boolean;
  terms: boolean;
  organisations: DeletionOrganisation[];
}

export interface AccountDeletionReceipt {
  by: string;
  contact: string | null;
  canTell: boolean;
  apple: 'not_linked' | 'by_soirely' | 'by_hand';
  terms: boolean;
}

/** The public page's session, which reaches the deletion alone, with the proof that started it. */
export interface DeletionSession {
  accessToken: string;
  expiresAt: string;
  proof: string;
  proofExpiresAt: string;
}

const SHAPE = 'The API answered an account deletion in a shape this client does not know.';

type Fields = Record<string, unknown>;

const fields = (raw: unknown): Fields =>
  typeof raw === 'object' && raw !== null ? (raw as Fields) : {};
const words = (raw: unknown): string | null => (typeof raw === 'string' && raw !== '' ? raw : null);
const count = (raw: unknown): number => (typeof raw === 'number' ? raw : 0);

export function asDeletionOrganisations(raw: unknown): DeletionOrganisation[] {
  return (Array.isArray(raw) ? raw : []).flatMap((one: unknown) => {
    const { id, name, events, guests, members, canTransfer } = fields(one);

    return typeof id === 'string' && typeof name === 'string'
      ? [
          {
            id,
            name,
            events: count(events),
            guests: count(guests),
            members: count(members),
            canTransfer: canTransfer === true,
          },
        ]
      : [];
  });
}

export function asAccountDeletion(raw: unknown): AccountDeletionRead {
  const body = fields(raw);
  const ways = fields(body.ways);
  const sso = fields(ways.sso);
  const { organisation, provider } = sso;
  const { apple } = body;
  // An empty list here would say nothing stands in the way, so a missing one is refused.
  if (body.ways == null || !Array.isArray(body.organisations)) throw new Error(SHAPE);

  return {
    ways: {
      password: ways.password === true,
      providers: (Array.isArray(ways.providers) ? ways.providers : []).filter(
        (one): one is Provider => one === 'google' || one === 'apple',
      ),
      sso:
        typeof organisation === 'string' && typeof provider === 'string'
          ? { organisation, provider }
          : null,
      phone: words(ways.phone),
      email: words(ways.email),
    },
    twoFactor:
      body.twoFactor == null
        ? null
        : {
            app: fields(body.twoFactor).app === true,
            passkeys: fields(body.twoFactor).passkeys === true,
          },
    contact: words(body.contact),
    canTell: body.canTell === true,
    apple: apple === 'confirmed' || apple === 'needed' ? apple : 'not_linked',
    member: body.member === true,
    leads: body.leads === true,
    terms: body.terms === true,
    organisations: asDeletionOrganisations(body.organisations),
  };
}

export function asDeletionReceipt(raw: unknown): AccountDeletionReceipt {
  const { by, contact, canTell, apple, terms } = fields(raw);
  if (typeof by !== 'string') throw new Error(SHAPE);

  return {
    by,
    contact: words(contact),
    canTell: canTell === true,
    apple: apple === 'by_soirely' || apple === 'by_hand' ? apple : 'not_linked',
    terms: terms === true,
  };
}

export function asDeletionSession(raw: unknown): DeletionSession {
  const { accessToken, expiresAt, proof, proofExpiresAt } = fields(raw);
  if (
    typeof accessToken !== 'string' ||
    typeof expiresAt !== 'string' ||
    typeof proof !== 'string' ||
    typeof proofExpiresAt !== 'string'
  )
    throw new Error(SHAPE);

  return { accessToken, expiresAt, proof, proofExpiresAt };
}

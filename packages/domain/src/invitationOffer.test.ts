import { ApiError, type GuestMessageCheck } from '@soirely/api-client';
import { describe, expect, it, vi } from 'vitest';

import {
  type InvitationOfferCalls,
  invitationOfferOf,
  sendInvitationOffer,
} from './invitationOffer.ts';

function unreachable(count: number): ApiError {
  return new ApiError({
    type: 'https://soirely.com/errors/validation_failed',
    title: 'Nobody can be reached.',
    status: 422,
    count,
    violations: [
      {
        propertyPath: 'audience',
        message: 'Nobody can be reached.',
        code: 'invitation_unreachable',
      },
    ],
  } as ConstructorParameters<typeof ApiError>[0]);
}

function problem(status: number, code: string, count?: number): ApiError {
  return new ApiError({
    type: `https://soirely.com/errors/${code}`,
    title: code,
    status,
    ...(count == null ? {} : { count }),
  } as ConstructorParameters<typeof ApiError>[0]);
}

function check(people: number, cantBeTold = 0): GuestMessageCheck {
  return {
    people,
    cantBeTold: Array.from({ length: cantBeTold }, (_, at) => ({ guestId: `g${at}` })),
    credits: { used: 0, after: 250 },
  } as unknown as GuestMessageCheck;
}

function calls(overrides: Partial<InvitationOfferCalls> = {}): InvitationOfferCalls {
  return {
    invitationOfferCheck: vi.fn(async () => check(11, 1)),
    sendInvitationOffer: vi.fn(async () => ({ id: 'm1', goesAt: null, queued: {}, notSent: {} })),
    ...overrides,
  };
}

describe("Make live's offer to send the invitations (sc-3971)", () => {
  it('offers every guest Not yet invited, and counts on the toast only those a channel reaches', async () => {
    expect(await invitationOfferOf(calls(), 'ev')).toMatchObject({
      kind: 'offer',
      count: 11,
      reached: 10,
    });
  });

  it('makes no offer with nobody Not yet invited, or when the figures cannot be read', async () => {
    expect(
      await invitationOfferOf(calls({ invitationOfferCheck: async () => check(0) }), 'ev'),
    ).toEqual({ kind: 'none' });
    expect(
      await invitationOfferOf(
        calls({
          invitationOfferCheck: async () => {
            throw problem(422, 'nobody_matches');
          },
        }),
        'ev',
      ),
    ).toEqual({ kind: 'none' });
  });

  it('gives the reason in place of the offer when nobody can be reached', async () => {
    const refusing = calls({
      invitationOfferCheck: async () => {
        throw unreachable(3);
      },
    });

    expect(await invitationOfferOf(refusing, 'ev')).toEqual({ kind: 'nobody', count: 3 });
  });

  it('tells a 403, a 404, a refusal when nobody can be reached, and a send that never arrived apart', async () => {
    const answer = async (error: unknown) =>
      sendInvitationOffer(
        calls({
          sendInvitationOffer: async () => {
            throw error;
          },
        }),
        'ev',
        'k',
      );

    expect(await answer(problem(403, 'permission_required'))).toEqual({ kind: 'forbidden' });
    expect(await answer(problem(404, 'not_found'))).toEqual({ kind: 'notAvailable' });
    expect(await answer(unreachable(2))).toEqual({
      kind: 'nobody',
      count: 2,
    });
    expect(await answer(new TypeError('Failed to fetch'))).toEqual({ kind: 'failed' });
    expect(await answer(problem(500, 'internal_error'))).toEqual({ kind: 'failed' });
  });

  it('sends with the key it is given, so a retry is the same send', async () => {
    const send = vi.fn(async () => ({ id: 'm1', goesAt: null, queued: {}, notSent: {} }));
    const offer = calls({ sendInvitationOffer: send });

    await sendInvitationOffer(offer, 'ev', 'key-1', 'sealed');
    await sendInvitationOffer(offer, 'ev', 'key-1', 'sealed');

    expect(send.mock.calls).toEqual([
      ['ev', 'key-1', 'sealed', false, false],
      ['ev', 'key-1', 'sealed', false, false],
    ]);
  });
});

<?php

declare(strict_types=1);

namespace App\Domain\Messaging\GuestMessages;

use App\Domain\Messaging\Audience\GuestAudienceResolver;
use App\Domain\Messaging\Model\Audience;
use App\Domain\Messaging\Model\PlannedDelivery;
use App\Domain\Messaging\Sms\SmsQuietHours;
use App\Domain\Messaging\Sms\SmsRecipientZoneResolver;
use App\Entity\Event;
use App\Entity\Guest;
use App\Enum\DeliveryNotSentReason;
use App\Enum\EventPhase;
use App\Enum\GuestChannel;
use App\Repository\GuestRepository;
use DateTimeZone;
use Psl\Dict;
use Psl\Iter;
use Psl\Type;
use Psl\Vec;
use Psr\Clock\ClockInterface;
use Symfony\Component\Uid\Uuid;

/** Who a message reaches by email and why the rest can't be told (sc-3942, an opt-out sc-3969): the check before Send and the send itself read this one rule, so their counts never drift. */
final readonly class GuestReach
{
    private const int CHUNK = 500;

    public function __construct(
        private GuestAudienceResolver $guestAudienceResolver,
        private GuestRepository $guestRepository,
        private GuestSuppressions $guestSuppressions,
        private ClockInterface $clock,
    ) {
    }

    /** @return list<PlannedDelivery> one per guest in the audience, in the resolver's order */
    public function plan(Event $event, Audience $audience): array
    {
        $ids = [];
        $after = null;

        do {
            $chunk = $this->guestAudienceResolver->resolve($audience, $after, self::CHUNK);
            $ids = [...$ids, ...$chunk];
            $after = Iter\last($chunk);
        } while (self::CHUNK === Iter\count($chunk));

        return $this->deliveries($event->getOrganisation()->getId(), $ids);
    }

    /**
     * @param list<Uuid> $ids
     *
     * @return list<PlannedDelivery> one per guest still on the event, in the order given
     */
    public function deliveries(Uuid $organisation, array $ids): array
    {
        if ([] === $ids) {
            return [];
        }

        $guests = Dict\from_entries(Vec\map(
            Type\vec(Type\instance_of(Guest::class))->coerce($this->guestRepository->findBy(['id' => $ids])),
            static fn (Guest $guest): array => [$guest->getId()->toRfc4122(), $guest],
        ));
        $stopped = $this->guestSuppressions->among($organisation, GuestChannel::Email, Vec\filter_nulls(Vec\map(Vec\values($guests), static fn (Guest $guest): ?string => $guest->getEmail())));

        return Vec\filter_nulls(Vec\map($ids, static function (Uuid $id) use ($guests, $stopped): ?PlannedDelivery {
            $guest = $guests[$id->toRfc4122()] ?? null;

            if (null === $guest) {
                return null;
            }

            $address = $guest->getEmail();
            $reason = match (true) {
                null === $address || '' === $address => DeliveryNotSentReason::NoAddress,
                $guest->isEmailBouncing() => DeliveryNotSentReason::Bouncing,
                isset($stopped[$address]) => $stopped[$address]->notSent(),
                default => null,
            };

            return new PlannedDelivery($id, $guest->getFullName() ?? '', '' === $address ? null : $address, $reason);
        }));
    }

    /**
     * @param list<PlannedDelivery> $emails the guests the message is for, from plan()
     *
     * @return list<PlannedDelivery> one text per guest, in the same order: queued to their mobile, or Not sent with why (no mobile, stopped texts)
     */
    public function texts(Event $event, array $emails): array
    {
        $guests = Dict\from_entries(Vec\map(
            Type\vec(Type\instance_of(Guest::class))->coerce($this->guestRepository->findBy(['id' => Vec\map($emails, static fn (PlannedDelivery $delivery): Uuid => $delivery->recipientId)])),
            static fn (Guest $guest): array => [$guest->getId()->toRfc4122(), $guest],
        ));
        $stopped = $this->guestSuppressions->among($event->getOrganisation()->getId(), GuestChannel::Texts, Vec\filter_nulls(Vec\map(Vec\values($guests), static fn (Guest $guest): ?string => $guest->getMobile())));

        $now = $this->clock->now();
        // While the event is Happening now a text is about tonight, and goes at once.
        $waits = EventPhase::HappeningNow !== EventPhase::of($event->getStatus(), $event->getStartsAt(), $event->getEndsAt(), $now);
        $eventZone = new DateTimeZone($event->getTimeZone());

        return Vec\map($emails, static function (PlannedDelivery $delivery) use ($guests, $stopped, $waits, $eventZone, $now): PlannedDelivery {
            $number = $guests[$delivery->recipientId->toRfc4122()]?->getMobile();
            $reason = match (true) {
                null === $number || '' === $number => DeliveryNotSentReason::NoAddress,
                isset($stopped[$number]) => DeliveryNotSentReason::OptedOut,
                default => null,
            };

            $notBefore = null === $reason && $waits && null !== $number ? SmsQuietHours::releaseAt($now, SmsRecipientZoneResolver::resolve($number, $eventZone, $now)) : null;

            return new PlannedDelivery($delivery->recipientId, $delivery->name, '' === $number ? null : $number, $reason, $notBefore);
        });
    }
}

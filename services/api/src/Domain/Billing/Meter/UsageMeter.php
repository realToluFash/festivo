<?php

declare(strict_types=1);

namespace App\Domain\Billing\Meter;

use App\Domain\Billing\Catalogue\Catalogue;
use App\Domain\Billing\Catalogue\Model\Allowance;
use App\Domain\Billing\Catalogue\Model\PlanTerms;
use App\Domain\Billing\Credits\CreditLedger;
use App\Domain\Billing\Meter\Exception\ReservationRefused;
use App\Domain\Billing\Meter\Exception\UnknownReservation;
use App\Domain\Billing\Meter\Model\Hold;
use App\Domain\Billing\Meter\Model\MeteredUse;
use App\Domain\Billing\Meter\Model\ReleasedHolds;
use App\Domain\Billing\Meter\Model\UsageForecast;
use App\Entity\BillingAccount;
use App\Entity\CatalogueVersion;
use App\Entity\Organisation;
use App\Entity\UsageHoldRelease;
use App\Entity\UsageRecord;
use App\Entity\UsageReservation;
use App\Enum\PriceGap;
use App\Enum\UsageKind;
use App\Enum\UsageLine;
use App\Enum\UsagePayer;
use App\Repository\SubscriptionRepository;
use DateTimeImmutable;
use DateTimeZone;
use Doctrine\DBAL\ArrayParameterType;
use Doctrine\DBAL\Connection;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\EntityManagerInterface;
use InvalidArgumentException;
use LogicException;
use Psl\Math;
use Psl\Type;
use Psl\Vec;
use Psr\Clock\ClockInterface;
use Psr\Log\LoggerInterface;
use Symfony\Component\Uid\Uuid;

/** The one meter (sc-3929). Each write locks the billing account, so two sends from any of its organisations never both take its last units. */
final readonly class UsageMeter
{
    public const int RELEASE_AFTER_HOURS = 24;

    /** Meta's default time-to-live for a utility or marketing template: it stops trying to deliver after that. */
    public const int RELEASE_HANDED_OFF_AFTER_DAYS = 30;

    private const string DATETIME = 'Y-m-d H:i:s';

    public function __construct(
        private EntityManagerInterface $entityManager,
        private SubscriptionRepository $subscriptionRepository,
        private SubscriptionPeriods $subscriptionPeriods,
        private Catalogue $catalogue,
        private UnitPricer $unitPricer,
        private UsagePublisher $usagePublisher,
        private UsageWarnings $usageWarnings,
        private ClockInterface $clock,
        private LoggerInterface $logger,
        private CreditLedger $creditLedger,
    ) {
    }

    public function reserve(Uuid $organisationId, MeteredUse $use, bool $untilDue = false): Hold
    {
        $subscription = $this->subscriptionRepository->findCurrentOf($organisationId);
        $version = $this->catalogue->unitCosts();
        $creditsPerUnit = $this->unitPricer->in($version, $use);
        $now = $this->now();
        $inForce = $this->subscriptionPeriods->containing($subscription, $now);
        $period = $inForce->period;
        $allowance = self::allowance($inForce->terms, $use->kind);
        $organisation = $subscription->getOrganisation();
        $account = $subscription->getBillingAccount();

        $reservation = $this->connection()->transactional(function () use ($organisation, $account, $version, $creditsPerUnit, $now, $period, $allowance, $use, $untilDue): UsageReservation {
            $balance = $this->lockAccount($account->getId());
            [$includedUnits, $creditUnits, $credits] = self::split($use, $this->includedFree($organisation->getId(), $period->start, $use->kind, $allowance), $creditsPerUnit);
            $free = $balance['credit_balance'] - $balance['credits_held'];

            if (UsageKind::Email !== $use->kind && $credits > $free) {
                throw new ReservationRefused($use->kind, $credits, $free);
            }

            $reservation = new UsageReservation(
                $organisation,
                $account,
                $use->kind,
                $use->quantity,
                $use->country,
                $use->whatsAppCategory,
                $this->versionNamed($version->versionId),
                $creditsPerUnit,
                $period->start,
                $includedUnits,
                $creditUnits,
                $now,
                $untilDue ? null : $now,
                $use->line,
            );
            $this->entityManager->persist($reservation);
            $this->entityManager->flush();

            $this->addToTotals($organisation->getId(), $period->start, $use->kind, includedHeld: $includedUnits);
            $this->addToAccount($account->getId(), held: $credits);

            return $reservation;
        });

        $this->usagePublisher->changed($organisationId);

        return new Hold($reservation->getId(), $use->kind, $use->quantity, $reservation->getIncludedUnits(), $reservation->getCreditUnits(), $version->versionId, $creditsPerUnit);
    }

    /**
     * What these uses would take if they were reserved now, one after another (sc-3946), without holding anything. A use the credits do not cover is not covered, and the ones after it are still tried. A use with no price is not waiting for credits either (topping up would never send it): it takes nothing, and is named as such.
     *
     * @param list<MeteredUse> $uses
     * @param list<Uuid>       $freeing the organisation's own holds counted as given back first, as when one set of holds is to take another's place
     */
    public function forecast(Uuid $organisationId, array $uses, array $freeing = []): UsageForecast
    {
        $subscription = $this->subscriptionRepository->findCurrentOf($organisationId);
        $version = $this->catalogue->unitCosts();
        $inForce = $this->subscriptionPeriods->containing($subscription, $this->now());
        $account = Type\shape(['credit_balance' => Type\int(), 'credits_held' => Type\int()])->coerce($this->connection()->fetchAssociative(
            'SELECT credit_balance, credits_held FROM billing_accounts WHERE id = :id',
            ['id' => $subscription->getBillingAccount()->getId()->toRfc4122()],
        ));
        $freed = $this->freed($organisationId, $subscription->getBillingAccount()->getId(), $freeing);
        $free = $account['credit_balance'] - $account['credits_held'] + $freed['credits'];
        $included = [];
        $covered = [];
        $unpriced = [];
        $formulaRates = [];
        $taken = 0;
        $heldCredits = 0;
        $prices = $this->unitPricer->each($version, $uses);

        foreach ($uses as $place => $use) {
            $included[$use->kind->value] ??= $this->includedFree($organisationId, $inForce->period->start, $use->kind, self::allowance($inForce->terms, $use->kind)) + ($freed['included'][$use->kind->value] ?? 0);

            $price = $prices[$place];
            $text = UsageKind::Sms === $use->kind;

            if ($price instanceof PriceGap) {
                $covered[] = true;
                $unpriced[$place] = $price;

                continue;
            }

            if ($text && (null !== $use->checkedCreditsPerUnit || null === $version->smsPerSegment((string) $use->country))) {
                $formulaRates[(string) $use->country] = $price;
            }

            [$includedUnits, , $credits] = self::split($use, $included[$use->kind->value], $price);

            if (UsageKind::Email !== $use->kind && $credits > $free) {
                $covered[] = false;
                $heldCredits += $credits;

                continue;
            }

            $covered[] = true;
            $included[$use->kind->value] -= $includedUnits;
            $free -= $credits;
            $taken += $credits;
        }

        return new UsageForecast($covered, $taken, $account['credit_balance'] - $account['credits_held'] - $taken, $unpriced, $formulaRates, $heldCredits);
    }

    /**
     * @param list<Uuid> $reservationIds
     *
     * @return array{credits: int, included: array<string, int>} what giving back those of the organisation's holds still open would leave free on the account, and of each kind's allowance
     */
    private function freed(Uuid $organisationId, Uuid $accountId, array $reservationIds): array
    {
        if ([] === $reservationIds) {
            return ['credits' => 0, 'included' => []];
        }

        $rows = Type\vec(Type\shape(['kind' => Type\string(), 'included' => Type\int(), 'credits' => Type\int()]))->coerce($this->connection()->fetchAllAssociative(
            <<<'SQL'
                SELECT kind, SUM(included_held)::int AS included, COALESCE(SUM(credit_units_held * credits_per_unit) FILTER (WHERE billing_account_id = :account), 0)::int AS credits
                FROM usage_reservations
                WHERE organisation_id = :organisation AND released_at IS NULL AND id IN (:ids)
                GROUP BY kind
                SQL,
            ['organisation' => $organisationId->toRfc4122(), 'account' => $accountId->toRfc4122(), 'ids' => Vec\map($reservationIds, static fn (Uuid $id): string => $id->toRfc4122())],
            ['ids' => ArrayParameterType::STRING],
        ));
        $included = [];
        $credits = 0;

        foreach ($rows as $row) {
            $included[$row['kind']] = $row['included'];
            $credits += $row['credits'];
        }

        return ['credits' => $credits - $this->creditLedger->lapsingWith($accountId, $reservationIds), 'included' => $included];
    }

    /** @return array{int, int, int} the units the allowance takes, the units paid in credits, and those credits */
    private static function split(MeteredUse $use, int $includedFree, int $creditsPerUnit): array
    {
        $includedUnits = Math\minva($use->quantity, $includedFree);
        $creditUnits = $use->quantity - $includedUnits;

        return [$includedUnits, $creditUnits, $creditUnits * $creditsPerUnit];
    }

    /** @param ?int<1, max> $heldUnits how many of the reservation's units the message was sent under, when it settled as another kind; the delivered quantity otherwise */
    public function settle(Uuid $reservationId, string $idempotencyKey, MeteredUse $delivered, ?int $heldUnits = null): UsageRecord
    {
        $owner = $this->ownerOf($reservationId);

        $record = $this->connection()->transactional(function () use ($owner, $reservationId, $idempotencyKey, $delivered, $heldUnits): UsageRecord {
            $reservation = $this->locked($owner, $reservationId);

            if ($delivered->kind !== $reservation->getKind() && !($delivered->kind->isMessage() && $reservation->getKind()->isMessage())) {
                throw new InvalidArgumentException('Only a message settles as another kind: ' . $reservation->getKind()->value . ' was reserved, ' . $delivered->kind->value . ' settled.');
            }

            $units = $delivered->kind === $reservation->getKind() ? $delivered->quantity : $heldUnits ?? $delivered->quantity;
            $existing = $this->recordUnder($owner['organisation'], $delivered->kind, $idempotencyKey);

            if (null !== $existing) {
                return $this->settledBefore($existing, $reservation, $idempotencyKey, $units);
            }

            return $this->charge($reservation, $idempotencyKey, $delivered, $units);
        });

        $this->usagePublisher->changed($owner['organisation']);

        return $record;
    }

    public function release(Uuid $reservationId): void
    {
        $owner = $this->ownerOf($reservationId);

        $this->connection()->transactional(function () use ($owner, $reservationId): void {
            $reservation = $this->locked($owner, $reservationId);

            if (null !== $reservation->getReleasedAt()) {
                return;
            }

            [$included, $creditUnits] = $this->giveBack($reservation, \PHP_INT_MAX);
            $reservation->setReleasedAt($this->now());
            $this->entityManager->flush();

            $this->logger->info('A usage reservation was released.', ['reservationId' => $reservationId->toRfc4122(), 'includedUnits' => $included, 'creditUnits' => $creditUnits]);
        });

        $this->usagePublisher->changed($owner['organisation']);
    }

    /** True when the message may go to its channel now: marked under the account's lock, which the 24-hour release also takes, so exactly one of the two wins (sc-127811). */
    public function handOff(Uuid $reservationId): bool
    {
        $owner = $this->ownerOf($reservationId);

        return $this->connection()->transactional(function () use ($owner, $reservationId): bool {
            $reservation = $this->locked($owner, $reservationId);

            if (null !== $reservation->getReleasedAt()) {
                return false;
            }

            if (null === $reservation->getHandedOffAt()) {
                $reservation->setHandedOffAt($this->now());
                $this->entityManager->flush();
            }

            return true;
        });
    }

    /** Whether its hold went because its credits were taken back, not because it ran out of time (sc-201663). */
    public function isUnfunded(Uuid $reservationId): bool
    {
        return false !== $this->connection()->fetchOne('SELECT 1 FROM usage_reservations WHERE id = :id AND unfunded_at IS NOT NULL', ['id' => $reservationId->toRfc4122()]);
    }

    /** Credits held for what is already under way: a message handed to its channel, or anything held that is not a message. The caller holds the account's row lock. */
    public function spokenFor(Uuid $accountId): int
    {
        return Type\int()->coerce($this->connection()->fetchOne(
            <<<'SQL'
                SELECT COALESCE(SUM(credit_units_held * credits_per_unit), 0)::int
                FROM usage_reservations
                WHERE billing_account_id = :account AND released_at IS NULL AND (handed_off_at IS NOT NULL OR kind NOT IN (:messages))
                SQL,
            ['account' => $accountId->toRfc4122(), 'messages' => self::messages()],
            ['messages' => ArrayParameterType::STRING],
        ));
    }

    /** @return list<array{id: string, credits: int}> what each hold keeps in credits that no ended month pays for yet, the earliest set aside first. The caller holds the account's row lock. */
    public function creditHolds(Uuid $accountId, bool $underWayOnly): array
    {
        return Type\vec(Type\shape(['id' => Type\string(), 'credits' => Type\int()]))->coerce($this->connection()->fetchAllAssociative(
            <<<'SQL'
                SELECT held.id, held.credits
                FROM (
                    SELECT r.id, r.reserved_at, r.credit_units_held * r.credits_per_unit - (SELECT COALESCE(SUM(h.credits), 0) FROM included_credit_holds h WHERE h.reservation_id = r.id)::int AS credits
                    FROM usage_reservations r
                    WHERE r.billing_account_id = :account AND r.released_at IS NULL
                      AND (NOT :underWayOnly OR r.handed_off_at IS NOT NULL OR r.kind NOT IN (:messages))
                ) held
                WHERE held.credits > 0
                ORDER BY held.reserved_at, held.id
                SQL,
            ['account' => $accountId->toRfc4122(), 'underWayOnly' => $underWayOnly, 'messages' => self::messages()],
            ['underWayOnly' => Types::BOOLEAN, 'messages' => ArrayParameterType::STRING],
        ));
    }

    /** Once credits are taken back (sc-201663), the messages the balance no longer covers lose their holds, the last set aside first, so the earliest keep their credits. One an ended month pays for in full takes nothing from the others and keeps its own. The caller holds the account's row lock. */
    public function unfund(Uuid $accountId): void
    {
        $holds = Type\vec(Type\string())->coerce($this->connection()->fetchFirstColumn(
            <<<'SQL'
                SELECT id
                FROM usage_reservations
                WHERE billing_account_id = :account AND released_at IS NULL AND handed_off_at IS NULL AND kind IN (:messages)
                  AND credit_units_held * credits_per_unit > (SELECT COALESCE(SUM(credits), 0) FROM included_credit_holds WHERE reservation_id = usage_reservations.id)
                ORDER BY reserved_at DESC, id DESC
                SQL,
            ['account' => $accountId->toRfc4122(), 'messages' => self::messages()],
            ['messages' => ArrayParameterType::STRING],
        ));

        foreach ($holds as $id) {
            $balance = $this->lockAccount($accountId);

            if ($balance['credits_held'] <= $balance['credit_balance']) {
                return;
            }

            $reservation = $this->locked(['organisation' => $accountId, 'account' => $accountId], Uuid::fromString($id));
            $this->giveBack($reservation, \PHP_INT_MAX);
            $reservation->setReleasedAt($this->now());
            $reservation->setUnfundedAt($this->now());
            $this->entityManager->flush();
            $this->logger->info('A usage reservation lost its credits to a refund, a reversal or the end of its plan, and its message waits for others.', ['reservationId' => $id]);
        }
    }

    /** @return list<string> */
    private static function messages(): array
    {
        return Vec\map(Vec\filter(UsageKind::cases(), static fn (UsageKind $kind): bool => $kind->isMessage()), static fn (UsageKind $kind): string => $kind->value);
    }

    /** A cue text's hold whose text is now due: its 24 hours start, and the 24-hour release takes it if it is not handed off by then. */
    public function fallsDue(Uuid $reservationId): void
    {
        $this->connection()->executeStatement(
            'UPDATE usage_reservations SET due_at = :now WHERE id = :id AND due_at IS NULL',
            ['now' => $this->now()->format(self::DATETIME), 'id' => $reservationId->toRfc4122()],
        );
    }

    /** The hand-off did not go through and the message is to be tried again: its hold is back under the 24-hour release. */
    public function handBack(Uuid $reservationId): void
    {
        $owner = $this->ownerOf($reservationId);

        $this->connection()->transactional(function () use ($owner, $reservationId): void {
            $reservation = $this->locked($owner, $reservationId);
            $reservation->setHandedOffAt(null);
            $this->entityManager->flush();
        });
    }

    /** A hold settled in full while handed off has nothing left to give back, so the 30-day release leaves it as it is (sc-136460). */
    public function releaseExpired(): ReleasedHolds
    {
        $now = $this->now();
        $unsent = $now->modify('-' . self::RELEASE_AFTER_HOURS . ' hours');
        $unreported = $now->modify('-' . self::RELEASE_HANDED_OFF_AFTER_DAYS . ' days');
        $ids = Type\vec(Type\shape(['id' => Type\string(), 'handed_off' => Type\bool()]))->coerce($this->connection()->fetchAllAssociative(
            <<<'SQL'
                SELECT id, handed_off_at IS NOT NULL AS handed_off
                FROM usage_reservations
                WHERE released_at IS NULL
                  AND (
                      (handed_off_at IS NULL AND due_at <= :unsent)
                      OR (handed_off_at <= :unreported AND (included_held > 0 OR credit_units_held > 0))
                  )
                ORDER BY reserved_at
                SQL,
            ['unsent' => $unsent->format(self::DATETIME), 'unreported' => $unreported->format(self::DATETIME)],
        ));
        $stopped = [];
        $unreportedReleased = [];

        foreach ($ids as $row) {
            $id = Uuid::fromString($row['id']);

            if (!$this->expire($id, $row['handed_off'] ? $unreported : null, $unsent)) {
                continue;
            }

            if ($row['handed_off']) {
                $unreportedReleased[] = $id;
            } else {
                $stopped[] = $id;
            }
        }

        return new ReleasedHolds($stopped, $unreportedReleased);
    }

    /** Checked again under the lock: a hand-off since the read keeps a hold its 24 hours would have released. */
    private function expire(Uuid $reservationId, ?DateTimeImmutable $handedOffBy, DateTimeImmutable $dueBy): bool
    {
        $owner = $this->ownerOf($reservationId);

        $released = $this->connection()->transactional(function () use ($owner, $reservationId, $handedOffBy, $dueBy): bool {
            $reservation = $this->locked($owner, $reservationId);
            $handedOffAt = $reservation->getHandedOffAt();
            $dueAt = $reservation->getDueAt();
            $due = null === $handedOffBy
                ? null === $handedOffAt && null !== $dueAt && $dueAt <= $dueBy
                : null !== $handedOffAt && $handedOffAt <= $handedOffBy && ($reservation->getIncludedHeld() > 0 || $reservation->getCreditUnitsHeld() > 0);

            if (null !== $reservation->getReleasedAt() || !$due) {
                return false;
            }

            [$included, $creditUnits] = $this->giveBack($reservation, \PHP_INT_MAX);
            $reservation->setReleasedAt($this->now());
            $this->entityManager->flush();

            $this->logger->info(
                null === $handedOffBy ? 'A usage reservation went 24 hours without its message being handed off: it is released and the message is not sent.' : 'A usage reservation went 30 days after hand-off with no report from its channel and is released.',
                ['reservationId' => $reservationId->toRfc4122(), 'includedUnits' => $included, 'creditUnits' => $creditUnits],
            );

            return true;
        });

        if ($released) {
            $this->usagePublisher->changed($owner['organisation']);
        }

        return $released;
    }

    /** An email, recorded as it is handed to the channel: email is never reserved against a balance and never blocks a send (sc-3929, 19 Oct). */
    public function record(Uuid $organisationId, string $idempotencyKey, MeteredUse $use): UsageRecord
    {
        if (UsageKind::Email !== $use->kind) {
            throw new InvalidArgumentException('Only email is recorded without a reservation: ' . $use->kind->value . ' reserves first.');
        }

        $subscription = $this->subscriptionRepository->findCurrentOf($organisationId);
        $version = $this->catalogue->unitCosts();
        $creditsPerUnit = $this->unitPricer->in($version, $use);
        $now = $this->now();
        $inForce = $this->subscriptionPeriods->containing($subscription, $now);
        $period = $inForce->period;
        $allowance = self::allowance($inForce->terms, $use->kind);
        $organisation = $subscription->getOrganisation();
        $account = $subscription->getBillingAccount();

        $record = $this->connection()->transactional(function () use ($organisation, $account, $idempotencyKey, $use, $version, $creditsPerUnit, $now, $period, $allowance): UsageRecord {
            $balance = $this->lockAccount($account->getId());
            $existing = $this->recordUnder($organisation->getId(), $use->kind, $idempotencyKey);

            if (null !== $existing) {
                return $existing;
            }

            $included = Math\minva($use->quantity, $this->includedFree($organisation->getId(), $period->start, $use->kind, $allowance));
            $price = ($use->quantity - $included) * $creditsPerUnit;
            $credits = Math\maxva(0, Math\minva($price, $balance['credit_balance'] - $balance['credits_held']));

            $record = $this->written($organisation, $account, $use, $idempotencyKey, $now, $period->start, $included, $credits, $this->versionNamed($version->versionId), $creditsPerUnit, null);
            $this->addToTotals($organisation->getId(), $period->start, $use->kind, used: $use->quantity, includedUsed: $included, creditsTaken: $credits);
            $this->creditLedger->used($account->getId(), $organisation->getId(), $credits, self::usedFor($record));

            if ($price > $credits) {
                $this->logger->notice('An email went beyond what the balance had free.', ['recordId' => $record->getId()->toRfc4122(), 'creditsTaken' => $credits, 'price' => $price]);
            }

            return $record;
        });

        $this->usagePublisher->changed($organisationId);

        return $record;
    }

    /** @param int<0, max> $bytes a gauge: one measurement per organisation per day, the day's latest standing, never reserved, settled or taken from credits */
    public function measureStorage(Uuid $organisationId, DateTimeImmutable $day, int $bytes): UsageRecord
    {
        $subscription = $this->subscriptionRepository->findCurrentOf($organisationId);
        $now = $this->now();
        $inForce = $this->subscriptionPeriods->containing($subscription, $now);
        $period = $inForce->period;
        $key = $organisationId->toRfc4122() . '/' . $day->setTimezone(new DateTimeZone('UTC'))->format('Y-m-d');
        $organisation = $subscription->getOrganisation();
        $account = $subscription->getBillingAccount();

        $record = $this->connection()->transactional(function () use ($organisation, $account, $bytes, $now, $inForce, $period, $key): UsageRecord {
            $this->lockAccount($account->getId());
            $record = $this->recordUnder($organisation->getId(), UsageKind::StorageBytes, $key);

            if (null === $record) {
                $record = new UsageRecord($organisation, $account, UsageKind::StorageBytes, $key, $bytes, null, null, $now, $period->start, UsagePayer::Included, $bytes, 0, null, 0, null, false, UsageLine::Other);
                $this->entityManager->persist($record);
            } else {
                $record->remeasure($bytes, $now, $period->start);
            }

            $this->entityManager->flush();

            $this->connection()->executeStatement(
                <<<'SQL'
                    INSERT INTO usage_totals (organisation_id, period_start, kind, used, included_used, included_held, credits_taken)
                    VALUES (:organisation, :start, 'storage_bytes', :bytes, 0, 0, 0)
                    ON CONFLICT (organisation_id, period_start, kind) DO UPDATE SET used = EXCLUDED.used
                    SQL,
                ['organisation' => $organisation->getId()->toRfc4122(), 'start' => $period->start->format(self::DATETIME), 'bytes' => $bytes],
            );
            $this->usageWarnings->after($organisation->getId(), $period, UsageKind::StorageBytes, $bytes, self::allowance($inForce->terms, UsageKind::StorageBytes), 0);

            return $record;
        });

        $this->usagePublisher->changed($organisationId);

        return $record;
    }

    /** A key recorded from another reservation gives back this one's hold for the message, once (sc-3929, 27 Oct). */
    private function settledBefore(UsageRecord $existing, UsageReservation $reservation, string $idempotencyKey, int $units): UsageRecord
    {
        $settledAgainst = $existing->getReservation();

        if (null !== $settledAgainst && $settledAgainst->getId()->equals($reservation->getId())) {
            return $existing;
        }

        $scope = $existing->getKeyScope();
        $released = $this->entityManager->getRepository(UsageHoldRelease::class)->findOneBy(['reservation' => $reservation, 'keyScope' => $scope, 'idempotencyKey' => $idempotencyKey]);

        if (null !== $released) {
            return $existing;
        }

        [$included, $creditUnits] = $this->giveBack($reservation, $units);
        $this->entityManager->persist(new UsageHoldRelease($reservation, $scope, $idempotencyKey, $included + $creditUnits, $this->now()));
        $this->entityManager->flush();

        $this->logger->info('A settle under a key already recorded from another reservation released its own hold.', ['reservationId' => $reservation->getId()->toRfc4122(), 'recordId' => $existing->getId()->toRfc4122()]);

        return $existing;
    }

    private function charge(UsageReservation $reservation, string $idempotencyKey, MeteredUse $delivered, int $units): UsageRecord
    {
        if (null !== $reservation->getReleasedAt()) {
            return $this->afterRelease($reservation, $idempotencyKey, $delivered);
        }

        [$fromIncluded, $fromCredits] = $this->takeFromHold($reservation, $units);
        $beyond = $units - $fromIncluded - $fromCredits;
        $organisationId = $reservation->getOrganisation()->getId();
        $periodStart = $reservation->getPeriodStart();
        $reservedPrice = $reservation->getCreditsPerUnit();
        // Never above the hold (sc-127811): Soirely absorbs a dearer delivery or more units than were held, so the balance never goes below 0.
        $held = $fromCredits * $reservedPrice;
        // A WhatsApp message Meta billed in another category than it was reserved in is priced as it was billed (sc-110578).
        $sameKind = $delivered->kind === $reservation->getKind() && $delivered->whatsAppCategory === $reservation->getWhatsAppCategory();
        $paidByReservedUnit = false;
        $inForce = $this->subscriptionPeriods->containing($this->subscriptionRepository->findCurrentOf($organisationId), $periodStart);
        $terms = $inForce->terms;
        $free = $this->includedFree($organisationId, $periodStart, $delivered->kind, self::allowance($terms, $delivered->kind));

        if ($sameKind) {
            $version = $reservation->getUnitCostVersion();
            $creditsPerUnit = $reservedPrice;
            $included = $fromIncluded + Math\minva($beyond, $free);
            $credits = Math\minva(($delivered->quantity - $included) * $creditsPerUnit, $held);
        } else {
            [$pricedBy, $creditsPerUnit] = $this->unitPricer->fromVersion($this->catalogue->unitCostsVersion($reservation->getUnitCostVersion()->getId()), $delivered, $reservation->getReservedAt());
            $version = $this->versionNamed($pricedBy->versionId);
            $paidByReservedUnit = $creditsPerUnit > 0 && $fromIncluded > 0;
            $included = $paidByReservedUnit ? 1 : Math\minva($delivered->quantity, $free);
            $credits = $paidByReservedUnit ? 0 : Math\minva(($delivered->quantity - $included) * $creditsPerUnit, $held);
        }

        $record = $this->written($reservation->getOrganisation(), $reservation->getBillingAccount(), $delivered, $idempotencyKey, $this->now(), $periodStart, $included, $credits, $version, $creditsPerUnit, $reservation);

        if ($sameKind) {
            $this->addToTotals($organisationId, $periodStart, $delivered->kind, used: $delivered->quantity, includedUsed: $included, includedHeld: -$fromIncluded, creditsTaken: $credits);
        } elseif ($paidByReservedUnit) {
            $this->addToTotals($organisationId, $periodStart, $reservation->getKind(), used: $included, includedUsed: $included, includedHeld: -$fromIncluded);
        } else {
            $this->addToTotals($organisationId, $periodStart, $reservation->getKind(), includedHeld: -$fromIncluded);
            $this->addToTotals($organisationId, $periodStart, $delivered->kind, used: $delivered->quantity, includedUsed: $included, creditsTaken: $credits);
        }

        $this->addToAccount($reservation->getBillingAccount()->getId(), held: -$held);
        $this->creditLedger->used($reservation->getBillingAccount()->getId(), $organisationId, $credits, self::usedFor($record), $reservation->getId());
        $this->letGo($reservation);

        if (UsageKind::AiRequest === $delivered->kind) {
            $this->usageWarnings->after($organisationId, $inForce->period, UsageKind::AiRequest, $this->used($organisationId, $periodStart, UsageKind::AiRequest), self::allowance($terms, UsageKind::AiRequest), $this->catalogue->unitCosts()->aiProposal);
        }

        if ($beyond > 0 || ($delivered->quantity - $included) * $creditsPerUnit > $credits) {
            $this->logger->notice('A settle went beyond what its reservation held.', ['reservationId' => $reservation->getId()->toRfc4122(), 'recordId' => $record->getId()->toRfc4122(), 'creditsTaken' => $credits]);
        }

        return $record;
    }

    /** Its hold was given back, by its channel's failure or by 30 days without a report: the use is recorded, and nothing is charged (sc-127811). */
    private function afterRelease(UsageReservation $reservation, string $idempotencyKey, MeteredUse $delivered): UsageRecord
    {
        $record = $this->written($reservation->getOrganisation(), $reservation->getBillingAccount(), $delivered, $idempotencyKey, $this->now(), $reservation->getPeriodStart(), 0, 0, $reservation->getUnitCostVersion(), $reservation->getCreditsPerUnit(), $reservation);
        $this->addToTotals($reservation->getOrganisation()->getId(), $reservation->getPeriodStart(), $delivered->kind, used: $delivered->quantity);

        $this->logger->notice('A settle came after its reservation was released and charges nothing.', ['reservationId' => $reservation->getId()->toRfc4122(), 'recordId' => $record->getId()->toRfc4122()]);

        return $record;
    }

    private function written(
        Organisation $organisation,
        BillingAccount $account,
        MeteredUse $use,
        string $idempotencyKey,
        DateTimeImmutable $now,
        DateTimeImmutable $periodStart,
        int $included,
        int $credits,
        CatalogueVersion $version,
        int $creditsPerUnit,
        ?UsageReservation $reservation,
    ): UsageRecord {
        $record = new UsageRecord(
            $organisation,
            $account,
            $use->kind,
            $idempotencyKey,
            $use->quantity,
            $use->country,
            $use->whatsAppCategory,
            $now,
            $periodStart,
            $included > 0 && 0 === $credits ? UsagePayer::Included : UsagePayer::Credits,
            $included,
            $credits,
            $version,
            $creditsPerUnit,
            $reservation,
            false,
            $reservation?->getLine() ?? $use->line,
        );
        $this->entityManager->persist($record);
        $this->entityManager->flush();

        return $record;
    }

    /** @return array{int, int} the included units and the credit units taken, included first */
    private function takeFromHold(UsageReservation $reservation, int $units): array
    {
        $included = Math\minva($units, $reservation->getIncludedHeld());
        $creditUnits = Math\minva($units - $included, $reservation->getCreditUnitsHeld());
        $reservation->setIncludedHeld($reservation->getIncludedHeld() - $included);
        $reservation->setCreditUnitsHeld($reservation->getCreditUnitsHeld() - $creditUnits);
        $this->entityManager->flush();

        return [$included, $creditUnits];
    }

    /** @return array{int, int} the included units and the credit units given back */
    private function giveBack(UsageReservation $reservation, int $units): array
    {
        [$included, $creditUnits] = $this->takeFromHold($reservation, $units);
        $this->addToTotals($reservation->getOrganisation()->getId(), $reservation->getPeriodStart(), $reservation->getKind(), includedHeld: -$included);
        $this->addToAccount($reservation->getBillingAccount()->getId(), held: -($creditUnits * $reservation->getCreditsPerUnit()));
        $this->letGo($reservation);

        return [$included, $creditUnits];
    }

    private function letGo(UsageReservation $reservation): void
    {
        $this->creditLedger->letGo($reservation->getBillingAccount()->getId(), $reservation->getId(), $reservation->getCreditUnitsHeld() * $reservation->getCreditsPerUnit());
    }

    /** @return array{organisation: Uuid, account: Uuid} */
    private function ownerOf(Uuid $reservationId): array
    {
        $row = $this->connection()->fetchAssociative('SELECT organisation_id, billing_account_id FROM usage_reservations WHERE id = :id', ['id' => $reservationId->toRfc4122()]);

        if (false === $row) {
            throw new UnknownReservation('No reservation ' . $reservationId->toRfc4122() . ' to settle or release.');
        }

        $row = Type\shape(['organisation_id' => Type\string(), 'billing_account_id' => Type\string()])->coerce($row);

        return ['organisation' => Uuid::fromString($row['organisation_id']), 'account' => Uuid::fromString($row['billing_account_id'])];
    }

    /** @param array{organisation: Uuid, account: Uuid} $owner */
    private function locked(array $owner, Uuid $reservationId): UsageReservation
    {
        $this->lockAccount($owner['account']);
        $reservation = $this->entityManager->find(UsageReservation::class, $reservationId) ?? throw new UnknownReservation('No reservation ' . $reservationId->toRfc4122() . ' to settle or release.');
        $this->entityManager->refresh($reservation);

        return $reservation;
    }

    private function recordUnder(Uuid $organisationId, UsageKind $kind, string $idempotencyKey): ?UsageRecord
    {
        return $this->entityManager->getRepository(UsageRecord::class)->findOneBy(['organisation' => $organisationId, 'keyScope' => $kind->keyScope(), 'idempotencyKey' => $idempotencyKey]);
    }

    private static function allowance(PlanTerms $terms, UsageKind $kind): Allowance
    {
        return $terms->limit($kind->limit())->allowance;
    }

    /** @return int<0, max> what the period's included amount has left that no reservation holds */
    private function includedFree(Uuid $organisationId, DateTimeImmutable $periodStart, UsageKind $kind, Allowance $allowance): int
    {
        if (null === $allowance->amount) {
            return \PHP_INT_MAX;
        }

        $taken = Type\int()->coerce($this->connection()->fetchOne(
            'SELECT included_used + included_held FROM usage_totals WHERE organisation_id = :organisation AND period_start = :start AND kind = :kind',
            ['organisation' => $organisationId->toRfc4122(), 'start' => $periodStart->format(self::DATETIME), 'kind' => $kind->value],
        ) ?: 0);

        return Math\maxva(0, $allowance->amount - $taken);
    }

    /** @return int<0, max> */
    private function used(Uuid $organisationId, DateTimeImmutable $periodStart, UsageKind $kind): int
    {
        return Type\uint()->coerce($this->connection()->fetchOne(
            'SELECT used FROM usage_totals WHERE organisation_id = :organisation AND period_start = :start AND kind = :kind',
            ['organisation' => $organisationId->toRfc4122(), 'start' => $periodStart->format(self::DATETIME), 'kind' => $kind->value],
        ) ?: 0);
    }

    /** @return array{credit_balance: int, credits_held: int} */
    private function lockAccount(Uuid $accountId): array
    {
        $row = $this->connection()->fetchAssociative('SELECT credit_balance, credits_held FROM billing_accounts WHERE id = :id FOR UPDATE', ['id' => $accountId->toRfc4122()]);

        if (false === $row) {
            throw new LogicException('A usage write names a billing account that does not exist.');
        }

        return Type\shape(['credit_balance' => Type\int(), 'credits_held' => Type\int()])->coerce($row);
    }

    private function addToTotals(Uuid $organisationId, DateTimeImmutable $periodStart, UsageKind $kind, int $used = 0, int $includedUsed = 0, int $includedHeld = 0, int $creditsTaken = 0): void
    {
        $this->connection()->executeStatement(
            <<<'SQL'
                INSERT INTO usage_totals (organisation_id, period_start, kind, used, included_used, included_held, credits_taken)
                VALUES (:organisation, :start, :kind, :used, :included_used, :included_held, :credits_taken)
                ON CONFLICT (organisation_id, period_start, kind) DO UPDATE SET
                    used          = usage_totals.used + EXCLUDED.used,
                    included_used = usage_totals.included_used + EXCLUDED.included_used,
                    included_held = usage_totals.included_held + EXCLUDED.included_held,
                    credits_taken = usage_totals.credits_taken + EXCLUDED.credits_taken
                SQL,
            [
                'organisation' => $organisationId->toRfc4122(),
                'start' => $periodStart->format(self::DATETIME),
                'kind' => $kind->value,
                'used' => $used,
                'included_used' => $includedUsed,
                'included_held' => $includedHeld,
                'credits_taken' => $creditsTaken,
            ],
        );
    }

    /** What is set aside; the balance itself changes only by a ledger line (sc-3932). */
    private function addToAccount(Uuid $accountId, int $held): void
    {
        $this->connection()->executeStatement(
            'UPDATE billing_accounts SET credits_held = credits_held + :held WHERE id = :id',
            ['held' => $held, 'id' => $accountId->toRfc4122()],
        );
    }

    private static function usedFor(UsageRecord $record): string
    {
        return 'usage/' . $record->getId()->toRfc4122();
    }

    private function versionNamed(Uuid $versionId): CatalogueVersion
    {
        return $this->entityManager->getReference(CatalogueVersion::class, $versionId) ?? throw new LogicException('No catalogue version ' . $versionId->toRfc4122() . '.');
    }

    private function connection(): Connection
    {
        return $this->entityManager->getConnection();
    }

    private function now(): DateTimeImmutable
    {
        $now = $this->clock->now()->setTimezone(new DateTimeZone('UTC'));

        // The columns keep whole seconds, so a record reads back as it was written.
        return $now->setTime((int) $now->format('G'), (int) $now->format('i'), (int) $now->format('s'));
    }
}

<?php

declare(strict_types=1);

namespace App\Domain\Billing\PlanChange;

use App\Domain\Billing\Catalogue\Model\PlanTerms;
use App\Domain\Billing\HardLimits;
use App\Domain\Billing\Interfaces\HardLimitsInterface;
use App\Domain\Billing\PlanChange\Model\Meter;
use App\Domain\Billing\PlanChange\Model\PlanDifference;
use App\Domain\Organisation\Plan\EnterpriseSettings;
use App\Entity\Organisation;
use App\Enum\CatalogueLimit;
use App\Enum\PlanFeature;
use App\Repository\EventRepository;
use Psl\Iter;
use Psl\Vec;
use Psr\Clock\ClockInterface;

/** What changes for one organisation, in its own numbers, were it on another plan (sc-3935). */
final readonly class PlanDifferences
{
    public function __construct(
        private EventRepository $eventRepository,
        private HardLimitsInterface $hardLimits,
        private EnterpriseSettings $enterpriseSettings,
        private ClockInterface $clock,
    ) {
    }

    public function meter(Organisation $organisation): Meter
    {
        return new Meter(
            $this->eventRepository->countActiveIn($organisation, $this->clock->now()),
            $this->hardLimits->seatsUsed($organisation),
        );
    }

    public function between(
        Organisation $organisation,
        PlanTerms $current,
        PlanTerms $target,
        Meter $meter,
    ): PlanDifference {
        $down = $target->plan->isBelow($current->plan);
        $allowed = static fn (PlanTerms $terms, CatalogueLimit $limit): ?int => $terms->limit($limit)->allowance->amount;

        $hard = static function (CatalogueLimit $limit, int $have) use ($current, $target, $down, $allowed): array {
            $was = $allowed($current, $limit);
            $will = $allowed($target, $limit);

            return [
                $down && null !== $will && $have > $will ? ['have' => $have, 'allowed' => $will] : null,
                !$down && null !== $was && $have >= $was && (null === $will || $will > $was)
                    ? ['have' => $have, 'allowed' => $was]
                    : null,
            ];
        };

        [$eventsOver, $eventsFreed] = $hard(CatalogueLimit::LiveEvents, $meter->liveEvents);
        [$seatsOver, $seatsFreed] = $hard(CatalogueLimit::TeamSeats, $meter->teamSeats);

        // Over the lower plan's limit on the way down; over today's, which the higher plan lifts, on the way up.
        $bound = $allowed($down ? $target : $current, CatalogueLimit::GuestsPerEvent);
        $lifted = $down || null === $allowed($target, CatalogueLimit::GuestsPerEvent);
        $events = null === $bound || !$lifted
            ? 0
            : $this->eventRepository->countUnfinishedOver($organisation, $this->clock->now(), $bound);
        $people = 0 === $events || null === $bound ? null : ['events' => $events, 'allowed' => $bound];

        $configured = $down
            ? $this->enterpriseSettings->switchedOff($organisation, $current, $target)
            : $this->enterpriseSettings->switchedOff($organisation, $target, $current);

        return new PlanDifference(
            $eventsOver,
            $down ? $people : null,
            $seatsOver,
            $eventsFreed,
            $down || null === $people ? null : [...$people, 'most' => HardLimits::peopleAllowed($allowed($target, CatalogueLimit::GuestsPerEvent))],
            $seatsFreed,
            self::monthly($target),
            self::monthly($current),
            $down ? $configured : [],
            $down ? [] : $configured,
            $down ? [] : Vec\filter(
                $target->features(),
                static fn (PlanFeature $feature): bool => !$current->unlocks($feature) && !Iter\contains($configured, $feature),
            ),
            $allowed($target, CatalogueLimit::LiveEvents),
            $allowed($target, CatalogueLimit::TeamSeats),
        );
    }

    /** @return array<string, ?int> every limit Compare plans shows, in its order; null is unlimited */
    public static function limits(PlanTerms $terms): array
    {
        $allowed = static fn (CatalogueLimit $limit): ?int => $terms->limit($limit)->allowance->amount;

        return [
            'liveEvents' => $allowed(CatalogueLimit::LiveEvents),
            'peoplePerEvent' => HardLimits::peopleAllowed($allowed(CatalogueLimit::GuestsPerEvent)),
            'teamSeats' => $allowed(CatalogueLimit::TeamSeats),
            ...self::monthly($terms),
        ];
    }

    /** @return array{email: ?int, assistantDrafts: ?int, storageBytes: ?int, credits: ?int} */
    public static function monthly(PlanTerms $terms): array
    {
        return [
            'email' => $terms->limit(CatalogueLimit::Email)->allowance->amount,
            'assistantDrafts' => $terms->limit(CatalogueLimit::AiRequests)->allowance->amount,
            'storageBytes' => $terms->limit(CatalogueLimit::StorageBytes)->allowance->amount,
            'credits' => $terms->limit(CatalogueLimit::Credits)->allowance->amount,
        ];
    }
}

<?php

declare(strict_types=1);

namespace App\Domain\Budget\Assistant;

use App\Domain\Budget\Template\ActualRates;
use App\Domain\Budget\Template\BudgetSources;
use App\Entity\Event;
use App\Entity\User;
use App\Enum\CostBasis;
use App\Enum\CostCategory;
use App\Enum\EventType;
use App\Locale\NameNormaliser;
use App\Repository\BudgetLineRepository;
use DateTimeImmutable;
use Psl\Dict;
use Psl\Vec;

/** What the asking person's past budgets say a line costs (sc-108): the organisation's concluded events whose budget they can read, as Calibration counts them (sc-96), in this event's currency and of its type, every type for an Other event. A past cost counts for a line of the same category, basis and name. */
final readonly class PastRates
{
    public function __construct(
        private BudgetLineRepository $budgetLineRepository,
        private BudgetSources $budgetSources,
        private ActualRates $actualRates,
    ) {
    }

    /** @return list<Event> empty without `vendors`, as Calibration is */
    public function events(Event $event, User $reader): array
    {
        if (!$this->budgetSources->withActuals($event)) {
            return [];
        }

        return Vec\filter(
            Vec\map($this->budgetLineRepository->eventsWithCostsIn($event->getOrganisation(), $this->budgetSources->readable($event, $reader), $event), static fn (array $row): Event => $row['event']),
            fn (Event $past): bool => $past->getCurrency() === $event->getCurrency()
                && (EventType::Other === $event->getType() || $past->getType() === $event->getType())
                && $this->actualRates->concluded($past),
        );
    }

    /**
     * @param list<Event> $events as `events` answers them
     *
     * @return array<string, array{category: CostCategory, basis: CostBasis, name: string, rate: PastRate}> by `key`
     */
    public function of(array $events): array
    {
        /** @var array<string, array{category: CostCategory, basis: CostBasis, name: string, past: array<string, array{rateMinor: int, endsAt: DateTimeImmutable, event: string}>}> $found */
        $found = [];

        foreach ($events as $past) {
            $id = $past->getId()->toRfc4122();

            foreach ($this->actualRates->of($past) as $actual) {
                $rate = $actual->actualRateMinor();

                if (null === $rate) {
                    continue;
                }

                $line = $actual->line;
                $key = self::key($line->getCategory(), $line->getBasis(), $line->getLabel());
                $found[$key] ??= ['category' => $line->getCategory(), 'basis' => $line->getBasis(), 'name' => NameNormaliser::name($line->getLabel()), 'past' => []];
                $found[$key]['past'][$id] ??= ['rateMinor' => $rate, 'endsAt' => $past->getEndsAt(), 'event' => $past->getName()];
            }
        }

        return Dict\filter_nulls(Dict\map($found, static function (array $row): ?array {
            $past = Vec\values($row['past']);

            return [] === $past ? null : ['category' => $row['category'], 'basis' => $row['basis'], 'name' => $row['name'], 'rate' => PastRate::of($past)];
        }));
    }

    /** Case, accents and surrounding spaces do not count. */
    public static function key(CostCategory $category, CostBasis $basis, string $name): string
    {
        return $category->value . "\u{1F}" . $basis->value . "\u{1F}" . NameNormaliser::key($name);
    }
}

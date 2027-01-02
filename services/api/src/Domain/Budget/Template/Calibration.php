<?php

declare(strict_types=1);

namespace App\Domain\Budget\Template;

use App\Domain\Budget\Model\CalibrationFigures;
use App\Domain\Budget\Model\PaymentSums;
use App\Entity\Event;
use App\Entity\ScheduledPayment;
use App\Entity\User;
use App\Enum\CostCategory;
use App\Repository\BudgetLineRepository;
use App\Repository\ScheduledPaymentRepository;
use Psl\Dict;
use Psl\Iter;
use Psl\Str;
use Psl\Vec;

/**
 * What earlier events cost (sc-96): the organisation's concluded events whose budget the reader can read, never another organisation's. By category, only the lines whose actual rate exists (ActualRates), planned against what was paid; by vendor, everything paid to them. One set of figures per currency, the event's own first.
 */
final readonly class Calibration
{
    public function __construct(
        private BudgetLineRepository $budgetLineRepository,
        private ScheduledPaymentRepository $paymentRepository,
        private BudgetSources $budgetSources,
        private ActualRates $actualRates,
    ) {
    }

    /** @return list<CalibrationFigures> empty when no concluded event has an actual rate */
    public function of(Event $event, User $reader): array
    {
        $concluded = Vec\filter(
            Vec\map($this->budgetLineRepository->eventsWithCostsIn($event->getOrganisation(), $this->budgetSources->readable($event, $reader)), static fn (array $row): Event => $row['event']),
            $this->actualRates->concluded(...),
        );
        /** @var array<string, array<string, array{plannedMinor: int, actualMinor: int, events: array<string, true>}>> $learned */
        $learned = [];
        /** @var array<string, array{vendor: \App\Entity\Vendor, paid: array<string, int>, events: array<string, true>}> $vendors */
        $vendors = [];

        foreach ($concluded as $past) {
            $currency = $past->getCurrency();
            $id = $past->getId()->toRfc4122();

            foreach ($this->actualRates->of($past) as $actual) {
                if (null === $actual->actualRateMinor()) {
                    continue;
                }

                $category = $actual->line->getCategory()->value;
                $row = $learned[$currency][$category] ?? ['plannedMinor' => 0, 'actualMinor' => 0, 'events' => []];
                $row['plannedMinor'] += $actual->plannedMinor();
                $row['actualMinor'] += $actual->paidMinor ?? 0;
                $row['events'][$id] = true;
                $learned[$currency][$category] = $row;
            }

            foreach (Dict\group_by($this->paymentRepository->findOnEvent($past), static fn (ScheduledPayment $payment): string => $payment->getEngagement()->getId()->toRfc4122()) as $payments) {
                $paid = PaymentSums::of($payments)->paidMinor;

                if (0 === $paid) {
                    continue;
                }

                $vendor = $payments[0]->getEngagement()->getVendor();
                $key = $vendor->getId()->toRfc4122();
                $row = $vendors[$key] ?? ['vendor' => $vendor, 'paid' => [], 'events' => []];
                $row['paid'][$currency] = ($row['paid'][$currency] ?? 0) + $paid;
                $row['events'][$id] = true;
                $vendors[$key] = $row;
            }
        }

        if ([] === $learned) {
            return [];
        }

        $currencies = Vec\sort(Vec\unique([...Vec\keys($learned), ...Vec\flat_map($vendors, static fn (array $row): array => Vec\keys($row['paid']))]), static fn (string $a, string $b): int => [$a !== $event->getCurrency(), $a] <=> [$b !== $event->getCurrency(), $b]);
        $vendorRows = Vec\sort(
            Vec\map($vendors, static fn (array $row): array => ['vendor' => $row['vendor'], 'paid' => Dict\sort_by_key($row['paid']), 'events' => Iter\count($row['events'])]),
            static fn (array $a, array $b): int => [Str\lowercase($a['vendor']->getName()), $a['vendor']->getId()->toRfc4122()] <=> [Str\lowercase($b['vendor']->getName()), $b['vendor']->getId()->toRfc4122()],
        );
        $firstOf = static fn (array $row): string => Iter\first(Vec\filter($currencies, static fn (string $currency): bool => isset($row['paid'][$currency]))) ?? '';

        return Vec\map($currencies, static fn (string $currency): CalibrationFigures => new CalibrationFigures(
            $currency,
            Vec\filter_nulls(Vec\map(CostCategory::cases(), static function (CostCategory $category) use ($learned, $currency): ?array {
                $row = $learned[$currency][$category->value] ?? null;

                return null === $row ? null : ['category' => $category, 'plannedMinor' => $row['plannedMinor'], 'actualMinor' => $row['actualMinor'], 'events' => Iter\count($row['events'])];
            })),
            Vec\filter($vendorRows, static fn (array $row): bool => $firstOf($row) === $currency),
        ));
    }
}

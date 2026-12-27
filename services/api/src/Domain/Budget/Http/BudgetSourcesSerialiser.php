<?php

declare(strict_types=1);

namespace App\Domain\Budget\Http;

use App\Domain\Budget\Model\BudgetSource;
use App\Domain\Budget\Model\CalibrationFigures;
use App\Domain\Budget\Model\SourceLine;
use App\Domain\Budget\Model\Variance;
use App\Entity\BudgetTemplate;
use App\Entity\Event;
use App\Enum\EventType;
use App\Locale\Money;
use BcMath\Number;
use Closure;
use DateTimeZone;
use Psl\Vec;

/**
 * @phpstan-type Source array{kind: string, id: string, name: string, type: string, startsOn: ?string, city: ?string, costs: int, currency: string}
 * @phpstan-type Group array{kind: string, sources: list<Source>}
 * @phpstan-type Saved array{id: string, name: string, costs: int, currency: string, changes: bool}
 * @phpstan-type Charge array{source: string, markup: ?string, price: ?string, charged: ?string}
 * @phpstan-type Line array{label: string, category: string, basis: string, rate: ?string, planned: ?string, actual: bool, fallback: ?string, charge: ?Charge}
 */
final readonly class BudgetSourcesSerialiser
{
    public const string SAME_TYPE = 'same_type';

    public const string OTHER_TYPES = 'other_types';

    public const string EVENTS = 'events';

    public const string TEMPLATES = 'templates';

    /** @return array{typed: bool, groups: list<Group>} the event's type first, each group's templates before its events; an event of type Other has no type to match */
    public function list(Event $event, BudgetSource ...$sources): array
    {
        $typed = EventType::Other !== $event->getType();
        $templates = Vec\filter($sources, static fn (BudgetSource $source): bool => BudgetSource::TEMPLATE === $source->kind);
        $events = Vec\filter($sources, static fn (BudgetSource $source): bool => BudgetSource::EVENT === $source->kind);
        $same = static fn (BudgetSource $source): bool => $source->type === $event->getType();
        $groups = $typed
            ? [
                self::SAME_TYPE => [...Vec\filter($templates, $same), ...Vec\filter($events, $same)],
                self::OTHER_TYPES => [...Vec\filter($templates, static fn (BudgetSource $source): bool => !$same($source)), ...Vec\filter($events, static fn (BudgetSource $source): bool => !$same($source))],
            ]
            : [self::EVENTS => $events, self::TEMPLATES => $templates];
        $shown = [];

        foreach ($groups as $kind => $within) {
            if ([] !== $within) {
                $shown[] = ['kind' => $kind, 'sources' => Vec\map($within, self::source(...))];
            }
        }

        return ['typed' => $typed, 'groups' => $shown];
    }

    /**
     * @param array<string, int>            $counts  each template's count of costs, by its id
     * @param Closure(BudgetTemplate): bool $changes whether the caller may rename or delete it
     *
     * @return array{administers: bool, templates: list<Saved>}
     */
    public function templates(bool $administers, array $counts, Closure $changes, BudgetTemplate ...$templates): array
    {
        return [
            'administers' => $administers,
            'templates' => Vec\map($templates, static fn (BudgetTemplate $template): array => [
                'id' => $template->getId()->toRfc4122(),
                'name' => $template->getName(),
                'costs' => $counts[$template->getId()->toRfc4122()] ?? 0,
                'currency' => $template->getCurrency(),
                'changes' => $changes($template),
            ]),
        ];
    }

    /**
     * @param (Closure(SourceLine, string): ?Charge)|null $charge what a line is charged at, written by MarginSerialiser alone (sc-92); null for a reader who may not see margin
     *
     * @return array{source: Source, concluded: ?bool, lines: list<Line>}
     */
    public function preview(BudgetSource $source, ?bool $concluded, Event $into, ?Closure $charge, SourceLine ...$lines): array
    {
        $currency = $into->getCurrency();
        $money = static fn (?int $minor): ?string => null === $minor ? null : Money::written($minor, $currency);

        return [
            'source' => self::source($source),
            'concluded' => $concluded,
            'lines' => Vec\map($lines, static fn (SourceLine $line): array => [
                'label' => $line->label,
                'category' => $line->category->value,
                'basis' => $line->basis->value,
                'rate' => $money($line->rateMinor),
                'planned' => $money($line->plannedRateMinor),
                'actual' => $line->actual,
                'fallback' => $line->fallback,
                'charge' => null === $charge ? null : $charge($line, $currency),
            ]),
        ];
    }

    /** @return array{currencies: list<array{currency: string, categories: list<array{category: string, planned: string, actual: string, variance: array{amount: string, percent: ?string}, events: int}>, vendors: list<array{id: string, name: string, paid: list<array{amount: string, currency: string}>, events: int}>}>} */
    public function calibration(CalibrationFigures ...$figures): array
    {
        return ['currencies' => Vec\map($figures, static fn (CalibrationFigures $one): array => [
            'currency' => $one->currency,
            'categories' => Vec\map($one->categories, static function (array $row) use ($one): array {
                $variance = Variance::between(new Number($row['plannedMinor']), new Number($row['actualMinor']));

                return [
                    'category' => $row['category']->value,
                    'planned' => Money::written($row['plannedMinor'], $one->currency),
                    'actual' => Money::written($row['actualMinor'], $one->currency),
                    'variance' => ['amount' => Money::written($variance->amountMinor, $one->currency), 'percent' => null === $variance->percent ? null : (string) $variance->percent],
                    'events' => $row['events'],
                ];
            }),
            'vendors' => Vec\map($one->vendors, static function (array $row): array {
                $paid = [];

                foreach ($row['paid'] as $currency => $minor) {
                    $paid[] = ['amount' => Money::written($minor, $currency), 'currency' => $currency];
                }

                return ['id' => $row['vendor']->getId()->toRfc4122(), 'name' => $row['vendor']->getName(), 'paid' => $paid, 'events' => $row['events']];
            }),
        ])];
    }

    /** @return Source */
    private static function source(BudgetSource $source): array
    {
        $event = $source->event;

        return [
            'kind' => $source->kind,
            'id' => $source->id,
            'name' => $source->name,
            'type' => $source->type->value,
            'startsOn' => null === $event ? null : $event->getStartsAt()->setTimezone(new DateTimeZone($event->getTimeZone()))->format('Y-m-d'),
            'city' => $event?->getVenueCity(),
            'costs' => $source->costs,
            'currency' => $source->currency,
        ];
    }
}

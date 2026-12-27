<?php

declare(strict_types=1);

namespace App\Domain\Budget\Assistant;

use App\AI\Resource\ResourceContent;
use App\AI\Tool\Proposal;
use App\AI\Tool\ProposalChecker;
use App\Domain\Budget\Http\BudgetSerialiser;
use App\Domain\Budget\QuantityResolver;
use App\Domain\Budget\Template\BudgetSources;
use App\Domain\Budget\WhatIfRules;
use App\Entity\BudgetLine;
use App\Entity\Event;
use App\Entity\User;
use App\Enum\CostBasis;
use App\Enum\CostCategory;
use App\Enum\ErrorCode;
use App\Http\Exception\ApiException;
use App\Http\Exception\ShapeRefusal;
use App\Locale\Money;
use App\Locale\NameNormaliser;
use App\Repository\BudgetLineRepository;
use Psl\Dict;
use Psl\Iter;
use Psl\Json;
use Psl\Math;
use Psl\Str;
use Psl\Vec;
use Throwable;

/** What the Budget area's assistant reads and answers (sc-108), for an event already reached through the asking person's grants: a draft whose rates the server sets, and a cost question sc-86's what-if answers. The model computes no money. */
final readonly class BudgetAssistant
{
    public const string ALREADY_IN_BUDGET = 'assistant.left_out.already_in_budget';

    public const string ALREADY_IN_DRAFT = 'assistant.left_out.already_in_draft';

    public const string STAFF_RATES = 'assistant.left_out.staff_rates';

    public const string FROM_MENU = 'assistant.left_out.from_menu';

    public const string HISTORY = 'history';

    public const string GUESS = 'guess';

    public function __construct(
        private BudgetLineRepository $budgetLineRepository,
        private QuantityResolver $quantityResolver,
        private BudgetSources $budgetSources,
        private PastRates $pastRates,
        private BudgetSerialiser $budgetSerialiser,
        private WhatIfRules $whatIfRules,
    ) {
    }

    /** Costs and the counts their bases use, and nothing a cost was not computed from: no vendor, quote, payment, payer or guest (GDPR Art. 5(1)(c)). Margin with budget.margin only. */
    public function budget(Event $event, User $reader): ResourceContent
    {
        $currency = $event->getCurrency();
        $margin = $this->budgetSources->seesMargin($event, $reader);
        $facts = $this->quantityResolver->factsFor($event);

        return new ResourceContent([
            'currency' => $currency,
            'costs' => Vec\map($this->budgetLineRepository->findOnEvent($event), static fn (BudgetLine $line): array => self::cost($line, $currency, $margin)),
            'counts' => [
                'guestsInvited' => $facts->onList,
                'guestsComing' => $facts->accepted,
                'headsIfAllCome' => $facts->ifAllCome,
                'tables' => $facts->seatingTables ?? 0,
                'staffHours' => $facts->staffHours ?? 0,
                'days' => $facts->eventDays,
            ],
        ]);
    }

    /** What past events paid per line, for a draft: the name, category, basis and the rate the server would set. */
    public function history(Event $event, User $reader): ResourceContent
    {
        $events = $this->pastRates->events($event, $reader);
        $currency = $event->getCurrency();

        return new ResourceContent(
            [
                'pastBudgets' => Iter\count($events),
                'lines' => Vec\values(Vec\map($this->pastRates->of($events), static fn (array $row): array => [
                    'name' => $row['name'],
                    'category' => $row['category']->value,
                    'basis' => $row['basis']->value,
                    'rate' => Money::written($row['rate']->rateMinor, $currency),
                    'events' => $row['rate']->events,
                ])),
            ],
            null,
            ['count' => Iter\count($events)],
        );
    }

    /**
     * @return array<string, mixed> sc-86's answer as its route gives it, with what was asked; or why it could not be costed
     */
    public function costChange(
        Event $event,
        int $guests = 0,
        int $tables = 0,
        int $staffHours = 0,
        int $days = 0,
        bool $other = false,
    ): array {
        $facts = $this->quantityResolver->factsFor($event);
        $asked = ['guests' => $guests, 'tables' => $tables, 'staff_hours' => $staffHours, 'days' => $days];
        $now = ['guests' => $facts->onList, 'tables' => $facts->seatingTables ?? 0, 'staff_hours' => $facts->staffHours ?? 0, 'days' => $facts->eventDays];

        if ($other || $guests < 0) {
            return ['costed' => false, 'reason' => 'unmatched'];
        }

        foreach ($asked as $change => $by) {
            if (Math\abs($by) > WhatIfRules::MOST) {
                return ['costed' => false, 'reason' => 'too_large', 'change' => $change, 'most' => WhatIfRules::MOST];
            }

            if ($now[$change] + $by < 0) {
                return ['costed' => false, 'reason' => 'below_zero', 'change' => $change, 'count' => $now[$change]];
            }
        }

        $sent = ['changes' => Vec\values(Vec\map_with_key(Dict\filter($asked, static fn (int $by): bool => 0 !== $by), static fn (string $change, int $by): array => ['change' => $change, 'by' => $by]))];

        try {
            $changes = $this->whatIfRules->changes($sent, $facts);
        } catch (ApiException $e) {
            if (ErrorCode::ValidationFailed !== $e->errorCode) {
                throw $e;
            }

            return ['costed' => false, 'reason' => 'refused'];
        }

        return [
            'costed' => true,
            'asked' => [
                'changes' => $asked,
                'now' => [...$now, 'coming' => $facts->accepted, 'headsIfAllCome' => $facts->ifAllCome],
            ],
            ...$this->budgetSerialiser->whatIf($event, $facts, $changes),
        ];
    }

    public function proposeLines(Event $event, User $asker, string $lines): Proposal
    {
        try {
            $sent = Json\decode($lines);
        } catch (Throwable) {
            $sent = null;
        }

        if (!\is_array($sent) || !\array_is_list($sent)) {
            throw new ApiException(ErrorCode::BadRequest, ShapeRefusal::REQUEST, [[
                'propertyPath' => 'args.lines',
                'message' => ShapeRefusal::FIELD,
                'code' => 'invalid_shape',
            ]]);
        }

        $held = Dict\from_keys(Vec\map($this->budgetLineRepository->findOnEvent($event), static fn (BudgetLine $line): string => PastRates::key($line->getCategory(), $line->getBasis(), $line->getLabel())), static fn (): string => self::ALREADY_IN_BUDGET);
        $history = $this->pastRates->of($this->pastRates->events($event, $asker));
        $parts = [];
        $leftOut = [];

        foreach ($sent as $line) {
            [$part, $reason, $key] = $this->judged($event, $line, $held, $history);

            if (null === $reason) {
                $parts[] = $part;
                $held[$key] = self::ALREADY_IN_DRAFT;
            } else {
                $leftOut[] = ['part' => $line, 'reason' => $reason];
            }
        }

        return new Proposal($parts, $leftOut);
    }

    /**
     * @param array<string, string>                                                                        $held
     * @param array<string, array{category: CostCategory, basis: CostBasis, name: string, rate: PastRate}> $history
     *
     * @return array{array<string, int|string>, ?string, string} the part, or why it was left out, and the line's key
     */
    private function judged(Event $event, mixed $line, array $held, array $history): array
    {
        $name = \is_array($line) && \is_string($line['name'] ?? null) ? NameNormaliser::name($line['name']) : '';
        $category = \is_array($line) && \is_string($line['category'] ?? null) ? CostCategory::tryFrom($line['category']) : null;
        $basis = \is_array($line) && \is_string($line['basis'] ?? null) ? CostBasis::tryFrom($line['basis']) : null;

        if (CostBasis::FromMenu === $basis) {
            return [[], self::FROM_MENU, ''];
        }

        if (CostBasis::PerStaffHour === $basis) {
            return [[], self::STAFF_RATES, ''];
        }

        if ('' === $name || null === $category || null === $basis) {
            return [[], ProposalChecker::INCOMPLETE, ''];
        }

        $key = PastRates::key($category, $basis, $name);

        if (isset($held[$key])) {
            return [[], $held[$key], $key];
        }

        $currency = $event->getCurrency();
        $past = $history[$key]['rate'] ?? null;
        $rateMinor = $past?->rateMinor ?? self::rateOf($line['rate'] ?? null, $currency);

        if (null === $rateMinor || $rateMinor <= 0) {
            return [[], ProposalChecker::INCOMPLETE, $key];
        }

        return [[
            'name' => $name,
            'category' => $category->value,
            'basis' => $basis->value,
            'rate' => Money::written($rateMinor, $currency),
            'source' => null === $past ? self::GUESS : self::HISTORY,
            'events' => $past?->events ?? 0,
            'fromEvent' => $past?->fromEvent ?? '',
            'low' => null === $past ? '' : Money::written($past->lowMinor, $currency),
            'high' => null === $past ? '' : Money::written($past->highMinor, $currency),
        ], null, $key];
    }

    /** @return array<string, ?string> */
    private static function cost(BudgetLine $line, string $currency, bool $margin): array
    {
        $price = $line->getPriceMinor();
        $markup = $line->getMarkupTenths();
        $client = $line->getClientPriceMinor();

        return [
            'name' => $line->getLabel(),
            'category' => $line->getCategory()->value,
            'basis' => $line->getBasis()->value,
            'rate' => null === $price ? null : Money::written($price, $currency),
            ...$margin ? [
                'markupPercent' => null === $markup ? null : Str\format('%d.%d', Math\div($markup, 10), $markup % 10),
                'clientPrice' => null === $client ? null : Money::written($client, $currency),
            ] : [],
        ];
    }

    private static function rateOf(mixed $rate, string $currency): ?int
    {
        $written = match (true) {
            \is_string($rate) => Str\trim($rate),
            \is_int($rate) => (string) $rate,
            \is_float($rate) && \is_finite($rate) => Str\trim_right(Str\trim_right(Str\format('%.6F', $rate), '0'), '.'),
            default => null,
        };

        return null === $written ? null : Money::minorOf($written, $currency);
    }
}

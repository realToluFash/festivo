<?php

declare(strict_types=1);

namespace App\Domain\Budget\Http;

use App\Domain\Budget\AgainstPlan;
use App\Domain\Budget\BudgetMargin;
use App\Domain\Budget\BudgetRange;
use App\Domain\Budget\MarginAfterPayments;
use App\Domain\Budget\MarginRules;
use App\Domain\Budget\Model\LineCharge;
use App\Domain\Budget\Model\MarginFigures;
use App\Domain\Budget\Model\QuoteCost;
use App\Domain\Budget\Model\SourceLine;
use App\Domain\Budget\QuantityResolver;
use App\Entity\BudgetMarkup;
use App\Entity\Event;
use App\Enum\ChargeSource;
use App\Enum\CostCategory;
use App\Locale\Money;
use App\Repository\BudgetLineRepository;
use App\Repository\BudgetMarkupRepository;
use App\Repository\QuoteRepository;
use App\Repository\ScheduledPaymentRepository;
use App\Repository\VendorEngagementRepository;
use BcMath\Number;
use Psl\Dict;
use Psl\Vec;

/**
 * The only writer of a client price or a margin (sc-92): build nothing shared or printed (sc-94) from it.
 *
 * @phpstan-type Pair array{confirmed: string, potential: string}
 * @phpstan-type Shares array{confirmed: ?string, potential: ?string}
 * @phpstan-type Figures array{client: Pair, cost: Pair, margin: Pair, share: Shares}
 * @phpstan-type ChargedLine array{id: string, label: string, category: string, basis: string, source: string, markup: ?string, price: ?string, client: Pair, cost: Pair, margin: Pair, share: Shares}
 * @phpstan-type SourceCharge array{source: string, markup: ?string, price: ?string, charged: ?string}
 * @phpstan-type QuoteDifference array{id: string, vendor: array{id: string, name: string}, category: ?string, quoted: string, scheduled: string, cost: string, planned: ?string, difference: ?string, notPriced: int, countedAtQuote: bool}
 * @phpstan-type AfterPayments array{margin: Pair, share: Shares, quotes: list<QuoteDifference>}
 * @phpstan-type Margin array{currency: string, markups: array{event: ?string, categories: array<string, string>}, total: Figures, categories: array<string, Figures>, lines: list<ChargedLine>, afterPayments: ?AfterPayments}
 */
final readonly class MarginSerialiser
{
    public function __construct(
        private BudgetLineRepository $budgetLineRepository,
        private BudgetMarkupRepository $budgetMarkupRepository,
        private QuantityResolver $quantityResolver,
        private VendorEngagementRepository $engagementRepository,
        private QuoteRepository $quoteRepository,
        private ScheduledPaymentRepository $paymentRepository,
    ) {
    }

    /** @return ?Margin null where the range leaves out erased staff pay, when the rest would read as the event's margin (sc-206777) */
    public function margin(Event $event): ?array
    {
        $currency = $event->getCurrency();
        $markups = $this->budgetMarkupRepository->findOnEvent($event);
        $range = BudgetRange::of($this->budgetLineRepository->findOnEvent($event), $this->quantityResolver->factsFor($event));

        if ($range->excludesStaffPay()) {
            return null;
        }

        $margin = BudgetMargin::of($range, $markups);
        $after = MarginAfterPayments::of($margin, AgainstPlan::of($range, $this->engagementRepository->findOnEvent($event), $this->quoteRepository->findOnEvent($event), $this->paymentRepository->findOnEvent($event)));
        $tenths = Dict\from_entries(Vec\map($markups, static fn (BudgetMarkup $markup): array => [$markup->getCategory()->value ?? '', $markup->getMarkupTenths()]));
        $categories = [];

        foreach (CostCategory::cases() as $category) {
            if (isset($tenths[$category->value])) {
                $categories[$category->value] = MarginRules::written($tenths[$category->value]);
            }
        }

        return [
            'currency' => $currency,
            'markups' => [
                'event' => isset($tenths['']) ? MarginRules::written($tenths['']) : null,
                'categories' => $categories,
            ],
            'total' => self::figures($margin->total, $currency),
            'categories' => Dict\map($margin->categories, static fn (MarginFigures $figures): array => self::figures($figures, $currency)),
            'lines' => Vec\map($margin->lines, static function (LineCharge $charge) use ($currency): array {
                $line = $charge->cost->line;
                $price = $line->getClientPriceMinor();

                return [
                    'id' => $line->getId()->toRfc4122(),
                    'label' => $line->getLabel(),
                    'category' => $line->getCategory()->value,
                    'basis' => $line->getBasis()->value,
                    'source' => $charge->source->value,
                    'markup' => null === $charge->markupTenths ? null : MarginRules::written($charge->markupTenths),
                    'price' => null === $price ? null : Money::written($price, $currency),
                    ...self::figures($charge->figures, $currency),
                ];
            }),
            'afterPayments' => null === $after ? null : self::afterPayments($after, $currency),
        ];
    }

    /** @return AfterPayments */
    private static function afterPayments(MarginAfterPayments $after, string $currency): array
    {
        $figures = self::figures($after->figures, $currency);

        return [
            'margin' => $figures['margin'],
            'share' => $figures['share'],
            'quotes' => Vec\map($after->quotes, static function (QuoteCost $cost) use ($currency): array {
                $engagement = $cost->quote->engagement;
                $difference = $cost->differenceMinor();

                return [
                    'id' => $engagement->getId()->toRfc4122(),
                    'vendor' => ['id' => $engagement->getVendor()->getId()->toRfc4122(), 'name' => $engagement->getVendor()->getName()],
                    'category' => $cost->category?->value,
                    'quoted' => Money::written($cost->quotedMinor(), $currency),
                    'scheduled' => Money::written($cost->scheduledMinor(), $currency),
                    'cost' => Money::written($cost->costMinor(), $currency),
                    'planned' => $cost->quote->coversNoLine() ? null : Money::written($cost->quote->figures->plannedMinor, $currency),
                    'difference' => null === $difference || 0 === $difference->compare(0) ? null : Money::written($difference, $currency),
                    'notPriced' => $cost->quote->figures->notPriced,
                    'countedAtQuote' => $cost->countedAtQuote(),
                ];
            }),
        ];
    }

    /**
     * What a cost Start from would bring across is charged at (sc-96), by BudgetMargin's precedence and rounding: a rate marked up, or a price of its own; null where nothing is charged.
     *
     * @return SourceCharge|null
     */
    public static function sourceCharge(SourceLine $line, string $currency): ?array
    {
        if (null === $line->chargeSource || ChargeSource::None === $line->chargeSource) {
            return null;
        }

        $charged = match (true) {
            null !== $line->clientPriceMinor => $line->clientPriceMinor,
            null === $line->rateMinor || null === $line->chargeTenths => null,
            default => BudgetMargin::markedUp($line->rateMinor, $line->chargeTenths),
        };

        return [
            'source' => $line->chargeSource->value,
            'markup' => null === $line->chargeTenths ? null : MarginRules::written($line->chargeTenths),
            'price' => null === $line->clientPriceMinor ? null : Money::written($line->clientPriceMinor, $currency),
            'charged' => null === $charged ? null : Money::written($charged, $currency),
        ];
    }

    /** @return Figures */
    private static function figures(MarginFigures $figures, string $currency): array
    {
        return [
            'client' => ['confirmed' => Money::written($figures->clientConfirmedMinor, $currency), 'potential' => Money::written($figures->clientPotentialMinor, $currency)],
            'cost' => ['confirmed' => Money::written($figures->costConfirmedMinor, $currency), 'potential' => Money::written($figures->costPotentialMinor, $currency)],
            'margin' => ['confirmed' => Money::written($figures->marginConfirmedMinor(), $currency), 'potential' => Money::written($figures->marginPotentialMinor(), $currency)],
            'share' => ['confirmed' => self::share($figures->shareConfirmedTenths()), 'potential' => self::share($figures->sharePotentialTenths())],
        ];
    }

    /** "20.0", "-11.1": a percent to one decimal, or null with no client price to divide by. */
    private static function share(?Number $tenths): ?string
    {
        return null === $tenths ? null : (string) $tenths->div(10, 1);
    }
}

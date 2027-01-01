<?php

declare(strict_types=1);

namespace App\Domain\Budget;

use App\Domain\Budget\Model\LineCost;
use App\Domain\Budget\Model\PaymentSums;
use App\Domain\Budget\Model\PlanCategory;
use App\Domain\Budget\Model\PlanFigures;
use App\Domain\Budget\Model\PlanQuote;
use App\Entity\Quote;
use App\Entity\ScheduledPayment;
use App\Entity\VendorEngagement;
use App\Enum\CostCategory;
use Psl\Dict;
use Psl\Iter;
use Psl\Str;
use Psl\Vec;

/**
 * Planned against committed and paid, by category (sc-89, Decided 31 Oct). A category holds its lines under no quote and each quote whose lines are all in it; a quote over two or more categories, or over no line, is a row of its own, never split and never given a category. The categories and those rows add up to the event's figures exactly, because every line and every quote is in exactly one of them.
 */
final readonly class AgainstPlan
{
    /**
     * @param list<PlanCategory> $categories in sc-82's order, a category with no line and no quote left out
     * @param list<PlanQuote>    $across     quotes not wholly in one category, by vendor name
     */
    public function __construct(
        public PlanFigures $event,
        public array $categories,
        public array $across,
    ) {
    }

    /**
     * @param list<VendorEngagement> $engagements
     * @param list<Quote>            $quotes      every version on the event
     * @param list<ScheduledPayment> $payments
     */
    public static function of(BudgetRange $range, array $engagements, array $quotes, array $payments): self
    {
        $current = Dict\from_entries(Vec\map(
            Vec\filter($quotes, static fn (Quote $quote): bool => null === $quote->getSupersededAt()),
            static fn (Quote $quote): array => [$quote->getEngagement()->getId()->toRfc4122(), $quote->getAmountMinor()],
        ));
        $schedules = Dict\group_by($payments, static fn (ScheduledPayment $payment): string => $payment->getEngagement()->getId()->toRfc4122());
        $quoted = Vec\filter($engagements, static fn (VendorEngagement $engagement): bool => isset($current[$engagement->getId()->toRfc4122()]));
        $quotedIds = Dict\from_keys(Vec\map($quoted, static fn (VendorEngagement $engagement): string => $engagement->getId()->toRfc4122()), static fn (): bool => true);
        $engagementOf = static fn (LineCost $cost): ?string => $cost->line->getAgreedIn()?->getId()->toRfc4122();
        $underQuote = Dict\group_by(
            Vec\filter($range->lines, static fn (LineCost $cost): bool => isset($quotedIds[$engagementOf($cost) ?? ''])),
            static fn (LineCost $cost): string => $engagementOf($cost) ?? '',
        );
        $loose = Vec\filter($range->lines, static fn (LineCost $cost): bool => !isset($quotedIds[$engagementOf($cost) ?? '']));

        $rows = Vec\sort(
            Vec\map($quoted, static function (VendorEngagement $engagement) use ($current, $schedules, $underQuote): PlanQuote {
                $id = $engagement->getId()->toRfc4122();

                return PlanQuote::of($engagement, $current[$id], PaymentSums::of($schedules[$id] ?? []), $underQuote[$id] ?? []);
            }),
            static fn (PlanQuote $a, PlanQuote $b): int => [Str\lowercase($a->engagement->getVendor()->getName()), $a->engagement->getId()->toRfc4122()] <=> [Str\lowercase($b->engagement->getVendor()->getName()), $b->engagement->getId()->toRfc4122()],
        );
        $inOne = static fn (PlanQuote $quote): ?CostCategory => 1 === Iter\count($quote->categories) ? $quote->categories[0] : null;

        $categories = Vec\filter(
            Vec\map(CostCategory::cases(), static fn (CostCategory $category): PlanCategory => new PlanCategory(
                $category,
                Vec\filter($rows, static fn (PlanQuote $quote): bool => $category === $inOne($quote)),
                Vec\filter($loose, static fn (LineCost $cost): bool => $category === $cost->line->getCategory()),
            )),
            static fn (PlanCategory $category): bool => [] !== $category->quotes || [] !== $category->lines,
        );
        $across = Vec\filter($rows, static fn (PlanQuote $quote): bool => null === $inOne($quote));

        return new self(
            PlanFigures::sum([...Vec\map($categories, static fn (PlanCategory $category): PlanFigures => $category->figures()), ...Vec\map($across, static fn (PlanQuote $quote): PlanFigures => $quote->figures)]),
            $categories,
            $across,
        );
    }
}

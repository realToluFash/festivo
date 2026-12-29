<?php

declare(strict_types=1);

namespace App\Domain\Billing\Meter;

use App\Domain\Billing\Catalogue\Catalogue;
use App\Domain\Billing\Catalogue\Model\UnitCosts;
use App\Domain\Billing\Meter\Exception\Unpriced;
use App\Domain\Billing\Meter\Model\MeteredUse;
use App\Enum\PriceGap;
use App\Enum\UsageKind;
use App\Enum\WhatsAppCategory;
use DateTimeImmutable;
use Psl\Vec;

/** Credits per unit of a use in a unit-cost version (sc-3928): the version's own figure, or for a country it leaves out, the formula on Twilio's list price of a text (sc-148721) or Meta's rate card for WhatsApp (sc-149052). */
final readonly class UnitPricer
{
    public function __construct(
        private Catalogue $catalogue,
        private SmsPriceBook $smsPriceBook,
        private WhatsAppPriceBook $whatsAppPriceBook,
    ) {
    }

    public function in(UnitCosts $version, MeteredUse $use): int
    {
        return $use->checkedCreditsPerUnit ?? self::listed($version, $use) ?? $this->byFormula($version, $use);
    }

    /**
     * Each country is read once for them all, so a price list that does not answer is waited for once.
     *
     * @param list<MeteredUse> $uses
     *
     * @return list<int|PriceGap> in the order given
     */
    public function each(UnitCosts $version, array $uses): array
    {
        $known = [];
        $prices = [];

        foreach ($uses as $use) {
            $key = $use->kind->value . '/' . ($use->whatsAppCategory->value ?? '') . '/' . ($use->country ?? '') . '/' . ($use->checkedCreditsPerUnit ?? '');

            try {
                $known[$key] ??= $this->in($version, $use);
            } catch (Unpriced $unpriced) {
                $known[$key] = $unpriced->gap;
            }

            $prices[] = $known[$key];
        }

        return $prices;
    }

    /** What the uses would take at today's prices, whatever the balance covers: a figure shown before anything is sent (sc-5937). One with no price takes none, as it is never sent. */
    public function credits(MeteredUse ...$uses): int
    {
        $credits = 0;

        foreach ([] === $uses ? [] : $this->each($this->catalogue->unitCosts(), Vec\values($uses)) as $place => $price) {
            $credits += $price instanceof PriceGap ? 0 : $price * $uses[$place]->quantity;
        }

        return $credits;
    }

    /** @return array<int, PriceGap> those with no price now, by their place in the list */
    public function gaps(MeteredUse ...$uses): array
    {
        $gaps = [];

        foreach ([] === $uses ? [] : $this->each($this->catalogue->unitCosts(), Vec\values($uses)) as $place => $price) {
            if ($price instanceof PriceGap) {
                $gaps[$place] = $price;
            }
        }

        return $gaps;
    }

    /**
     * A message settling as a kind it was not reserved as: the reservation's version prices it, or the first later one that does (sc-3929, 26 Oct), or else the WhatsApp rate card in force at the reserve (sc-149052).
     *
     * @return array{UnitCosts, int} the version that priced it, and the price
     */
    public function fromVersion(UnitCosts $version, MeteredUse $use, DateTimeImmutable $reservedAt): array
    {
        foreach ($this->catalogue->unitCostsFrom($version->versionId) as $candidate) {
            $listed = self::listed($candidate, $use);

            if (null !== $listed) {
                return [$candidate, $listed];
            }
        }

        return [$version, $this->byFormula($version, $use, $reservedAt)];
    }

    private static function listed(UnitCosts $version, MeteredUse $use): ?int
    {
        return match ($use->kind) {
            UsageKind::Email => $version->email,
            UsageKind::Sms => $version->smsPerSegment((string) $use->country),
            UsageKind::WhatsApp => $version->whatsApp($use->whatsAppCategory ?? WhatsAppCategory::Utility, (string) $use->country),
            UsageKind::AiRequest => $version->aiProposal,
            UsageKind::FloorPlan => $version->aiFloorPlan,
            UsageKind::StorageBytes => 0,
        };
    }

    private function byFormula(UnitCosts $version, MeteredUse $use, ?DateTimeImmutable $at = null): int
    {
        return $version->creditsForProviderCost(match ($use->kind) {
            UsageKind::Sms => $this->smsPriceBook->microDollarsPerSegment((string) $use->country),
            UsageKind::WhatsApp => $this->whatsAppPriceBook->microDollarsPerMessage($use->whatsAppCategory ?? WhatsAppCategory::Utility, (string) $use->country, $at),
            default => throw new Unpriced('Unit costs ' . $version->name . ' do not price ' . $use->kind->value . '.'),
        });
    }
}

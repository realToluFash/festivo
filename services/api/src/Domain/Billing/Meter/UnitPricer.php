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
use Psl\Vec;

/** Credits per unit of a use in a unit-cost version (sc-3928): the version's own figure, or for a text to a country it leaves out, the formula on Twilio's list price (sc-148721). */
final readonly class UnitPricer
{
    public function __construct(
        private Catalogue $catalogue,
        private SmsPriceBook $smsPriceBook,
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
     * A message settling as a kind it was not reserved as: the reservation's version prices it, or the first later one that does (sc-3929, 26 Oct).
     *
     * @return array{UnitCosts, int} the version that priced it, and the price
     */
    public function fromVersion(UnitCosts $version, MeteredUse $use): array
    {
        foreach ($this->catalogue->unitCostsFrom($version->versionId) as $candidate) {
            $listed = self::listed($candidate, $use);

            if (null !== $listed) {
                return [$candidate, $listed];
            }
        }

        return [$version, $this->byFormula($version, $use)];
    }

    private static function listed(UnitCosts $version, MeteredUse $use): ?int
    {
        return match ($use->kind) {
            UsageKind::Email => $version->email,
            UsageKind::Sms => $version->smsPerSegment((string) $use->country),
            UsageKind::WhatsApp => $version->whatsApp($use->whatsAppCategory ?? WhatsAppCategory::Utility, (string) $use->country),
            UsageKind::AiRequest => $version->aiProposal,
            UsageKind::StorageBytes => 0,
        };
    }

    private function byFormula(UnitCosts $version, MeteredUse $use): int
    {
        if (UsageKind::Sms !== $use->kind) {
            throw new Unpriced('Unit costs ' . $version->name . ' do not price ' . $use->kind->value . ' to ' . (string) $use->country . '.');
        }

        return $version->creditsForProviderCost($this->smsPriceBook->microDollarsPerSegment((string) $use->country));
    }
}

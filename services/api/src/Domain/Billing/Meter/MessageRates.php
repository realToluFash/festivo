<?php

declare(strict_types=1);

namespace App\Domain\Billing\Meter;

use App\Domain\Billing\Catalogue\Catalogue;
use App\Domain\Billing\Catalogue\Model\UnitCosts;
use App\Domain\Billing\Meter\Model\MessageRateTable;
use App\Domain\Organisation\Regions;
use App\Entity\WhatsAppRateCard;
use App\Enum\WhatsAppCategory;
use App\Repository\WhatsAppRateCardRepository;
use DateTimeImmutable;
use Psl\Dict;
use Psl\Iter;
use Psl\Vec;
use Psr\Clock\ClockInterface;

/** Each country's rates now and every coming change, each figure as `UnitPricer` would charge it at that moment (sc-149077). */
final readonly class MessageRates
{
    public const array KEYS = ['sms', 'utility', 'marketing'];

    public function __construct(
        private Catalogue $catalogue,
        private WhatsAppRateCardRepository $whatsAppRateCardRepository,
        private ClockInterface $clock,
    ) {
    }

    public function read(): MessageRateTable
    {
        $now = $this->clock->now();
        $inForce = $this->whatsAppRateCardRepository->findInForce($now);
        $coming = $this->whatsAppRateCardRepository->findApplyingAfter($now);
        $cardDays = Vec\map($coming, static fn (WhatsAppRateCard $card): int => $card->getAppliesFrom()->getTimestamp());
        $versionDays = Vec\map($this->catalogue->pendingUnitCosts(), static fn (UnitCosts $version): int => $version->effectiveFrom->getTimestamp());
        $days = Vec\sort(Vec\values(Dict\unique([...$cardDays, ...$versionDays])));

        $moments = [['at' => null, 'version' => $this->catalogue->unitCosts($now), 'card' => $inForce]];

        foreach ($days as $day) {
            $at = new DateTimeImmutable('@' . $day);
            $applying = Vec\filter($coming, static fn (WhatsAppRateCard $card): bool => $card->getAppliesFrom()->getTimestamp() <= $day);
            $moments[] = ['at' => $at, 'version' => $this->catalogue->unitCosts($at), 'card' => Iter\last($applying) ?? $inForce];
        }

        $rates = [];
        $riseDays = [];

        foreach (Regions::countries() as $country) {
            foreach (self::KEYS as $key) {
                $figure = null;
                $was = null;
                $changes = [];

                foreach ($moments as $place => $moment) {
                    [$next, $fromCard] = self::figure($moment['version'], $moment['card'], $key, $country);

                    if (0 === $place) {
                        $figure = $next;
                        $was = $next;

                        continue;
                    }

                    if ($next === $was) {
                        continue;
                    }

                    $day = $moment['at'] ?? $now;
                    $changes[] = ['from' => $day, 'credits' => $next];

                    if ($fromCard && null !== $was && null !== $next && $next > $was && Iter\contains($cardDays, $day->getTimestamp())) {
                        $riseDays[] = $day->getTimestamp();
                    }

                    $was = $next;
                }

                $rates[$country][$key] = ['credits' => $figure, 'changes' => $changes];
            }
        }

        $riseFrom = Iter\first(Vec\sort($riseDays));

        return new MessageRateTable(
            $this->catalogue->unitCosts($now)->providerMicroDollarsPerCredit,
            $rates,
            null === $riseFrom ? null : new DateTimeImmutable('@' . $riseFrom),
        );
    }

    /**
     * @param 'sms'|'utility'|'marketing' $key
     *
     * @return array{?int, bool} the credits, if any, and whether the card gave them
     */
    private static function figure(UnitCosts $version, ?WhatsAppRateCard $card, string $key, string $country): array
    {
        if ('sms' === $key) {
            return [$version->smsPerSegment($country), false];
        }

        $category = 'marketing' === $key ? WhatsAppCategory::Marketing : WhatsAppCategory::Utility;
        $listed = $version->whatsApp($category, $country);

        if (null !== $listed) {
            return [$listed, false];
        }

        $price = null === $card ? null : WhatsAppPriceBook::onCard($card, $category, $country);

        return null === $price ? [null, false] : [$version->creditsForProviderCost($price), true];
    }
}

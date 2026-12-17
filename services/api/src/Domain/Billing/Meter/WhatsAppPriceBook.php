<?php

declare(strict_types=1);

namespace App\Domain\Billing\Meter;

use App\Domain\Billing\Meter\Exception\Unpriced;
use App\Domain\Billing\RateCard\RateCardParser;
use App\Entity\WhatsAppRateCard;
use App\Enum\WhatsAppCategory;
use App\Repository\WhatsAppRateCardRepository;
use DateTimeImmutable;
use Psl\Iter;
use Psl\Regex;
use Psr\Clock\ClockInterface;

/** Meta's price of a WhatsApp message to a country, from the rate card in force (sc-149052). */
final readonly class WhatsAppPriceBook
{
    public function __construct(
        private WhatsAppRateCardRepository $whatsAppRateCardRepository,
        private ClockInterface $clock,
    ) {
    }

    /** @param ?DateTimeImmutable $at the moment whose card prices it; now when not given */
    public function microDollarsPerMessage(WhatsAppCategory $category, string $country, ?DateTimeImmutable $at = null): int
    {
        // libphonenumber names a number of no country 001, which no market holds and no record can keep.
        if (!Regex\matches($country, '/^[A-Z]{2}$/')) {
            throw new Unpriced('No country to price a WhatsApp message by: ' . $country . '.');
        }

        $card = $this->whatsAppRateCardRepository->findInForce($at ?? $this->clock->now()) ?? throw new Unpriced('No WhatsApp rate card is in force to price ' . $category->value . ' to ' . $country . '.');

        return self::onCard($card, $category, $country) ?? throw new Unpriced('The WhatsApp rate card in force has no Other market.');
    }

    /** The card's price for `$country`: its market's, else Other's; null only for a card with no Other market. */
    public static function onCard(WhatsAppRateCard $card, WhatsAppCategory $category, string $country): ?int
    {
        $other = null;

        foreach ($card->getMarkets() as $market) {
            $price = WhatsAppCategory::Marketing === $category ? $market['marketing'] : $market['utility'];

            if (Iter\contains($market['countries'], $country)) {
                return $price;
            }

            $other = RateCardParser::OTHER === $market['name'] ? $price : $other;
        }

        return $other;
    }
}

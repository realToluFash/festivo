<?php

declare(strict_types=1);

namespace App\Tests\Unit;

use App\Domain\Billing\Meter\Exception\PriceListUnreadable;
use App\Integrations\Twilio\TwilioPriceList;
use PHPUnit\Framework\Attributes\Test;
use PHPUnit\Framework\Attributes\TestWith;
use PHPUnit\Framework\TestCase;
use Psl\Json;
use Symfony\Component\HttpClient\MockHttpClient;
use Symfony\Component\HttpClient\Response\MockResponse;

/** sc-148721: what Twilio's Messaging Countries answer says one segment to a country costs. */
final class TwilioPriceListTest extends TestCase
{
    #[Test]
    public function itTakesTheDearestListPriceAcrossCarriersAndNumberKinds(): void
    {
        $answer = self::listing([
            ['carrier' => 'Telstra', 'prices' => [['number_type' => 'mobile', 'base_price' => '0.0515', 'current_price' => '0.0515'], ['number_type' => 'alphanumeric', 'base_price' => '0.0600', 'current_price' => '0.0600']]],
            ['carrier' => 'Optus', 'prices' => [['number_type' => 'mobile', 'base_price' => '0.0515', 'current_price' => '0.0515']]],
        ]);

        self::assertSame(60_000, self::listOf($answer)->microDollarsPerSegment('AU', 3));
        self::assertSame('https://pricing.twilio.com/v1/Messaging/Countries/AU', $answer->getRequestUrl());
        self::assertContains('Authorization: Basic ' . \base64_encode('SKevents:key-secret'), $answer->getRequestOptions()['headers']);
        self::assertEquals(3, $answer->getRequestOptions()['max_duration']);
    }

    #[Test]
    public function aDiscountOnTheAccountIsNotTheListPrice(): void
    {
        $answer = self::listing([['carrier' => 'NTT', 'prices' => [['number_type' => 'mobile', 'base_price' => '0.0750', 'current_price' => '0.0200']]]]);

        self::assertSame(75_000, self::listOf($answer)->microDollarsPerSegment('JP', 3));
    }

    #[Test]
    public function aPriceThatIsExactInMicroDollarsIsNotRoundedUpPastItself(): void
    {
        $answer = self::listing([['carrier' => 'NTT', 'prices' => [['number_type' => 'mobile', 'base_price' => '0.0630', 'current_price' => '0.0630']]]]);

        self::assertSame(63_000, self::listOf($answer)->microDollarsPerSegment('JP', 3));
    }

    #[Test]
    public function aCountryTwilioListsWithNoPriceOrDoesNotListHasNone(): void
    {
        self::assertNull(self::listOf(self::listing([]))->microDollarsPerSegment('CU', 3));
        self::assertNull(self::listOf(new MockResponse('{"code":20404,"message":"The requested resource was not found","status":404}', ['http_code' => 404]))->microDollarsPerSegment('CU', 3));
    }

    #[Test]
    #[TestWith(['{"code":20500}', 500])]
    #[TestWith(['{"code":20003}', 401])]
    #[TestWith(['{"message":"no such host"}', 404])]
    #[TestWith(['<html>', 200])]
    #[TestWith(['{"price_unit":"USD"}', 200])]
    #[TestWith(['{"price_unit":"EUR","outbound_sms_prices":[{"prices":[{"base_price":"0.05"}]}]}', 200])]
    public function anyOtherAnswerIsUnreadableAndNeverNoPrice(string $body, int $status): void
    {
        $this->expectException(PriceListUnreadable::class);

        self::listOf(new MockResponse($body, ['http_code' => $status]))->microDollarsPerSegment('AU', 3);
    }

    #[Test]
    public function noAnswerIsUnreadable(): void
    {
        $this->expectException(PriceListUnreadable::class);

        self::listOf(new MockResponse('', ['error' => 'Connection timed out']))->microDollarsPerSegment('AU', 3);
    }

    /** @param list<array<string, mixed>> $carriers */
    private static function listing(array $carriers): MockResponse
    {
        return new MockResponse(Json\encode(['iso_country' => 'AU', 'price_unit' => 'USD', 'outbound_sms_prices' => $carriers]));
    }

    private static function listOf(MockResponse $answer): TwilioPriceList
    {
        return new TwilioPriceList(new MockHttpClient($answer), 'https://pricing.twilio.com/', 'SKevents', 'key-secret');
    }
}

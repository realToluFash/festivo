<?php

declare(strict_types=1);

namespace App\Tests\Unit;

use App\Address\Exception\AddressNotFound;
use App\Address\Exception\ProviderUnavailable;
use App\Integrations\Google\GooglePlacesProvider;
use PHPUnit\Framework\Attributes\Test;
use PHPUnit\Framework\TestCase;
use Psl\Json;
use Psl\Type;
use Psl\Vec;
use Psr\Log\NullLogger;
use Symfony\Component\HttpClient\MockHttpClient;
use Symfony\Component\HttpClient\Response\MockResponse;

/** What the adapter asks Google for is what its terms and its price allow, and Google's answer is input like any other (sc-141233). */
final class GooglePlacesProviderTest extends TestCase
{
    /** @var list<array{method: string, url: string, body: string, headers: list<string>}> */
    private array $sent = [];

    #[Test]
    public function suggestionsAskForStreetAddressesOnlyInTheSessionAndTheCountry(): void
    {
        $this->provider(['suggestions' => [self::prediction('ChIJ1', 'Hoxton Square', 'London N1 6NU, UK')]])->suggest('Hoxton Sq', 'GB', 'session-1');

        self::assertSame('POST', $this->sent[0]['method']);
        self::assertSame('https://places.test/v1/places:autocomplete', $this->sent[0]['url']);
        self::assertSame(
            '{"input":"Hoxton Sq","includedPrimaryTypes":["street_address","premise","subpremise","route"],"sessionToken":"session-1","includedRegionCodes":["gb"]}',
            $this->sent[0]['body'],
        );
        self::assertContains('X-Goog-Api-Key: the-key', $this->sent[0]['headers']);
    }

    #[Test]
    public function aSuggestionIsGooglesMainTextOverItsSecondaryText(): void
    {
        $suggestions = $this->provider(['suggestions' => [self::prediction('ChIJ1', 'Praça do Comércio', 'Lisboa, Portugal')]])->suggest('praça', null, 's');

        self::assertSame([['id' => 'ChIJ1', 'text' => 'Praça do Comércio', 'secondary_text' => 'Lisboa, Portugal']], Vec\map($suggestions, static fn ($s) => $s->toArray()));
        self::assertStringNotContainsString('includedRegionCodes', $this->sent[0]['body']);
        self::assertStringContainsString('"input":"praça"', $this->sent[0]['body']);
    }

    #[Test]
    public function noMoreThanEightAreSuggestedAndNoMatchIsNone(): void
    {
        $many = Vec\map(Vec\range(1, 10), static fn (int $n): array => self::prediction('ChIJ' . $n, 'Road ' . $n, 'Town'));

        self::assertCount(8, $this->provider(['suggestions' => $many])->suggest('road', null, 's'));
        self::assertSame([], $this->provider([])->suggest('nowhere', null, 's'));
    }

    #[Test]
    public function aPickAsksForTheEssentialsFieldsInTheSession(): void
    {
        $this->provider(self::place())->resolve('ChIJsunset', 'session-1');

        self::assertSame('GET', $this->sent[0]['method']);
        self::assertSame('https://places.test/v1/places/ChIJsunset?fields=location%2CformattedAddress%2CaddressComponents&sessionToken=session-1', $this->sent[0]['url']);
    }

    #[Test]
    public function aPickIsReadIntoItsPartsAndPlaceId(): void
    {
        $address = $this->provider(self::place())->resolve('ChIJsunset', 's');

        self::assertSame([
            'formatted' => '8221 Sunset Boulevard, Los Angeles, CA 90046, USA',
            'line1' => '8221 Sunset Boulevard',
            'line2' => null,
            'city' => 'Los Angeles',
            'region' => 'California',
            'postal_code' => '90046',
            'country_code' => 'US',
            'latitude' => 34.0957,
            'longitude' => -118.3727,
        ], $address->toArray());
        self::assertSame('ChIJsunset', $address->placeId);
    }

    #[Test]
    public function aPlaceGoogleDoesNotKnowIsNotFound(): void
    {
        $this->expectException(AddressNotFound::class);

        $this->provider(['error' => ['code' => 404, 'status' => 'NOT_FOUND']], 404)->resolve('ChIJgone', 's');
    }

    #[Test]
    public function anIdThatCannotBeAPlaceIdIsNotFoundWithoutAskingGoogle(): void
    {
        try {
            $this->provider(self::place())->resolve('../places:autocomplete', 's');
            self::fail('Expected AddressNotFound.');
        } catch (AddressNotFound) {
            self::assertSame([], $this->sent);
        }
    }

    #[Test]
    public function aRefusedKeyIsAnOutage(): void
    {
        $this->expectException(ProviderUnavailable::class);

        $this->provider(['error' => ['code' => 403, 'status' => 'PERMISSION_DENIED']], 403)->suggest('hoxton', null, 's');
    }

    #[Test]
    public function aPayloadMissingARequiredFieldIsAnOutage(): void
    {
        $this->expectException(ProviderUnavailable::class);

        $this->provider(['location' => ['latitude' => 1.0, 'longitude' => 2.0]])->resolve('ChIJ1', 's');
    }

    /** @param array<array-key, mixed> $answer */
    private function provider(array $answer, int $status = 200): GooglePlacesProvider
    {
        $client = new MockHttpClient(function (string $method, string $url, array $options) use ($answer, $status): MockResponse {
            $this->sent[] = [
                'method' => $method,
                'url' => $url,
                'body' => Type\string()->coerce($options['body'] ?? ''),
                'headers' => Type\vec(Type\string())->coerce($options['headers'] ?? []),
            ];

            return new MockResponse([] === $answer ? '{}' : Json\encode($answer), ['http_code' => $status]);
        });

        return new GooglePlacesProvider($client, new NullLogger(), 'https://places.test', 'the-key');
    }

    /** @return array<string, mixed> */
    private static function prediction(string $id, string $main, string $secondary): array
    {
        return ['placePrediction' => [
            'placeId' => $id,
            'text' => ['text' => $main . ', ' . $secondary],
            'structuredFormat' => ['mainText' => ['text' => $main], 'secondaryText' => ['text' => $secondary]],
        ]];
    }

    /** @return array<string, mixed> */
    private static function place(): array
    {
        $part = static fn (string $long, string $short, string ...$types): array => ['longText' => $long, 'shortText' => $short, 'types' => $types];

        return [
            'formattedAddress' => '8221 Sunset Boulevard, Los Angeles, CA 90046, USA',
            'location' => ['latitude' => 34.0957, 'longitude' => -118.3727],
            'addressComponents' => [
                $part('8221', '8221', 'street_number'),
                $part('Sunset Boulevard', 'Sunset Blvd', 'route'),
                $part('Los Angeles', 'Los Angeles', 'locality', 'political'),
                $part('Los Angeles County', 'Los Angeles County', 'administrative_area_level_2', 'political'),
                $part('California', 'CA', 'administrative_area_level_1', 'political'),
                $part('United States', 'US', 'country', 'political'),
                $part('90046', '90046', 'postal_code'),
            ],
        ];
    }
}

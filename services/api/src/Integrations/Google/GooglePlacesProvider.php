<?php

declare(strict_types=1);

namespace App\Integrations\Google;

use App\Address\Exception\AddressNotFound;
use App\Address\Exception\ProviderUnavailable;
use App\Address\Interfaces\AddressProviderInterface;
use App\Address\Model\Address;
use App\Address\Model\Suggestion;
use JsonException;
use Psl\Iter;
use Psl\Json;
use Psl\Regex;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use Psr\Log\LoggerInterface;
use SensitiveParameter;
use Symfony\Contracts\HttpClient\Exception\ExceptionInterface;
use Symfony\Contracts\HttpClient\HttpClientInterface;
use Symfony\Contracts\HttpClient\ResponseInterface;

/** Google Places API (New): Autocomplete for the suggestions, Place Details Essentials for the pick (sc-141233). */
final readonly class GooglePlacesProvider implements AddressProviderInterface
{
    /** Google's address types: the exception for an end user's address covers a street address, never a place found by its name. */
    public const array STREET_TYPES = ['street_address', 'premise', 'subpremise', 'route'];

    public const string DETAILS_FIELDS = 'location,formattedAddress,addressComponents';

    public const int LIMIT = 8;

    public function __construct(
        private HttpClientInterface $httpClient,
        private LoggerInterface $logger,
        private string $endpoint = 'https://places.googleapis.com',
        #[SensitiveParameter]
        private string $apiKey = '',
    ) {
    }

    public function suggest(string $query, ?string $countryCode, string $session): array
    {
        $body = [
            'input' => $query,
            'includedPrimaryTypes' => self::STREET_TYPES,
            'sessionToken' => $session,
        ];

        if (null !== $countryCode && '' !== $countryCode) {
            $body['includedRegionCodes'] = [Str\lowercase($countryCode)];
        }

        $answer = $this->call(fn (): ResponseInterface => $this->httpClient->request('POST', $this->endpoint . '/v1/places:autocomplete', [
            // Psl writes letters as they are, so the stand-in's log reads `Praça`, not `Pra\u00e7a`.
            'body' => Json\encode($body),
            'headers' => [...$this->headers(), 'Content-Type' => 'application/json'],
            'timeout' => 5,
        ]), self::suggestions());

        $predictions = Vec\filter_nulls(Vec\map($answer['suggestions'] ?? [], static fn (array $s): ?array => $s['placePrediction'] ?? null));

        return Vec\map(Vec\take($predictions, self::LIMIT), static fn (array $p): Suggestion => new Suggestion(
            id: $p['placeId'],
            text: $p['structuredFormat']['mainText']['text'] ?? $p['text']['text'],
            secondaryText: $p['structuredFormat']['secondaryText']['text'] ?? null,
        ));
    }

    public function resolve(string $id, string $session): Address
    {
        if (!Regex\matches($id, '/^[A-Za-z0-9_-]{1,255}$/')) {
            throw new AddressNotFound(Str\format('"%s" is not a place ID.', $id));
        }

        $place = $this->call(fn (): ResponseInterface => $this->httpClient->request('GET', $this->endpoint . '/v1/places/' . $id, [
            'query' => ['fields' => self::DETAILS_FIELDS, 'sessionToken' => $session],
            'headers' => $this->headers(),
            'timeout' => 5,
        ]), self::place(), $id);

        $parts = [];

        foreach ($place['addressComponents'] ?? [] as $component) {
            foreach ($component['types'] as $type) {
                $parts[$type] ??= $component;
            }
        }

        $long = static fn (string ...$types): ?string => Iter\first(Vec\filter_nulls(Vec\map($types, static fn (string $type): ?string => $parts[$type]['longText'] ?? null)));
        $country = $parts['country']['shortText'] ?? null;

        return new Address(
            formatted: $place['formattedAddress'],
            line1: self::line1($long('street_number'), $long('route')) ?? $long('premise'),
            line2: $long('sublocality_level_1', 'sublocality', 'neighborhood'),
            city: $long('locality', 'postal_town', 'administrative_area_level_2'),
            region: $long('administrative_area_level_1'),
            postalCode: $long('postal_code'),
            countryCode: null === $country ? null : Str\uppercase($country),
            latitude: $place['location']['latitude'] ?? null,
            longitude: $place['location']['longitude'] ?? null,
            placeId: $id,
        );
    }

    /** @return array<string, string> */
    private function headers(): array
    {
        return ['X-Goog-Api-Key' => $this->apiKey, 'Accept' => 'application/json'];
    }

    /**
     * @template T
     *
     * @param callable(): ResponseInterface $request
     * @param Type\TypeInterface<T>         $shape
     *
     * @return T
     *
     * @throws ProviderUnavailable
     * @throws AddressNotFound
     */
    private function call(callable $request, Type\TypeInterface $shape, ?string $id = null): mixed
    {
        try {
            $response = $request();
            $status = $response->getStatusCode();

            if (404 === $status && null !== $id) {
                throw new AddressNotFound(Str\format('No place for "%s".', $id));
            }

            if ($status >= 400) {
                throw new ProviderUnavailable(Str\format('Provider answered %d.', $status));
            }

            return $shape->coerce($response->toArray(false));
        } catch (ProviderUnavailable $e) {
            $this->logger->warning('Address provider failed', ['exception' => $e]);

            throw $e;
        } catch (ExceptionInterface|Type\Exception\CoercionException|JsonException|Json\Exception\EncodeException $e) {
            $this->logger->warning('Address provider failed', ['exception' => $e]);

            throw new ProviderUnavailable('The address provider could not be reached.', 0, $e);
        }
    }

    private static function line1(?string $number, ?string $route): ?string
    {
        if (null === $route) {
            return $number;
        }

        return null === $number ? $route : Str\format('%s %s', $number, $route);
    }

    /** @return Type\TypeInterface<array{suggestions?: list<array{placePrediction?: array{placeId: string, text: array{text: string}, structuredFormat?: array{mainText?: array{text: string}, secondaryText?: array{text: string}}}}>}> */
    private static function suggestions(): Type\TypeInterface
    {
        $text = Type\shape(['text' => Type\string()]);

        return Type\shape([
            'suggestions' => Type\optional(Type\vec(Type\shape([
                'placePrediction' => Type\optional(Type\shape([
                    'placeId' => Type\string(),
                    'text' => $text,
                    'structuredFormat' => Type\optional(Type\shape([
                        'mainText' => Type\optional($text),
                        'secondaryText' => Type\optional($text),
                    ])),
                ])),
            ]))),
        ]);
    }

    /** @return Type\TypeInterface<array{formattedAddress: string, location?: array{latitude: float, longitude: float}, addressComponents?: list<array{longText: string, shortText?: string, types: list<string>}>}> */
    private static function place(): Type\TypeInterface
    {
        return Type\shape([
            'formattedAddress' => Type\string(),
            'location' => Type\optional(Type\shape(['latitude' => Type\float(), 'longitude' => Type\float()])),
            'addressComponents' => Type\optional(Type\vec(Type\shape([
                'longText' => Type\string(),
                'shortText' => Type\optional(Type\string()),
                'types' => Type\vec(Type\string()),
            ]))),
        ]);
    }
}

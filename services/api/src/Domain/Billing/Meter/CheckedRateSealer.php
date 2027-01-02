<?php

declare(strict_types=1);

namespace App\Domain\Billing\Meter;

use Psl\Encoding\Base64;
use Psl\Json;
use Psl\Str;
use Psl\Type;
use SensitiveParameter;
use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Component\Uid\Uuid;
use Throwable;

/** The credits per segment a check showed for each country the formula priced, sealed for its event and handed back with the send, so the text is held at what its host read (sc-148721). It never expires: a check left open overnight is still the price shown. */
final readonly class CheckedRateSealer
{
    public function __construct(
        #[SensitiveParameter]
        #[Autowire('%kernel.secret%')]
        private string $secret,
    ) {
    }

    /** @param array<string, int> $rates by ISO 3166-1 alpha-2 country */
    public function seal(Uuid $event, array $rates): ?string
    {
        if ([] === $rates) {
            return null;
        }

        $payload = Base64\encode(Json\encode($rates), Base64\Variant::UrlSafe, padding: false);

        return $payload . '.' . $this->signature($event, $payload);
    }

    /** @return array<string, int> none for a seal that is missing, cut, altered or another event's: each text is then priced as it is held */
    public function open(Uuid $event, ?string $seal): array
    {
        [$payload, $signature] = [...Str\split($seal ?? '', '.', 2), ''];

        if ('' === $payload || !\hash_equals($this->signature($event, $payload), $signature)) {
            return [];
        }

        try {
            return Json\typed(Base64\decode($payload, Base64\Variant::UrlSafe, explicitPadding: false), Type\dict(Type\string(), Type\positive_int()));
        } catch (Throwable) {
            return [];
        }
    }

    private function signature(Uuid $event, string $payload): string
    {
        return Base64\encode(\hash_hmac('sha256', 'checked-rates:' . $event->toRfc4122() . ':' . $payload, $this->secret, true), Base64\Variant::UrlSafe, padding: false);
    }
}

<?php

declare(strict_types=1);

namespace App\Domain\Service;

use App\Domain\Service\Model\ServingTable;
use Psl\Iter;
use Psl\Regex;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use Symfony\Contracts\Translation\TranslatorInterface;

/**
 * A place a tray serves, as servingPlaceWords reads it on the clients (sc-36033): recorded as words, and named in the reader's language.
 *
 * @phpstan-type PlaceWords array{kind: 'name', name: string}|array{kind: 'row', label: string}|array{kind: 'seat', seat: string}|array{kind: 'numbered'|'span', first: string, last: string}
 */
final readonly class ServingPlaceNames
{
    private const string NUMBERED = '/^(?:(?<stem>.*\S)\s+)?(?<number>\d+)$/u';

    public function __construct(private TranslatorInterface $translator)
    {
    }

    /** @return PlaceWords */
    public static function wordsFor(ServingTable $one): array
    {
        if (null !== $one->name) {
            return 'row' === $one->kind ? ['kind' => 'row', 'label' => $one->name] : ['kind' => 'name', 'name' => $one->name];
        }

        $first = $one->seats[0] ?? '';
        $last = Iter\last($one->seats) ?? $first;
        $numbered = Vec\map($one->seats, static fn (string $seat): ?array => Regex\first_match(Str\trim($seat), self::NUMBERED));

        if (Iter\count($one->seats) <= 1) {
            return null !== ($numbered[0] ?? null) && '' === ($numbered[0]['stem'] ?? '') ? ['kind' => 'seat', 'seat' => Str\trim($first)] : ['kind' => 'name', 'name' => $first];
        }

        $stem = $numbered[0]['stem'] ?? '';

        if (Iter\all($numbered, static fn (?array $match): bool => null !== $match && ($match['stem'] ?? '') === $stem)) {
            return ['kind' => 'numbered', 'first' => $numbered[0]['number'] ?? $first, 'last' => Iter\last($numbered)['number'] ?? $last];
        }

        return ['kind' => 'span', 'first' => $first, 'last' => $last];
    }

    /** @return ?string null for what is not a place's words */
    public function named(mixed $words, string $locale): ?string
    {
        if (\is_string($words)) {
            return $words;
        }

        $words = Type\shape(['kind' => Type\string(), 'name' => Type\optional(Type\string()), 'label' => Type\optional(Type\string()), 'seat' => Type\optional(Type\string()), 'first' => Type\optional(Type\string()), 'last' => Type\optional(Type\string())])->matches($words) ? $words : null;

        return match ($words['kind'] ?? null) {
            'name' => $words['name'] ?? null,
            'row' => $this->translator->trans('service.place.row', ['label' => $words['label'] ?? ''], 'messages', $locale),
            'seat' => $this->translator->trans('service.place.seat', ['seat' => $words['seat'] ?? ''], 'messages', $locale),
            'numbered' => $this->translator->trans('service.place.seats', ['first' => $words['first'] ?? '', 'last' => $words['last'] ?? ''], 'messages', $locale),
            'span' => $this->translator->trans('service.place.span', ['first' => $words['first'] ?? '', 'last' => $words['last'] ?? ''], 'messages', $locale),
            default => null,
        };
    }
}

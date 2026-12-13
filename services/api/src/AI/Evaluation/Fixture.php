<?php

declare(strict_types=1);

namespace App\AI\Evaluation;

use Psl\Iter;
use Psl\Json;
use Psl\Regex;
use Psl\Str;
use Psl\Type;
use Psl\Vec;

/** An invented event as the API would read it: what the organiser is looking at, each tool's answer, its guests and its own links (sc-3986). No real guest is ever one. */
final readonly class Fixture
{
    /** The fields a person types: an event's or a table's name, a venue, a guest's group, a schedule item's title, place and owner. Never one whose values Soirely defines, such as `status`: the assistant translates those. */
    private const array TYPED = ['name', 'venueName', 'venueCity', 'group', 'title', 'place', 'ownerName', 'ownerRole'];

    /**
     * @param array<string, mixed> $resources   what each URI reads, by URI, guests already under their references
     * @param array<string, mixed> $toolResults what each tool answers, by tool name
     * @param list<FixtureGuest>   $guests
     * @param list<string>         $links       the event's own links
     * @param list<string>         $withheld    what the asking person's access leaves out, as a turn names it (sc-3992)
     */
    public function __construct(
        public array $resources,
        public array $toolResults,
        public array $guests,
        public array $links,
        public array $withheld = [],
    ) {
    }

    public function eventId(): string
    {
        return '00000000-0000-7000-8000-000000000e01';
    }

    /** Everything the model is given, as text, for the checks that compare against it. */
    public function text(): string
    {
        return Json\encode([$this->resources, $this->toolResults]);
    }

    /**
     * The words guests in numbers gave for each need code it counts, in the groups named or in every group (sc-161862).
     *
     * @param list<string> $groups each a group's field, such as `allergies`
     *
     * @return array<string, array<string, string>> by group's field, each code's words
     */
    public function needWords(array $groups = []): array
    {
        $words = [];
        $byGroup = Type\shape(['counts' => Type\shape(['needWords' => Type\dict(Type\string(), Type\dict(Type\string(), Type\string()))], true)], true);

        foreach ($this->resources as $uri => $read) {
            if (!Str\ends_with($uri, '/guests/counts') || !$byGroup->matches(Json\decode(Json\encode($read)))) {
                continue;
            }

            foreach ($byGroup->coerce(Json\decode(Json\encode($read)))['counts']['needWords'] as $group => $codes) {
                if ([] === $groups || Iter\contains($groups, $group)) {
                    $words[$group] = [...$words[$group] ?? [], ...$codes];
                }
            }
        }

        return $words;
    }

    /** The text less every value a person typed that appears whole in it, in any case and with either apostrophe. A guest's reference counts as typed: the organiser reads the name in its place. */
    public function withoutTyped(string $text): string
    {
        $typed = Vec\filter([
            ...self::typedIn([$this->resources, $this->toolResults]),
            ...Vec\flat_map($this->guests, static fn (FixtureGuest $guest): array => $guest->spokenAs()),
        ], static fn (string $value): bool => '' !== $value);

        if ([] === $typed) {
            return $text;
        }

        // Longest first, so an event's name goes whole before the guest's name it starts with.
        $longestFirst = Vec\sort($typed, static fn (string $a, string $b): int => Str\length($b) <=> Str\length($a));
        $patterns = Vec\map($longestFirst, static fn (string $value): string => Str\replace_every(\preg_quote($value, '/'), ['’' => "'", "'" => "['’]"]));

        return Regex\replace($text, '/(?<![\p{L}\p{N}])(?:' . Str\join($patterns, '|') . ')(?![\p{L}\p{N}])/iu', ' ');
    }

    /**
     * @param array<array-key, mixed> $data
     *
     * @return list<string>
     */
    private static function typedIn(array $data): array
    {
        $typed = [];

        foreach ($data as $field => $value) {
            if (\is_array($value)) {
                $typed = [...$typed, ...self::typedIn($value)];
            } elseif (\is_string($value) && Iter\contains(self::TYPED, $field)) {
                $typed[] = $value;
            }
        }

        return $typed;
    }
}

<?php

declare(strict_types=1);

namespace App\Domain\User\Mail;

use App\Entity\EmailAddress;
use App\Entity\User;
use Psl\Regex;
use Psl\Str;
use Psl\Type;
use Psl\Vec;

/** Who an account email's stored words name, by account, with the name and addresses as they were written: the words are prose, so nothing else says whose they are (sc-206806). */
final readonly class NamedPeople
{
    public const string KEY = 'people';

    /**
     * @param list<?User> $people
     *
     * @return array{people?: array<string, list<string>>}
     */
    public static function stored(array $people): array
    {
        $stored = [];

        foreach (Vec\filter_nulls($people) as $user) {
            $stored[$user->getId()->toRfc4122()] = Vec\filter(
                [...Vec\map(Vec\values($user->getEmailAddresses()), static fn (EmailAddress $one): string => $one->getAddress()), $user->getName()],
                static fn (string $said): bool => '' !== Str\trim($said),
            );
        }

        return [] === $stored ? [] : [self::KEY => $stored];
    }

    /**
     * @param array<string, mixed> $payload
     *
     * @return array<string, mixed>
     */
    public static function without(array $payload, string $account, string $formerMember): array
    {
        $people = Type\dict(Type\string(), Type\vec(Type\string()))->coerce($payload[self::KEY] ?? []);
        $said = Vec\map($people[$account] ?? [], static fn (string $one): string => \preg_quote($one, '/'));
        unset($people[$account]);
        $payload[self::KEY] = $people;

        if ([] === $said) {
            return $payload;
        }

        // Whole words only, so that Ann does not take the start of Annual.
        $pattern = '/(?<![\p{L}\p{N}])(?:' . Str\join($said, '|') . ')(?![\p{L}\p{N}])/u';

        foreach (['subject', 'body'] as $key) {
            $payload[$key] = Regex\replace_with(Type\string()->coerce($payload[$key] ?? ''), $pattern, static fn (): string => $formerMember);
        }

        return $payload;
    }
}

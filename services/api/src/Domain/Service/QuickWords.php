<?php

declare(strict_types=1);

namespace App\Domain\Service;

use App\Entity\Event;
use App\Enum\RequestKind;
use App\Enum\ServicePlace;
use App\Http\Access\Grants;
use App\Repository\GuestRequestRepository;
use Psl\Iter;
use Psl\Str;
use Psl\Vec;

/** Add request's quick words (sc-120206): the words of Something for the table requests asked at two or more tables at this event, trimmed and compared ignoring case, most asked first, then most recently asked. Only the words: never a count, a table or who asked. */
final readonly class QuickWords
{
    public const int SHOWN = 4;

    public const int LONGEST = 40;

    public const int TABLES = 2;

    public function __construct(private GuestRequestRepository $guestRequestRepository)
    {
    }

    /** @return list<string> each as most recently typed */
    public function of(Event $event, Grants $grants): array
    {
        $grants->requireServiceAt(ServicePlace::Floor);

        $groups = [];
        foreach ($this->guestRequestRepository->findOfKind($event, RequestKind::Table) as $at => $request) {
            $words = Str\trim($request->getWords());
            $key = Str\lowercase($words);
            $group = $groups[$key] ?? ['words' => $words, 'asked' => 0, 'last' => $at, 'tables' => []];
            $groups[$key] = [
                'words' => $words,
                'asked' => $group['asked'] + 1,
                'last' => $at,
                'tables' => [...$group['tables'], $request->getTableKey() => true],
            ];
        }

        $kept = Vec\filter(
            Vec\values($groups),
            static fn (array $group): bool => '' !== $group['words'] && Iter\count($group['tables']) >= self::TABLES && Str\length($group['words']) <= self::LONGEST,
        );
        $ordered = Vec\sort($kept, static fn (array $one, array $other): int => [$other['asked'], $other['last']] <=> [$one['asked'], $one['last']]);

        return Vec\map(Vec\take($ordered, self::SHOWN), static fn (array $group): string => $group['words']);
    }
}

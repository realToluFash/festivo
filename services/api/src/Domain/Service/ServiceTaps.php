<?php

declare(strict_types=1);

namespace App\Domain\Service;

use App\Domain\Staff\RosterNames;
use App\Entity\AccountDeletion;
use App\Entity\Event;
use App\Entity\ServiceTap;
use App\Entity\StaffMember;
use App\Entity\User;
use App\Enum\ErrorCode;
use App\Http\Exception\ApiException;
use App\Http\IdempotencyKey;
use App\Locale\FormerMember;
use App\Repository\EventRepository;
use App\Repository\ServiceTapRepository;
use App\Repository\StaffMemberRepository;
use Closure;
use DateTimeImmutable;
use Doctrine\DBAL\Connection;
use Psl\Dict;
use Psl\Iter;
use Psl\Json;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use Psr\Clock\ClockInterface;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\RateLimiter\RateLimiterFactoryInterface;
use Symfony\Component\Translation\TranslatableMessage;
use Symfony\Component\Uid\Uuid;

/**
 * Every service write's key (sc-4028), kept 24 hours with its first answer.
 *
 * @phpstan-import-type Refused from ServiceTap
 * @phpstan-import-type StoredSlot from ServiceTap
 * @phpstan-import-type RosterEntry from AccountDeletion
 */
final readonly class ServiceTaps
{
    /** Every field of an answer or a refusal that says who did something. */
    private const array ACTORS = ['by', 'waiter', 'changedBy', 'availableBy', 'givenBy', 'takenBy', 'from', 'to'];

    /** Every field of an answer that lists who the roster has somewhere, which goes with the staffing. */
    private const array ROSTERED = ['people', 'cooks'];

    /** What a refusal that names a person says once they are erased. */
    private const array UNNAMED = [
        'service.tray_not_yours' => 'service.tray_not_yours_unnamed',
        'service.tray_given' => 'service.tray_given_unnamed',
        'service.item_run_out' => 'service.item_run_out_unnamed',
    ];

    public function __construct(
        private ServiceTapRepository $serviceTapRepository,
        private Connection $connection,
        private ClockInterface $clock,
        private RateLimiterFactoryInterface $serviceTapLimiter,
        private EventRepository $eventRepository,
        private StaffMemberRepository $staffMemberRepository,
        private RosterNames $rosterNames,
        private FormerMember $formerMember,
    ) {
    }

    public function sent(Request $request, User $by): IdempotencyKey
    {
        $limit = $this->serviceTapLimiter->create($by->getId()->toRfc4122())->consume();

        if (!$limit->isAccepted()) {
            throw ApiException::tooManyAttempts('limits.service_taps', $limit->getRetryAfter());
        }

        return IdempotencyKey::sent($request, ServiceTap::KEY_MAXIMUM, 'service.idempotency_key_required');
    }

    /** @param Closure(): JsonResponse $write */
    public function once(Event $event, User $by, IdempotencyKey $sent, Closure $write): JsonResponse
    {
        $hold = $by->getId()->toRfc4122() . ':' . $sent->key;
        $this->connection->executeStatement('SELECT pg_advisory_lock(hashtextextended(:hold, 0))', ['hold' => $hold]);

        try {
            $earlier = $this->earlier($event, $by, $sent);

            if (null !== $earlier) {
                return $earlier;
            }

            try {
                $response = $write();
            } catch (ApiException $refusal) {
                // A request the device got wrong is not kept, so it can be sent again put right; a refusal of the step itself is the first answer.
                if (Response::HTTP_FORBIDDEN === $refusal->errorCode->status() || Response::HTTP_CONFLICT === $refusal->errorCode->status()) {
                    $this->refused($event, $by, $sent, $refusal);
                }

                throw $refusal;
            }

            $this->answered($event, $by, $sent, $response);

            return $response;
        } finally {
            $this->connection->executeStatement('SELECT pg_advisory_unlock(hashtextextended(:hold, 0))', ['hold' => $hold]);
        }
    }

    public function prune(): int
    {
        return (int) $this->connection->executeStatement('DELETE FROM service_taps WHERE made_at < :since', ['since' => $this->since()->format('Y-m-d H:i:s')]);
    }

    /** @return list<RosterEntry> what `forget()` needs of their entries, read before acceptance unlinks them */
    public function rosterOf(User $user): array
    {
        return Vec\map($this->rosterNames->entriesOf($user), static fn (StaffMember $entry): array => [
            'event' => $entry->getEvent()->getId()->toRfc4122(),
            'id' => $entry->getId()->toRfc4122(),
            'name' => $entry->getFullName(),
        ]);
    }

    /** @param list<RosterEntry> $unlinked their entries as acceptance found them. A name cleared is empty, worded as a former member's when it is sent again (sc-206806). */
    public function forget(User $user, array $unlinked): void
    {
        foreach ($this->connection->fetchFirstColumn('SELECT DISTINCT event_id FROM service_taps') as $eventId) {
            $event = $this->eventRepository->findEvenDeleted(Uuid::fromString(Type\string()->coerce($eventId)));

            if (null !== $event) {
                $this->forgetOn($event, $user, Vec\filter($unlinked, static fn (array $entry): bool => $entry['event'] === $eventId));
            }
        }
    }

    public function countPrunable(): int
    {
        return (int) $this->connection->fetchOne('SELECT COUNT(*) FROM service_taps WHERE made_at < :since', ['since' => $this->since()->format('Y-m-d H:i:s')]);
    }

    /** The first answer to the same key, for the device that never heard it, naming nobody once who did what is erased (sc-207713); the same key on a different request is a 422. */
    private function earlier(Event $event, User $by, IdempotencyKey $sent): ?JsonResponse
    {
        $tap = $this->serviceTapRepository->findKept($by, $sent->key, $this->since());

        if (null === $tap) {
            return null;
        }

        if ($tap->getFingerprint() !== $sent->fingerprint) {
            throw new ApiException(ErrorCode::IdempotencyKeyReused, 'service.idempotency_key_reused');
        }

        $refused = $tap->getRefused();
        $erased = $event->isServiceAttributionErased();

        if (null !== $refused) {
            if ($erased) {
                $refused = [...$refused, 'message' => self::UNNAMED[$refused['message']] ?? $refused['message'], 'members' => self::without($refused['members'], self::ACTORS, null), 'parameters' => Dict\diff_by_key($refused['parameters'], ['{name}' => true])];
            }

            $parameters = Dict\map($refused['parameters'], self::replayed(...));

            if ('' === ($parameters['{name}'] ?? null)) {
                $parameters['{name}'] = $this->formerMember->name();
            }

            throw new ApiException(ErrorCode::from($refused['code']), $refused['message'], [], null, $refused['headers'], self::renamed($refused['members'], $this->worded(...)), $parameters);
        }

        $answer = $tap->getAnswer();

        if (null !== $answer && $erased) {
            $answer = self::without($answer, self::ACTORS, null);
        }

        if (null !== $answer && $event->isStaffingErased()) {
            $answer = self::without($answer, self::ROSTERED, []);
        }

        return new JsonResponse(null === $answer ? null : self::renamed($answer, $this->worded(...)), $tap->getStatus());
    }

    /**
     * @template K of array-key
     *
     * @param array<K, mixed> $answer
     * @param list<string>    $fields
     * @param array{}|null    $empty  what a fresh read has in their place
     *
     * @return array<K, mixed>
     */
    private static function without(array $answer, array $fields, ?array $empty): array
    {
        return Dict\map_with_key($answer, static fn (int|string $key, mixed $value): mixed => match (true) {
            \is_string($key) && Iter\contains($fields, $key) => $empty,
            \is_array($value) => self::without($value, $fields, $empty),
            default => $value,
        });
    }

    /** @param list<RosterEntry> $unlinked */
    private function forgetOn(Event $event, User $user, array $unlinked): void
    {
        $unlinkedIds = Vec\map($unlinked, static fn (array $entry): string => $entry['id']);
        $isTheirs = $this->rosterNames->isTheirs($event, $user);
        $theirs = Vec\filter($this->staffMemberRepository->findOnEvent($event), static fn (StaffMember $entry): bool => $isTheirs($entry) || Iter\contains($unlinkedIds, $entry->getId()->toRfc4122()));
        $ids = [$user->getId()->toRfc4122(), ...$unlinkedIds, ...Vec\map($theirs, static fn (StaffMember $entry): string => $entry->getId()->toRfc4122())];
        $names = Vec\filter([
            $user->getName(),
            ...Vec\map($unlinked, static fn (array $entry): string => $entry['name']),
            ...Vec\map($theirs, static fn (StaffMember $entry): string => $entry->getFullName()),
            ...$this->namesBeside($event, $ids),
        ], static fn (string $name): bool => '' !== $name);
        $forgotten = static fn (string $name, ?string $id): string => Iter\contains(null === $id ? $names : $ids, $id ?? $name) ? '' : $name;
        $taps = Type\vec(Type\shape(['id' => Type\string(), 'answer' => Type\nullable(Type\string()), 'refused' => Type\nullable(Type\string())]))->coerce($this->connection->fetchAllAssociative(
            <<<'SQL'
                SELECT id, answer, refused
                FROM service_taps
                WHERE event_id = :event
                  AND jsonb_path_exists(COALESCE(answer, refused)::jsonb, '$.** ? (@ == $them[*])', CAST(:them AS jsonb))
                FOR UPDATE
                SQL,
            ['event' => $event->getId()->toRfc4122(), 'them' => Json\encode(['them' => [...$ids, ...$names]])],
        ));

        foreach ($taps as $tap) {
            $answer = null === $tap['answer'] ? null : self::renamed(self::decoded($tap['answer']), $forgotten);
            $refused = null === $tap['refused'] ? null : self::decoded($tap['refused']);

            if (null !== $refused) {
                $refused['members'] = self::renamed(Type\dict(Type\array_key(), Type\mixed())->coerce($refused['members']), $forgotten);
                $parameters = Type\dict(Type\array_key(), Type\mixed())->coerce($refused['parameters']);
                $named = $parameters['{name}'] ?? null;

                if (isset(self::UNNAMED[$refused['message']]) && \is_string($named)) {
                    $refused['parameters'] = [...$parameters, '{name}' => $forgotten($named, null)];
                }
            }

            $this->connection->executeStatement('UPDATE service_taps SET answer = :answer, refused = :refused WHERE id = :id', [
                'id' => $tap['id'],
                'answer' => null === $answer ? null : Json\encode($answer),
                'refused' => null === $refused ? null : Json\encode($refused),
            ]);
        }
    }

    /**
     * @param list<string> $ids
     *
     * @return list<string> what the kept answers call them, which the host may have changed since
     */
    private function namesBeside(Event $event, array $ids): array
    {
        return Type\vec(Type\string())->coerce($this->connection->fetchFirstColumn(
            <<<'SQL'
                SELECT DISTINCT found.name #>> '{}'
                FROM service_taps,
                     jsonb_path_query(COALESCE(answer, refused)::jsonb, '$.** ? (@.id == $ids[*]).name ? (@.type() == "string")', CAST(:ids AS jsonb)) AS found(name)
                WHERE event_id = :event
                SQL,
            ['event' => $event->getId()->toRfc4122(), 'ids' => Json\encode(['ids' => $ids])],
        ));
    }

    private function worded(string $name): string
    {
        return $this->formerMember->named($name) ?? '';
    }

    /**
     * Every name an answer gives somebody who did something or is on the roster: a name alone, or one beside an id. A guest's, a dish's and a place's are left.
     *
     * @template K of array-key
     *
     * @param array<K, mixed>                  $answer
     * @param Closure(string, ?string): string $name   the name to give, from the one there and the id beside it
     *
     * @return array<K, mixed>
     */
    private static function renamed(array $answer, Closure $name, bool $people = false): array
    {
        $id = $answer['id'] ?? null;

        return Dict\map_with_key($answer, static function (int|string $key, mixed $value) use ($name, $people, $id): mixed {
            $inside = \is_int($key) ? $people : Iter\contains([...self::ACTORS, ...self::ROSTERED], $key);

            return match (true) {
                \is_array($value) => self::renamed($value, $name, $inside),
                !\is_string($value) => $value,
                $people && 'name' === $key => $name($value, \is_string($id) ? $id : null),
                $inside => $name($value, null),
                default => $value,
            };
        });
    }

    /** @return array<array-key, mixed> */
    private static function decoded(string $json): array
    {
        return Json\typed($json, Type\dict(Type\array_key(), Type\mixed()));
    }

    private function answered(Event $event, User $by, IdempotencyKey $sent, JsonResponse $response): void
    {
        $this->keep($event, $by, $sent, $response->getStatusCode(), Json\typed((string) $response->getContent(), Type\dict(Type\array_key(), Type\mixed())), null);
    }

    private function refused(Event $event, User $by, IdempotencyKey $sent, ApiException $refusal): void
    {
        $this->keep($event, $by, $sent, $refusal->errorCode->status(), null, [
            'code' => $refusal->errorCode->value,
            'message' => $refusal->getMessage(),
            'members' => $refusal->members,
            'parameters' => Dict\map($refusal->parameters, self::stored(...)),
            'headers' => $refusal->headers,
        ]);
    }

    /**
     * @param array<array-key, mixed>|null $answer
     * @param Refused|null                 $refused
     */
    private function keep(Event $event, User $by, IdempotencyKey $sent, int $status, ?array $answer, ?array $refused): void
    {
        $this->connection->executeStatement(
            'INSERT INTO service_taps (id, event_id, by_id, idempotency_key, fingerprint, made_at, status, answer, refused) VALUES (:id, :event, :by, :key, :fingerprint, :madeAt, :status, :answer, :refused) ON CONFLICT (by_id, idempotency_key) DO NOTHING',
            [
                'id' => Uuid::v7()->toRfc4122(),
                'event' => $event->getId()->toRfc4122(),
                'by' => $by->getId()->toRfc4122(),
                'key' => $sent->key,
                'fingerprint' => $sent->fingerprint,
                'madeAt' => $this->clock->now()->format('Y-m-d H:i:s'),
                'status' => $status,
                'answer' => null === $answer ? null : Json\encode($answer),
                'refused' => null === $refused ? null : Json\encode($refused),
            ],
        );
    }

    /**
     * A translatable slot is kept as its key, so the replay is worded in the locale it is read in.
     *
     * @return int|string|StoredSlot
     */
    private static function stored(int|string|TranslatableMessage $slot): int|string|array
    {
        if (!$slot instanceof TranslatableMessage) {
            return $slot;
        }

        return [
            'message' => $slot->getMessage(),
            'domain' => $slot->getDomain(),
            'parameters' => Type\dict(Type\string(), Type\union(Type\int(), Type\string()))->coerce($slot->getParameters()),
        ];
    }

    /** @param int|string|StoredSlot $slot */
    private static function replayed(int|string|array $slot): int|string|TranslatableMessage
    {
        return \is_array($slot) ? new TranslatableMessage($slot['message'], $slot['parameters'], $slot['domain']) : $slot;
    }

    private function since(): DateTimeImmutable
    {
        return $this->clock->now()->modify(Str\format('-%d hours', ServiceTap::KEPT_HOURS));
    }
}

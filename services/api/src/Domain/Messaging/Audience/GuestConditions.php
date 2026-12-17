<?php

declare(strict_types=1);

namespace App\Domain\Messaging\Audience;

use App\Entity\Event;
use App\Entity\GuestGroup;
use App\Enum\ErrorCode;
use App\Enum\GuestConditionType;
use App\Http\Exception\ApiException;
use App\Repository\GuestGroupRepository;
use Doctrine\DBAL\Connection;
use Psl\Dict;
use Psl\Iter;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use Symfony\Component\Uid\Uuid;

/** @phpstan-type Condition array{type: string, groupId?: ?string} */
final readonly class GuestConditions
{
    public function __construct(
        private GuestGroupRepository $guestGroupRepository,
        private Connection $connection,
    ) {
    }

    /**
     * @param ?list<Condition> $conditions null for all guests
     *
     * @return list<array<string, mixed>> each guest on the list, never a companion, who matches now: id, full_name, email and mobile
     */
    public function matching(Event $event, ?array $conditions): array
    {
        [$matching, $parameters] = null === $conditions ? ['TRUE', []] : self::where($conditions);

        return $this->connection->fetchAllAssociative(
            <<<'SQL'
                SELECT g.id, g.full_name, g.email, g.mobile FROM guests g
                WHERE g.event_id = :event
                  AND g.host_id IS NULL
                  AND g.removed_at IS NULL
                  AND
                SQL . ' ' . $matching,
            [...$parameters, 'event' => $event->getId()->toRfc4122()],
        );
    }

    /** @param list<string> $groupIds each a live group of this event: none deleted, none another event's */
    public function groupsLiveIn(Event $event, array $groupIds): bool
    {
        if (!Iter\all($groupIds, Uuid::isValid(...))) {
            return false;
        }

        $found = Vec\map(
            Vec\filter($this->guestGroupRepository->findEverIn($event, Vec\unique($groupIds)), static fn (GuestGroup $group): bool => !$group->isDeleted()),
            static fn (GuestGroup $group): string => $group->getId()->toRfc4122(),
        );

        return Iter\all($groupIds, static fn (string $id): bool => Iter\contains($found, Uuid::fromString($id)->toRfc4122()));
    }

    /** @return list<Condition> */
    public function read(Event $event, mixed $raw): array
    {
        $shape = Type\vec(Type\dict(Type\string(), Type\mixed()));

        if (!$shape->matches($raw ?? [])) {
            throw ApiException::validation([['propertyPath' => 'conditions', 'message' => 'validation.audience_conditions_list', 'code' => ErrorCode::ValidationFailed->value]]);
        }

        $listed = $shape->coerce($raw ?? []);
        $conditions = [];

        foreach ($listed as $index => $condition) {
            $typed = $condition['type'] ?? null;
            $type = Type\string()->matches($typed) ? GuestConditionType::tryFrom($typed) : null;

            if (null === $type) {
                throw ApiException::validation([self::violation($index, 'validation.audience_condition_unknown', Type\string()->matches($typed) ? $typed : '?')]);
            }

            if (GuestConditionType::InGroup !== $type) {
                $conditions[] = ['type' => $type->value];

                continue;
            }

            $groupId = $condition['groupId'] ?? null;

            if (null !== $groupId && (!Type\string()->matches($groupId) || !Uuid::isValid($groupId) || [] === $this->guestGroupRepository->findEverIn($event, [$groupId]))) {
                throw ApiException::validation([self::violation($index, 'validation.audience_group_unknown')]);
            }

            $conditions[] = ['type' => $type->value, 'groupId' => null === $groupId ? null : Uuid::fromString($groupId)->toRfc4122()];
        }

        return $conditions;
    }

    /**
     * @param list<Condition> $conditions
     *
     * @return array{string, array<string, string>} the clause on `guests g`: none matches nobody, never everybody
     */
    public static function where(array $conditions): array
    {
        $clauses = [];
        $parameters = [];

        foreach ($conditions as $index => $condition) {
            $groupId = $condition['groupId'] ?? null;
            $sql = GuestConditionType::from($condition['type'])->sql(null !== $groupId);

            if (null !== $groupId) {
                $sql = Str\replace($sql, ':group', ':group' . $index);
                $parameters['group' . $index] = $groupId;
            }

            $clauses[] = '(' . $sql . ')';
        }

        return [[] === $clauses ? 'FALSE' : Str\join($clauses, ' AND '), $parameters];
    }

    /** @param list<Condition> $conditions */
    public function shown(Event $event, array $conditions): array
    {
        return Iter\first($this->shownEach($event, [$conditions])) ?? [];
    }

    /**
     * @param list<list<Condition>> $lists
     *
     * @return list<list<array<string, mixed>>> each group by its name now, and whether it was deleted, in one lookup
     */
    public function shownEach(Event $event, array $lists): array
    {
        $groups = Dict\from_entries(Vec\map(
            $this->guestGroupRepository->findEverIn($event, Vec\unique(Vec\filter_nulls(Vec\map(Vec\flatten($lists), static fn (array $condition): ?string => $condition['groupId'] ?? null)))),
            static fn (GuestGroup $group): array => [$group->getId()->toRfc4122(), $group],
        ));

        return Vec\map($lists, static fn (array $conditions): array => Vec\map($conditions, static function (array $condition) use ($groups): array {
            if (GuestConditionType::InGroup->value !== $condition['type']) {
                return ['type' => $condition['type']];
            }

            $group = $groups[$condition['groupId'] ?? ''] ?? null;

            return [
                'type' => $condition['type'],
                'groupId' => $condition['groupId'] ?? null,
                'group' => null === $group ? null : ['name' => $group->getName(), 'deleted' => $group->isDeleted()],
            ];
        }));
    }

    /** @return array{propertyPath: string, message: string, code: string, parameters: array<string, string>} */
    private static function violation(int $index, string $key, string $condition = ''): array
    {
        return ['propertyPath' => Str\format('conditions[%d]', $index), 'message' => $key, 'code' => ErrorCode::ValidationFailed->value, 'parameters' => ['{condition}' => $condition]];
    }
}

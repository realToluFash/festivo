<?php

declare(strict_types=1);

namespace App\Repository;

use App\Entity\Event;
use App\Entity\KitchenCopy;
use Doctrine\Bundle\DoctrineBundle\Repository\ServiceEntityRepository;
use Doctrine\DBAL\ArrayParameterType;
use Doctrine\Persistence\ManagerRegistry;
use Psl\Iter;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use Symfony\Component\Uid\Uuid;

/** @extends ServiceEntityRepository<KitchenCopy> */
final class KitchenCopyRepository extends ServiceEntityRepository
{
    private const string ON_THE_EVENT = 'EXISTS (SELECT 1 FROM guests WHERE guests.event_id = k.event_id AND guests.id::text = %s AND guests.erased_at IS NULL)';

    public function __construct(ManagerRegistry $registry)
    {
        parent::__construct($registry, KitchenCopy::class);
    }

    /** @return list<KitchenCopy> newest first */
    public function findForEvent(Event $event): array
    {
        return Type\vec(Type\instance_of(KitchenCopy::class))->coerce($this->createQueryBuilder('copy')
            ->andWhere('copy.event = :event')
            ->setParameter('event', $event->getId(), 'uuid')
            ->orderBy('copy.recordedAt', 'DESC')
            ->addOrderBy('copy.id', 'DESC')
            ->getQuery()
            ->getResult());
    }

    public function findLatestForEvent(Event $event): ?KitchenCopy
    {
        return $this->findOneBy(['event' => $event], ['recordedAt' => 'DESC', 'id' => 'DESC']);
    }

    public function findOneInEvent(Event $event, string $id): ?KitchenCopy
    {
        if (!Uuid::isValid($id)) {
            return null;
        }

        return $this->findOneBy(['event' => $event, 'id' => Uuid::fromString($id)]);
    }

    public function anyForEvent(Event $event): bool
    {
        return false !== $this->getEntityManager()->getConnection()->fetchOne('SELECT 1 FROM kitchen_copies WHERE event_id = :event LIMIT 1', ['event' => $event->getId()->toRfc4122()]);
    }

    /**
     * An erased guest, or a companion removed by editing their guest, leaves every copy of their event (GDPR Art. 17, 28(3)(g)): their rows go, a changes page's line for them becomes a count of one, and the counts stay as given.
     * Held against `keepOnlyThoseOnTheEvent()` so a copy recorded while they go is either seen here or prunes them itself (sc-157623).
     *
     * @param list<string> $guestIds
     */
    public function forget(Event $event, array $guestIds): void
    {
        if ([] === $guestIds) {
            return;
        }

        $this->hold($event);
        $this->keepOnly(
            '(%s) NOT IN (:ids)',
            'k.event_id = :event',
            ['event' => $event->getId()->toRfc4122(), 'ids' => $guestIds],
            ['ids' => ArrayParameterType::STRING],
        );
    }

    /** A copy just recorded, inside its transaction: anybody removed from its event since its sheet was read leaves it, as `forget()` would have taken them out a moment later (sc-157623). */
    public function keepOnlyThoseOnTheEvent(KitchenCopy $copy): void
    {
        $this->hold($copy->getEvent());
        $this->keepOnly(self::ON_THE_EVENT, 'k.id = :copy', ['copy' => $copy->getId()->toRfc4122()]);
    }

    /** @return int the copies that held somebody no longer on their event, now without them: removed by an API that did not yet forget them, such as one serving through a deploy's migrations (sc-157623) */
    public function forgetEveryoneGone(): int
    {
        return $this->keepOnly(self::ON_THE_EVENT, 'TRUE', []);
    }

    /** Serialises a removal's `forget()` with a copy's recording, per event, until each one's transaction ends. */
    private function hold(Event $event): void
    {
        $this->getEntityManager()->getConnection()->executeStatement('SELECT pg_advisory_xact_lock(hashtextextended(:key, 0))', ['key' => 'kitchen-copies:' . $event->getId()->toRfc4122()]);
    }

    /**
     * @param string                                   $stays  whether the guest id it is formatted with stays in the copy
     * @param string                                   $copies which of `kitchen_copies` to look at
     * @param array<string, mixed>                     $params
     * @param array<string, ArrayParameterType|string> $types
     *
     * @return int the copies changed
     */
    private function keepOnly(string $stays, string $copies, array $params, array $types = []): int
    {
        $connection = $this->getEntityManager()->getConnection();
        $person = Str\format($stays, "person ->> 'id'");
        $changed = [];

        foreach (['allergic', 'people'] as $rows) {
            $changed = [...$changed, ...$connection->fetchFirstColumn(Str\format(<<<'SQL'
                UPDATE kitchen_copies k
                   SET sheet = jsonb_set(k.sheet, ARRAY[:rows]::text[], COALESCE(
                           (SELECT jsonb_agg(person ORDER BY at)
                              FROM jsonb_array_elements(k.sheet -> :rows) WITH ORDINALITY AS rows (person, at)
                             WHERE %1$s),
                           '[]'::jsonb))
                 WHERE %2$s
                   AND jsonb_typeof(k.sheet -> :rows) = 'array'
                   AND EXISTS (SELECT 1 FROM jsonb_array_elements(k.sheet -> :rows) AS rows (person) WHERE NOT (%1$s))
                RETURNING k.id
                SQL, $person, $copies), [...$params, 'rows' => $rows], $types)];
        }

        $line = Str\format($stays, "line ->> 'guest'");

        $changed = [...$changed, ...$connection->fetchFirstColumn(Str\format(<<<'SQL'
            UPDATE kitchen_copies k
               SET sheet = jsonb_set(k.sheet, '{changes,lines}', COALESCE(
                       (SELECT jsonb_agg(CASE WHEN line ->> 'guest' IS NULL OR %1$s THEN line ELSE line || '{"guest": null, "who": null}'::jsonb END ORDER BY at)
                          FROM jsonb_array_elements(k.sheet #> '{changes,lines}') WITH ORDINALITY AS lines (line, at)),
                       '[]'::jsonb))
             WHERE %2$s
               AND jsonb_typeof(k.sheet #> '{changes,lines}') = 'array'
               AND EXISTS (SELECT 1 FROM jsonb_array_elements(k.sheet #> '{changes,lines}') AS lines (line) WHERE line ->> 'guest' IS NOT NULL AND NOT (%1$s))
            RETURNING k.id
            SQL, $line, $copies), $params, $types)];

        return Iter\count(Vec\unique($changed));
    }
}

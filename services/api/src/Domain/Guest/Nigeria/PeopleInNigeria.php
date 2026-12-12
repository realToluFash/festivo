<?php

declare(strict_types=1);

namespace App\Domain\Guest\Nigeria;

use Doctrine\DBAL\Connection;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use Psr\Log\LoggerInterface;
use Symfony\Component\Uid\Uuid;

final readonly class PeopleInNigeria
{
    public const int ALERT_AT = 150;

    public const string PREFIX = '+234';

    /** @var list<string> */
    private array $ownOrganisations;

    /** @param ?string $ownOrganisations SOIRELY_OWN_ORGANISATIONS: the ids of the staff and test organisations Soirely made itself, comma-separated */
    public function __construct(
        private Connection $connection,
        private LoggerInterface $logger,
        ?string $ownOrganisations,
    ) {
        $this->ownOrganisations = Vec\map(
            Vec\filter(Vec\map(Str\split($ownOrganisations ?? '', ','), Str\trim(...)), static fn (string $id): bool => '' !== $id),
            static fn (string $id): string => Uuid::fromString($id)->toRfc4122(),
        );
    }

    public static function isNigerian(?string $mobile): bool
    {
        return null !== $mobile && Str\starts_with($mobile, self::PREFIX);
    }

    public function count(): int
    {
        $count = Type\int()->coerce($this->connection->fetchOne(
            <<<'SQL'
                SELECT COUNT(DISTINCT g.mobile)
                FROM guests g
                JOIN events e ON e.id = g.event_id
                WHERE g.mobile LIKE :prefix
                  AND g.erased_at IS NULL
                  AND NOT (e.organisation_id = ANY (CAST(:own AS uuid[])))
                SQL,
            ['prefix' => self::PREFIX . '%', 'own' => '{' . Str\join($this->ownOrganisations, ',') . '}'],
        ));

        if ($count >= self::ALERT_AT) {
            $this->logger->critical(Str\format('People in Nigeria on guest lists are at %d; at 200 Soirely Ltd is of major importance to the NDPC (sc-127912).', $count), [
                'symptom' => 'people_in_nigeria',
                'count' => $count,
            ]);
        }

        return $count;
    }
}

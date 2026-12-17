<?php

declare(strict_types=1);

namespace App\Domain\Guest\Import;

use App\Entity\Event;
use App\Entity\GuestImport;
use App\Entity\User;
use App\Enum\ErrorCode;
use App\Http\Exception\ApiException;
use App\Http\IdempotencyKey;
use App\Repository\GuestImportRepository;
use Closure;
use DateTimeImmutable;
use Doctrine\DBAL\Connection;
use Doctrine\ORM\EntityManagerInterface;
use Psl\Str;
use Psr\Clock\ClockInterface;
use Symfony\Component\HttpFoundation\Request;

/** An import by its Idempotency-Key (sc-127254): one that created its guests answers the same key again as it did, for 24 hours, and creates nothing. A refused import keeps nothing, so the same key is checked afresh. After the 24 hours its run stays, without its key (sc-3783). */
final readonly class GuestImports
{
    public function __construct(
        private GuestImportRepository $guestImportRepository,
        private EntityManagerInterface $entityManager,
        private Connection $connection,
        private ClockInterface $clock,
    ) {
    }

    public function sent(Request $request): IdempotencyKey
    {
        return IdempotencyKey::sent($request, GuestImport::KEY_MAXIMUM, 'guest_import.idempotency_key_required');
    }

    /**
     * @param Closure(): array{created: list<string>, updated: int} $import
     *
     * @return array{created: list<string>, updated: int}
     */
    public function once(Event $event, User $by, IdempotencyKey $sent, Closure $import): array
    {
        $hold = self::holdFor($event, $by, $sent->key);

        if (true !== $this->connection->fetchOne('SELECT pg_try_advisory_lock(hashtextextended(:hold, 0))', ['hold' => $hold])) {
            throw new ApiException(ErrorCode::Conflict, 'guest_import.idempotency_key_in_use');
        }

        try {
            $earlier = $this->guestImportRepository->findWith($event, $by, $sent->key);

            if (null !== $earlier && $earlier->getImportedAt() < $this->since()) {
                $earlier->setIdempotencyKey(null);
                $earlier->setFingerprint(null);
                $this->entityManager->flush();
                $earlier = null;
            }

            if (null === $earlier) {
                return $import();
            }

            if ($earlier->getFingerprint() !== $sent->fingerprint) {
                throw new ApiException(ErrorCode::IdempotencyKeyReused, 'guest_import.idempotency_key_reused');
            }

            return $earlier->answer();
        } finally {
            $this->connection->executeStatement('SELECT pg_advisory_unlock(hashtextextended(:hold, 0))', ['hold' => $hold]);
        }
    }

    public static function holdFor(Event $event, User $by, string $key): string
    {
        return 'guest-import:' . $event->getId()->toRfc4122() . ':' . $by->getId()->toRfc4122() . ':' . $key;
    }

    /**
     * The run, listed in Imports so far (sc-3783), and its key for the retry.
     *
     * @param array{read: int, fixed: int, leftOut: int} $counts
     * @param array{created: list<string>, updated: int} $done
     */
    public function keep(Event $event, User $by, IdempotencyKey $sent, ?string $file, array $counts, array $done): void
    {
        $this->entityManager->persist(new GuestImport($event, $by, $sent->key, $sent->fingerprint, $this->clock->now(), $file, $counts, $done['created'], $done['updated']));
    }

    /** The key alone goes: the run stays listed for the life of its event. */
    public function prune(): int
    {
        return (int) $this->connection->executeStatement('UPDATE guest_imports SET idempotency_key = NULL, fingerprint = NULL WHERE imported_at < :since AND idempotency_key IS NOT NULL', ['since' => $this->since()->format('Y-m-d H:i:s')]);
    }

    public function countPrunable(): int
    {
        return (int) $this->connection->fetchOne('SELECT COUNT(*) FROM guest_imports WHERE imported_at < :since AND idempotency_key IS NOT NULL', ['since' => $this->since()->format('Y-m-d H:i:s')]);
    }

    private function since(): DateTimeImmutable
    {
        return $this->clock->now()->modify(Str\format('-%d hours', GuestImport::KEPT_HOURS));
    }
}

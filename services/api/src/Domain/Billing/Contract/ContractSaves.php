<?php

declare(strict_types=1);

namespace App\Domain\Billing\Contract;

use App\Entity\Contract;
use App\Entity\Organisation;
use App\Entity\User;
use App\Enum\ErrorCode;
use App\Http\Exception\ApiException;
use App\Http\IdempotencyKey;
use App\Repository\ContractRepository;
use Closure;
use Doctrine\DBAL\Connection;
use Psl\Str;
use Psr\Clock\ClockInterface;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;

/** A contract save by its Idempotency-Key (sc-121133): a save that finished answers the same key again as it did, for 24 hours, and issues no second invoice. */
final readonly class ContractSaves
{
    public const int KEPT_HOURS = 24;

    public function __construct(
        private ContractRepository $contractRepository,
        private Connection $connection,
        private ClockInterface $clock,
    ) {
    }

    public function sent(Request $request): IdempotencyKey
    {
        return IdempotencyKey::sent($request, Contract::SAVE_KEY_MAXIMUM, 'contract.idempotency_key_required');
    }

    /**
     * Only a save that finished is kept, so after a failure the same key saves anew.
     *
     * @param Closure(): Contract $save
     */
    public function once(Organisation $organisation, User $staff, IdempotencyKey $sent, Closure $save): JsonResponse
    {
        $hold = 'contract-save:' . $staff->getId()->toRfc4122() . ':' . $sent->key;

        if (true !== $this->connection->fetchOne('SELECT pg_try_advisory_lock(hashtextextended(:hold, 0))', ['hold' => $hold])) {
            throw new ApiException(ErrorCode::Conflict, 'contract.idempotency_key_in_use');
        }

        try {
            $earlier = $this->contractRepository->findSavedWith($staff->getId(), $sent->key, $this->clock->now()->modify(Str\format('-%d hours', self::KEPT_HOURS)));

            if (null !== $earlier && $earlier->getSaveFingerprint() !== $sent->fingerprint) {
                throw new ApiException(ErrorCode::IdempotencyKeyReused, 'contract.idempotency_key_reused');
            }

            if (null !== $earlier) {
                return self::answer($earlier);
            }

            return $this->forOrganisation($organisation, $save);
        } finally {
            $this->connection->executeStatement('SELECT pg_advisory_unlock(hashtextextended(:hold, 0))', ['hold' => $hold]);
        }
    }

    /** @param Closure(): Contract $save */
    private function forOrganisation(Organisation $organisation, Closure $save): JsonResponse
    {
        $hold = 'contract-organisation:' . $organisation->getId()->toRfc4122();
        $this->connection->executeQuery('SELECT pg_advisory_lock(hashtextextended(:hold, 0))', ['hold' => $hold]);

        try {
            return self::answer($save());
        } finally {
            $this->connection->executeStatement('SELECT pg_advisory_unlock(hashtextextended(:hold, 0))', ['hold' => $hold]);
        }
    }

    private static function answer(Contract $contract): JsonResponse
    {
        return new JsonResponse(['id' => $contract->getId()->toRfc4122(), 'startsOn' => $contract->getStartsOn()->format('Y-m-d')], Response::HTTP_CREATED);
    }
}

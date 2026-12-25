<?php

declare(strict_types=1);

namespace App\Domain\User\AccountDeletion;

use App\Domain\User\Exception\AppleGrantNotRevoked;
use App\Domain\User\Interfaces\AppleGrantsInterface;
use App\Domain\User\TwoFactor\SecretBox;
use App\Entity\AccountDeletion;
use App\Enum\AppleRevocation;
use App\Repository\AccountDeletionRepository;
use DateInterval;
use DateTimeImmutable;
use Doctrine\DBAL\LockMode;
use Doctrine\ORM\EntityManagerInterface;
use Doctrine\Persistence\ManagerRegistry;
use Psr\Log\LoggerInterface;
use Symfony\Component\Clock\ClockInterface;
use Symfony\Component\Uid\Uuid;
use Throwable;

/** Tells Apple the account is going, again and again while Apple does not answer, and gives up in time for the removal to keep its day. */
final readonly class AppleRevoker
{
    private const string TRY_AGAIN_AFTER = 'PT1H';

    /** The last daily run that still finishes inside AccountDeletion::REMOVED_WITHIN. */
    private const string TRIED_FOR = 'P27D';

    public function __construct(
        private AccountDeletionRepository $accountDeletionRepository,
        private AppleGrantsInterface $appleGrants,
        private SecretBox $secretBox,
        private EntityManagerInterface $entityManager,
        private ManagerRegistry $managerRegistry,
        private LoggerInterface $logger,
        private ClockInterface $clock,
    ) {
    }

    /** @return int how many Apple revoked */
    public function retry(): int
    {
        $revoked = 0;

        foreach ($this->accountDeletionRepository->findIdsWaitingOnApple($this->clock->now()->sub(new DateInterval(self::TRY_AGAIN_AFTER))) as $id) {
            try {
                $revoked += AppleRevocation::Revoked === $this->revoke($id) ? 1 : 0;
            } catch (Throwable $e) {
                $this->logger->error('An Apple authorisation could not be tried; the next run tries again.', ['deletion' => $id->toRfc4122(), 'exception' => $e::class]);
            } finally {
                // A transaction that failed closed the manager, and every one after it would be refused.
                $this->entityManager->isOpen() ? $this->entityManager->clear() : $this->managerRegistry->resetManager();
            }
        }

        return $revoked;
    }

    /** Where it stands after one try; by hand once there is no time for another. */
    public function revoke(Uuid $id): ?AppleRevocation
    {
        return $this->entityManager->wrapInTransaction(function () use ($id): ?AppleRevocation {
            $deletion = $this->entityManager->find(AccountDeletion::class, $id, LockMode::PESSIMISTIC_WRITE);

            if (null === $deletion) {
                return null;
            }

            $this->entityManager->refresh($deletion, LockMode::PESSIMISTIC_WRITE);
            $token = $deletion->getAppleToken();
            $clientId = $deletion->getAppleClientId();

            if (AppleRevocation::Waiting !== $deletion->getApple() || null === $token || null === $clientId) {
                return $deletion->getApple();
            }

            $now = $this->clock->now();
            $deletion->setAppleTriedAt($now);

            try {
                $this->appleGrants->revoke($this->secretBox->open($token), $clientId);
                $deletion->setApple(AppleRevocation::Revoked);
            } catch (AppleGrantNotRevoked $refused) {
                $this->logger->warning('Apple did not revoke an authorisation: {reason}', ['reason' => $refused->getMessage(), 'deletion' => $id->toRfc4122()]);

                if (self::isOutOfTime($deletion, $now)) {
                    $deletion->setApple(AppleRevocation::ByHand);
                }
            }

            return $deletion->getApple();
        });
    }

    private static function isOutOfTime(AccountDeletion $deletion, DateTimeImmutable $now): bool
    {
        return $deletion->getAcceptedAt()->add(new DateInterval(self::TRIED_FOR)) <= $now;
    }
}

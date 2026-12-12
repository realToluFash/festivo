<?php

declare(strict_types=1);

namespace App\Domain\User\Command;

use App\Audit\Auditor;
use App\Entity\SupportGrant;
use App\Enum\Actor;
use App\Enum\SupportPermission;
use App\Repository\SupportGrantRepository;
use App\Repository\UserRepository;
use Doctrine\ORM\EntityManagerInterface;
use Psl\Str;
use Psl\Vec;
use Psr\Log\LoggerInterface;
use Symfony\Component\Console\Attribute\Argument;
use Symfony\Component\Console\Attribute\AsCommand;
use Symfony\Component\Console\Attribute\Option;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Style\SymfonyStyle;
use Symfony\Component\Uid\Uuid;

/** Only from the server's console: no route grants staff permissions, so a customer's account can never give itself one (epic 39). */
#[AsCommand(name: 'app:support:grant', description: 'Let a Soirely account act for customers as staff in one kind of action, or with --revoke stop it')]
final readonly class SupportGrantCommand
{
    public const string CHANGED = 'support.permission_changed';

    public const string SUBJECT = 'User';

    public function __construct(
        private UserRepository $userRepository,
        private SupportGrantRepository $supportGrantRepository,
        private EntityManagerInterface $entityManager,
        private Auditor $auditor,
        private LoggerInterface $logger,
    ) {
    }

    public function __invoke(
        SymfonyStyle $io,
        #[Argument(description: 'The staff account\'s email address')]
        string $email,
        #[Argument(description: 'The kind of action, such as billing')]
        string $permission,
        #[Option(description: 'Take the permission away instead')]
        bool $revoke = false,
    ): int {
        $kind = SupportPermission::tryFrom($permission);

        if (null === $kind) {
            $io->error(Str\format('Name one of: %s.', Str\join(Vec\map(SupportPermission::cases(), static fn (SupportPermission $one): string => $one->value), ', ')));

            return Command::INVALID;
        }

        $user = $this->userRepository->findOneByPrimaryEmailAddress($email);

        if (null === $user) {
            $io->error('No account has that email address.');

            return Command::FAILURE;
        }

        $grant = $this->supportGrantRepository->findOneOf($user, $kind);

        if ($revoke && null !== $grant) {
            $this->entityManager->remove($grant);
            $this->audit($user->getId(), $kind, true);
        } elseif (!$revoke && null === $grant) {
            $this->entityManager->persist(new SupportGrant($user, $kind));
            $this->audit($user->getId(), $kind, false);
        }

        $this->logger->notice(Str\format('Support: %s %s the %s permission.', $user->getId()->toRfc4122(), $revoke ? 'no longer holds' : 'holds', $kind->value));
        $io->success(Str\format('%s %s %s.', $email, $revoke ? 'no longer holds' : 'holds', $kind->value));

        return Command::SUCCESS;
    }

    private function audit(Uuid $userId, SupportPermission $kind, bool $wasHeld): void
    {
        $this->auditor->record(self::CHANGED, self::SUBJECT, $userId, Actor::System, null, 'console', [$kind->value => [$wasHeld, !$wasHeld]]);
        $this->entityManager->flush();
    }
}

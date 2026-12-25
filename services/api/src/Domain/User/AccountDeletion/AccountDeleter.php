<?php

declare(strict_types=1);

namespace App\Domain\User\AccountDeletion;

use App\Audit\Auditor;
use App\Deletion\DeletionRecorder;
use App\Domain\Organisation\Members\MemberActions;
use App\Domain\User\Mail\UserMailer;
use App\Domain\User\Model\AccountDeletionAccepted;
use App\Domain\User\SignInMethods\RecentProof;
use App\Domain\User\TokenIssuer;
use App\Entity\AccountDeletion;
use App\Entity\EmailAddress;
use App\Entity\Membership;
use App\Entity\PhoneNumber;
use App\Entity\User;
use App\Enum\Actor;
use App\Enum\AppleRevocation;
use App\Enum\ErrorCode;
use App\Enum\IdentityProvider;
use App\Enum\MembershipStatus;
use App\Enum\NotificationAudienceKind;
use App\Enum\NotificationDeliveryStatus;
use App\Enum\RecordedDeletionKind;
use App\Enum\ScheduledNotificationStatus;
use App\Http\AfterResponse;
use App\Http\Exception\ApiException;
use App\Repository\AccountDeletionRepository;
use App\Repository\MembershipRepository;
use App\Repository\ProviderIdentityRepository;
use DateTimeImmutable;
use Doctrine\DBAL\ArrayParameterType;
use Doctrine\DBAL\LockMode;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\EntityManagerInterface;
use Psl\Str;
use Psl\Vec;
use SensitiveParameter;
use Symfony\Component\Clock\ClockInterface;
use Symfony\Contracts\EventDispatcher\EventDispatcherInterface;

/** The moment a deletion is accepted: access ends everywhere at once, and nothing can undo it (sc-206806). */
final readonly class AccountDeleter
{
    public const string ACCEPTED = 'account.deletion_accepted';

    private const array ENDS_NOW = [
        'calendar_feeds', 'push_targets', 'password_reset_tokens', 'password_set_codes', 'two_factor_challenges', 'two_factor_recoveries',
        'passkey_challenges', 'organisation_sso_handoffs', 'sign_in_proofs', 'apple_authorisations', 'event_people',
    ];

    public function __construct(
        private RecentProof $recentProof,
        private SoleOwnerships $soleOwnerships,
        private AppleConfirmation $appleConfirmation,
        private AppleRevoker $appleRevoker,
        private MemberActions $memberActions,
        private TokenIssuer $tokenIssuer,
        private AccountDeletionRepository $accountDeletionRepository,
        private MembershipRepository $membershipRepository,
        private ProviderIdentityRepository $providerIdentityRepository,
        private DeletionRecorder $deletionRecorder,
        private Auditor $auditor,
        private AfterResponse $afterResponse,
        private EventDispatcherInterface $eventDispatcher,
        private EntityManagerInterface $entityManager,
        private ClockInterface $clock,
    ) {
    }

    /** Asked again it answers with the request already accepted, its day unmoved. `$withoutApple` is somebody who cannot use the Apple Account any more. */
    public function accept(User $user, #[SensitiveParameter] ?string $proof, bool $withoutApple): AccountDeletion
    {
        [$deletion, $new] = $this->entityManager->wrapInTransaction(function () use ($user, $proof, $withoutApple): array {
            $this->entityManager->refresh($user, LockMode::PESSIMISTIC_WRITE);
            $accepted = $this->accountDeletionRepository->findOneFor($user);

            if (null !== $accepted) {
                return [$accepted, false];
            }

            $this->recentProof->require($user, $proof);
            $this->holdOrganisations($user);
            $this->refuseLeavingNobody($user);
            $now = $this->clock->now();
            $deletion = new AccountDeletion($user, $now, null === $proof ? null : TokenIssuer::hash($proof));
            $this->takeApple($user, $deletion, $withoutApple);
            $user->setDeletionAcceptedAt($now);
            $this->entityManager->persist($deletion);
            $this->auditor->record(self::ACCEPTED, 'User', $user->getId(), Actor::User, $user->getId(), $user->getName());
            $this->leaveEverywhere($user);
            $this->eventDispatcher->dispatch(new AccountDeletionAccepted($user));
            $this->entityManager->flush();
            $this->close($user, $now);
            $this->deletionRecorder->deleted(RecordedDeletionKind::AccountClosing, [$user->getId()], $now, $user->getId());

            return [$deletion, true];
        });

        if ($new && AppleRevocation::Waiting === $deletion->getApple()) {
            $id = $deletion->getId();
            $this->afterResponse->defer(fn (): ?AppleRevocation => $this->appleRevoker->revoke($id));
        }

        return $deletion;
    }

    /** Replayed on a database restored from a backup taken before it: closed again from the same moment, and nobody is told (sc-156088). */
    public function closeAgain(User $user, DateTimeImmutable $acceptedAt): void
    {
        $linked = null !== $this->providerIdentityRepository->findOneBy(['user' => $user, 'provider' => IdentityProvider::Apple]);
        $deletion = new AccountDeletion($user, $acceptedAt, null);
        $deletion->setApple($linked ? AppleRevocation::ByHand : AppleRevocation::NotLinked);
        $user->setDeletionAcceptedAt($acceptedAt);
        $this->entityManager->persist($deletion);
        $this->leaveEverywhere($user, quietly: true);
        $this->eventDispatcher->dispatch(new AccountDeletionAccepted($user));
        $this->entityManager->flush();
        $this->close($user, $acceptedAt);
    }

    private function holdOrganisations(User $user): void
    {
        $this->entityManager->getConnection()->executeQuery(
            'SELECT o.id FROM organisations o WHERE o.id IN (SELECT m.organisation_id FROM memberships m WHERE m.user_id = :user) ORDER BY o.id FOR NO KEY UPDATE',
            ['user' => $user->getId()->toRfc4122()],
        );
    }

    private function refuseLeavingNobody(User $user): void
    {
        $organisations = $this->soleOwnerships->described($user);

        if ([] !== $organisations) {
            throw new ApiException(ErrorCode::OwnershipFirst, 'account.ownership_first', members: ['organisations' => $organisations]);
        }
    }

    private function takeApple(User $user, AccountDeletion $deletion, bool $withoutApple): void
    {
        if (null === $this->providerIdentityRepository->findOneBy(['user' => $user, 'provider' => IdentityProvider::Apple])) {
            return;
        }

        $held = $this->appleConfirmation->held($user);

        if (null !== $held) {
            $deletion->setApple(AppleRevocation::Waiting, $held->getClientId(), $held->getToken());

            return;
        }

        if (!$withoutApple) {
            throw new ApiException(ErrorCode::AppleConfirmationRequired, 'account.apple_confirmation_required');
        }

        $deletion->setApple(AppleRevocation::ByHand);
    }

    /** A deleted organisation too: one support restores must not bring this person back into it. */
    private function leaveEverywhere(User $user, bool $quietly = false): void
    {
        $filters = $this->entityManager->getFilters();
        $wasOn = $filters->isEnabled('soft_delete');

        if ($wasOn) {
            $filters->disable('soft_delete');
        }

        try {
            foreach (Vec\filter($this->membershipRepository->findAllFor($user), static fn (Membership $membership): bool => MembershipStatus::LeftOrRemoved !== $membership->getStatus()) as $membership) {
                $this->memberActions->leaveForGood($membership, $user, $quietly);
            }
        } finally {
            if ($wasOn) {
                $filters->enable('soft_delete');
            }
        }
    }

    private function close(User $user, DateTimeImmutable $now): void
    {
        $connection = $this->entityManager->getConnection();
        $id = $user->getId()->toRfc4122();
        $this->tokenIssuer->revokeAllFor($user);

        foreach (self::ENDS_NOW as $table) {
            $connection->executeStatement(Str\format('DELETE FROM %s WHERE user_id = :user', $table), ['user' => $id]);
        }

        $emails = Vec\map($user->getEmailAddresses(), static fn (EmailAddress $email): string => $email->getAddress());
        $numbers = Vec\filter_nulls(Vec\map($user->getPhoneNumbers(), static fn (PhoneNumber $phone): ?string => $phone->getNumber()));
        $verified = [
            ...Vec\map(Vec\filter($user->getEmailAddresses(), static fn (EmailAddress $email): bool => $email->isVerified()), static fn (EmailAddress $email): string => $email->getAddress()),
            ...Vec\filter_nulls(Vec\map(Vec\filter($user->getPhoneNumbers(), static fn (PhoneNumber $phone): bool => $phone->isVerified()), static fn (PhoneNumber $phone): ?string => $phone->getNumber())),
        ];
        $connection->executeStatement('UPDATE staff_members SET account_id = NULLIF(account_id, :user), member_id = NULLIF(member_id, :user) WHERE account_id = :user OR member_id = :user', ['user' => $id]);
        $connection->executeStatement('DELETE FROM event_people WHERE address IN (:contacts)', ['contacts' => $verified], ['contacts' => ArrayParameterType::STRING]);
        $connection->executeStatement('DELETE FROM phone_sign_ins WHERE number IN (:numbers)', ['numbers' => $numbers], ['numbers' => ArrayParameterType::STRING]);
        $this->cancelWaiting($id, $emails, $numbers, $now);
    }

    /**
     * @param list<string> $emails
     * @param list<string> $numbers
     */
    private function cancelWaiting(string $id, array $emails, array $numbers, DateTimeImmutable $now): void
    {
        $connection = $this->entityManager->getConnection();
        $recipients = [$id, ...Vec\map($emails, static fn (string $email): string => UserMailer::person($email)->toRfc4122())];
        $connection->executeStatement(
            <<<'SQL'
                UPDATE scheduled_notifications
                SET    status = :cancelled, finished_at = :now, claimed_until = NULL, held = NULL
                WHERE  status = :pending
                  AND  audience->>'kind' IN (:kinds)
                  AND  jsonb_array_length(audience->'only') = 1
                  AND  audience->'only'->>0 IN (:recipients)
                SQL,
            [
                'cancelled' => ScheduledNotificationStatus::Cancelled->value,
                'pending' => ScheduledNotificationStatus::Pending->value,
                'kinds' => [NotificationAudienceKind::Member->value, NotificationAudienceKind::Person->value],
                'recipients' => $recipients,
                'now' => $now,
            ],
            ['kinds' => ArrayParameterType::STRING, 'recipients' => ArrayParameterType::STRING, 'now' => Types::DATETIME_IMMUTABLE],
        );
        $connection->executeStatement(
            <<<'SQL'
                UPDATE notification_deliveries
                SET    status = :cancelled, finished_at = :now, claimed_until = NULL, held = NULL
                WHERE  status = :pending
                  AND  recipient_kind <> :guest
                  AND  (recipient_id IN (:recipients) OR address IN (:addresses))
                SQL,
            [
                'cancelled' => NotificationDeliveryStatus::Cancelled->value,
                'pending' => NotificationDeliveryStatus::Pending->value,
                'guest' => NotificationAudienceKind::Guest->value,
                'recipients' => $recipients,
                'addresses' => [...$emails, ...$numbers],
                'now' => $now,
            ],
            ['recipients' => ArrayParameterType::STRING, 'addresses' => ArrayParameterType::STRING, 'now' => Types::DATETIME_IMMUTABLE],
        );
    }
}

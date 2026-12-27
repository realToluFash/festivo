<?php

declare(strict_types=1);

namespace App\Domain\Organisation\Deletion;

use App\Audit\Auditor;
use App\Deletion\DeletionRecorder;
use App\Deletion\RestoreWindow;
use App\Deletion\TypedName;
use App\Domain\Organisation\Members\OwnerCheck;
use App\Entity\Membership;
use App\Entity\Organisation;
use App\Entity\User;
use App\Enum\Actor;
use App\Enum\RecordedDeletionKind;
use App\Http\Exception\ApiException;
use App\Repository\MembershipRepository;
use DateTimeImmutable;
use Doctrine\ORM\EntityManagerInterface;
use Psl\Vec;
use Psr\Clock\ClockInterface;
use Symfony\Contracts\Translation\TranslatorInterface;

/** An owner deletes the organisation for everybody at once (sc-68), or Soirely closes it (sc-156089); support can restore it until the window closes. */
final readonly class OrganisationDeleter
{
    public const string DELETED = 'organisation.deleted';

    public function __construct(
        private MembershipRepository $membershipRepository,
        private OwnerCheck $ownerCheck,
        private EntityManagerInterface $entityManager,
        private Auditor $auditor,
        private OrganisationDeletionMailer $organisationDeletionMailer,
        private TranslatorInterface $translator,
        private ClockInterface $clock,
        private DeletionRecorder $deletionRecorder,
    ) {
    }

    public function delete(Organisation $organisation, User $by, string $typedName, ?string $asked = null): DateTimeImmutable
    {
        $this->ownerCheck->require($organisation, $by, 'organisation.owner_required');

        if (!TypedName::matches($typedName, $organisation->getName())) {
            throw ApiException::validation([[
                'propertyPath' => 'name',
                'message' => $this->translator->trans('organisation.delete_name_mismatch', ['{name}' => $organisation->getName()]),
                'code' => 'organisation_name_mismatch',
            ]]);
        }

        return $this->remove($organisation, $by, Actor::User, $by->getName(), [], $asked);
    }

    /** Through OrganisationCloser only, which holds what a closure is refused for. */
    public function close(Organisation $organisation, string $agent, string $reason, bool $duringEvent): DateTimeImmutable
    {
        return $this->remove($organisation, null, Actor::Agent, $agent, [
            'reason' => [null, $reason],
            ...($duringEvent ? ['duringEvent' => [null, true]] : []),
        ]);
    }

    /** @param array<string, array{0: mixed, 1: mixed}> $recorded what the audit entry holds beside the time */
    private function remove(Organisation $organisation, ?User $by, Actor $actor, ?string $actorLabel, array $recorded, ?string $asked = null): DateTimeImmutable
    {
        $members = Vec\map($this->membershipRepository->findActiveIn($organisation), static fn (Membership $membership): User => $membership->getUser());
        $at = RestoreWindow::toTheSecond($this->clock->now());

        $this->entityManager->wrapInTransaction(function () use ($organisation, $by, $actor, $actorLabel, $recorded, $members, $at, $asked): void {
            $organisation->setDeletedAt($at);
            $organisation->setDeletedBy($by?->getId());
            $this->auditor->record(self::DELETED, 'Organisation', $organisation->getId(), $actor, $by?->getId(), $actorLabel, [
                'deletedAt' => [null, $at->format(\DATE_ATOM)],
                ...$recorded,
            ]);
            $this->deletionRecorder->deleted(RecordedDeletionKind::Organisation, [$organisation->getId()], $at, $by?->getId());
            $this->entityManager->flush();
            $this->organisationDeletionMailer->sendDeleted($organisation, $by, $members, $at, $asked);
        });

        return $at;
    }
}

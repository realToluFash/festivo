<?php

declare(strict_types=1);

namespace App\Domain\Organisation\Members;

use App\Audit\Auditor;
use App\Domain\Billing\Interfaces\HardLimitsInterface;
use App\Domain\Organisation\DomainJoining\DomainSuspender;
use App\Domain\Organisation\DomainJoining\JoinOfferFinder;
use App\Domain\Organisation\Handover\HandoverMailer;
use App\Domain\Organisation\Handover\WorkHandover;
use App\Domain\Organisation\OwnerClaims\OwnerClaimHandler;
use App\Domain\Organisation\Roles\RoleAssignment;
use App\Domain\Organisation\Roles\RoleManager;
use App\Domain\User\SignInMethods\RecentProof;
use App\Entity\Event;
use App\Entity\Membership;
use App\Entity\Organisation;
use App\Entity\Role;
use App\Entity\User;
use App\Enum\Actor;
use App\Enum\ErrorCode;
use App\Enum\MembershipChannel;
use App\Enum\MembershipStatus;
use App\Enum\Suspension;
use App\Http\Exception\ApiException;
use App\Repository\MembershipRepository;
use Doctrine\DBAL\LockMode;
use Doctrine\ORM\EntityManagerInterface;
use Psl\Vec;
use Psr\Clock\ClockInterface;
use SensitiveParameter;
use Symfony\Component\Uid\Uuid;
use Symfony\Contracts\Translation\TranslatorInterface;

/** Settings > Members and General (sc-68): a role changed, a member suspended, restored or removed, a member leaving. Each is audited. */
final readonly class MemberActions
{
    public const string ROLE_CHANGED = 'membership.role_changed';
    public const string REMOVED = 'membership.removed';
    public const string LEFT = 'membership.left';

    public function __construct(
        private MembershipRepository $membershipRepository,
        private MembershipMachine $membershipMachine,
        private RoleAssignment $roleAssignment,
        private RoleManager $roleManager,
        private Auditor $auditor,
        private EntityManagerInterface $entityManager,
        private TranslatorInterface $translator,
        private DomainSuspender $domainSuspender,
        private ClockInterface $clock,
        private OwnerClaimHandler $ownerClaimHandler,
        private HardLimitsInterface $hardLimits,
        private MemberAccessMailer $memberAccessMailer,
        private RecentProof $recentProof,
        private WorkHandover $workHandover,
        private HandoverMailer $handoverMailer,
    ) {
    }

    /** Somebody else's membership here that has begun and not ended. */
    public function find(Organisation $organisation, string $membershipId, User $by): Membership
    {
        $membership = $this->current($organisation, $membershipId);

        if ($this->isOwn($membership, $by)) {
            throw new ApiException(ErrorCode::Conflict, $this->translator->trans('members.own_membership'));
        }

        return $membership;
    }

    /** Access pauses until somebody restores it, and everything else is kept: the row, its role, its events and its history. Never yourself, never an Owner. */
    public function suspend(Organisation $organisation, string $membershipId, User $by): void
    {
        $membership = $this->current($organisation, $membershipId);

        if ($this->isOwn($membership, $by)) {
            throw ApiException::forbidden($this->translator->trans('members.suspend_self'));
        }

        $this->underLock($membership, function () use ($membership, $by): void {
            if ($membership->getRole()->isOwner()) {
                throw ApiException::forbidden($this->translator->trans('members.suspend_owner'));
            }

            if (MembershipStatus::Active !== $membership->getStatus()) {
                throw ApiException::conflict($this->translator->trans('members.not_active'));
            }

            $this->roleManager->mayGrant($membership->getOrganisation(), $by, $membership->getRole());
            $this->membershipMachine->move($membership, MembershipStatus::Suspended, MembershipChannel::Settings, $by, why: Suspension::Manual);
            $this->record(MemberSuspension::SUSPENDED, $membership, $by, [
                'status' => [MembershipStatus::Active->value, MembershipStatus::Suspended->value],
                'suspension' => [null, Suspension::Manual->value],
            ]);
            $this->entityManager->flush();
            $this->memberAccessMailer->sendSuspended($membership, $this->clock->now());
        });
    }

    /** Nobody moves a member out of a role they could not grant, or into one: only an owner touches an owner, and makes one only with a recent proof (sc-18930). A suspended member keeps the role restore brings back (sc-9549). */
    public function changeRole(Membership $membership, Role $role, User $by, #[SensitiveParameter] ?string $proof = null): void
    {
        $this->underLock($membership, function () use ($membership, $role, $by, $proof): void {
            $before = $membership->getRole();
            $this->roleManager->mayGrant($membership->getOrganisation(), $by, $before);
            $this->roleManager->mayGrant($membership->getOrganisation(), $by, $role);

            if (MembershipStatus::Active !== $membership->getStatus()) {
                throw ApiException::conflict($this->translator->trans('members.role_not_active'));
            }

            if ($before->getId()->equals($role->getId())) {
                return;
            }

            if ($role->isOwner()) {
                $this->recentProof->require($by, $proof);
            }

            $this->roleAssignment->assign($membership, $role);
            $this->record(self::ROLE_CHANGED, $membership, $by, ['roleId' => [$before->getId()->toRfc4122(), $role->getId()->toRfc4122()]]);
            $this->entityManager->flush();
        });
    }

    /** Their events stay with the organisation: only the membership ends, and its history is kept. The events they lead go to `$handTo`'s member, who is required while there are any (sc-614). */
    public function remove(Membership $membership, User $by, ?string $handTo = null): void
    {
        $this->underLock($membership, function () use ($membership, $by, $handTo): void {
            $removesAt = $membership->getRemovesAt();

            if (MembershipStatus::LeftOrRemoved === $membership->getStatus() || (null !== $removesAt && $removesAt <= $this->clock->now())) {
                throw ApiException::notFound('members.not_member');
            }

            $this->roleAssignment->release($membership);
            $this->roleManager->mayGrant($membership->getOrganisation(), $by, $membership->getRole());
            $handed = $this->handToOne($membership, $handTo, $by);
            $this->end($membership, self::REMOVED, $by);
            $this->tell($membership, $handed, $by);
        });
    }

    public function handOver(Membership $membership, User $by, ?string $handTo): void
    {
        $this->underLock($membership, function () use ($membership, $by, $handTo): void {
            if (MembershipStatus::Suspended !== $membership->getStatus()) {
                throw ApiException::conflict($this->translator->trans('members.not_suspended'));
            }

            $this->roleManager->mayGrant($membership->getOrganisation(), $by, $membership->getRole());
            $this->tell($membership, $this->handToOne($membership, $handTo, $by), $by);
        });
    }

    /** Back to active in the role they held, if a seat is free and, after an address went, it is back (sc-564); the only Owner by anyone with members.manage (sc-6640). */
    public function restore(Membership $membership, User $by): void
    {
        $suspension = null;

        $this->underLock($membership, function () use ($membership, $by, &$suspension): void {
            $suspension = $membership->getSuspension();
            $removesAt = $membership->getRemovesAt();

            if (MembershipStatus::Suspended !== $membership->getStatus() || null === $suspension || (null !== $removesAt && $removesAt <= $this->clock->now())) {
                throw new ApiException(ErrorCode::Conflict, $this->translator->trans('members.not_suspended'));
            }

            if (!$this->roleAssignment->isLastOwner($membership)) {
                $this->roleManager->mayGrant($membership->getOrganisation(), $by, $membership->getRole());
            }

            $domain = $membership->getDomain();

            if ($suspension->needsTheAddress() && JoinOfferFinder::domainFor($membership->getUser()) !== $domain) {
                throw new ApiException(ErrorCode::RestoreNeedsAddress, $this->translator->trans('members.restore_needs_address', [
                    '{name}' => $membership->getUser()->getName(),
                    '{domain}' => $domain ?? '',
                ]));
            }

            $this->hardLimits->requireSeatToRestore($membership->getOrganisation());
            $this->membershipMachine->move($membership, MembershipStatus::Active, MembershipChannel::Settings, $by);
            $this->record(MemberSuspension::RESTORED, $membership, $by, [
                'status' => [MembershipStatus::Suspended->value, MembershipStatus::Active->value],
                'suspension' => [$suspension->value, null],
            ]);

            if ($membership->getRole()->isOwner()) {
                $this->ownerClaimHandler->ownerBack($membership->getOrganisation(), $by);
            }

            $this->entityManager->flush();

            if (Suspension::Manual === $suspension) {
                $this->memberAccessMailer->sendRestored($membership, $this->clock->now());
            }
        });
    }

    public function leave(Organisation $organisation, User $user, ?string $handTo = null): void
    {
        $membership = $this->membershipRepository->findActive($user, $organisation->getId())
            ?? throw ApiException::notFound('access.not_found');

        $this->underLock($membership, function () use ($membership, $user, $handTo): void {
            $this->roleAssignment->release($membership);

            if (null === $handTo) {
                $this->handToOwnersAndEnd($membership, $user, false, false);

                return;
            }

            $events = $this->workHandover->heldBy($membership);

            if ([] !== $events) {
                $to = $this->workHandover->recipient($membership, $handTo);
                $this->workHandover->hand($membership, $events, [$to], $user);
                $this->entityManager->flush();
                $this->end($membership, self::LEFT, $user);
                $this->tell($membership, ['events' => $events, 'to' => $to], $user);

                return;
            }

            $this->end($membership, self::LEFT, $user);
        });
    }

    /** As the account goes (sc-206806), from whatever state, in the caller's transaction, which has seen another owner stay. `$quietly` tells nobody. */
    public function leaveForGood(Membership $membership, User $user, bool $quietly): void
    {
        if ($membership->isActive() && !$membership->getOrganisation()->isDeleted()) {
            $this->handToOwnersAndEnd($membership, $user, true, $quietly);

            return;
        }

        $this->end($membership, self::LEFT, $user);
    }

    /** Refused with nobody to take their events, unless the account itself is going. */
    private function handToOwnersAndEnd(Membership $membership, User $user, bool $forGood, bool $quietly): void
    {
        $events = $this->workHandover->heldBy($membership);
        $to = $this->workHandover->otherOwners($membership);

        if ([] === $events || ([] === $to && $forGood)) {
            $this->end($membership, self::LEFT, $user);

            return;
        }

        if ([] === $to) {
            throw $this->workHandover->nobodyChosen();
        }

        $this->workHandover->hand($membership, $events, $to, $user);
        $this->entityManager->flush();
        $this->end($membership, self::LEFT, $user);

        foreach ($quietly ? [] : $to as $owner) {
            $others = Vec\map(Vec\filter($to, static fn (Membership $other): bool => !$other->getId()->equals($owner->getId())), static fn (Membership $other): User => $other->getUser());
            $this->handoverMailer->sendOwnersTook($membership->getOrganisation(), $user, $owner->getUser(), $others, $events);
        }
    }

    /**
     * Flushed, so the membership's end does not find the role it already gave up.
     *
     * @return array{events: list<Event>, to: Membership}|null
     */
    private function handToOne(Membership $membership, ?string $handTo, User $by): ?array
    {
        $events = $this->workHandover->heldBy($membership);

        if ([] === $events) {
            return null;
        }

        $to = $this->workHandover->recipient($membership, $handTo);
        $this->workHandover->hand($membership, $events, [$to], $by);
        $this->entityManager->flush();

        return ['events' => $events, 'to' => $to];
    }

    /** @param array{events: list<Event>, to: Membership}|null $handed */
    private function tell(Membership $from, ?array $handed, User $by): void
    {
        if (null === $handed || $handed['to']->getUser()->getId()->equals($by->getId())) {
            return;
        }

        $this->handoverMailer->sendReceived($from->getOrganisation(), $from->getUser(), $handed['to']->getUser(), $handed['events']);
    }

    private function end(Membership $membership, string $action, User $by): void
    {
        $status = $membership->getStatus();
        $this->membershipMachine->move($membership, MembershipStatus::LeftOrRemoved, MembershipChannel::Settings, $by);
        $this->record($action, $membership, $by, ['status' => [$status->value, MembershipStatus::LeftOrRemoved->value]]);
        $this->entityManager->flush();
    }

    /** Somebody's membership here that has begun and not ended, a suspension past its instant ended first: a request to join is answered through JoinRequests (sc-392). */
    private function current(Organisation $organisation, string $membershipId): Membership
    {
        $this->domainSuspender->removeExpired($organisation);
        $membership = Uuid::isValid($membershipId)
            ? $this->membershipRepository->findOneBy(['id' => $membershipId, 'organisation' => $organisation])
            : null;

        if (null === $membership || MembershipStatus::LeftOrRemoved === $membership->getStatus() || MembershipStatus::PendingApproval === $membership->getStatus()) {
            throw ApiException::notFound('members.not_member');
        }

        return $membership;
    }

    private function isOwn(Membership $membership, User $by): bool
    {
        return $membership->getUser()->getId()->equals($by->getId());
    }

    /** Checked again on the locked row, as JoinRequests::answer does, so the per-minute removal and an admin never both end one suspension. */
    private function underLock(Membership $membership, callable $effect): void
    {
        $refused = $this->entityManager->wrapInTransaction(function () use ($membership, $effect): ?ApiException {
            $this->entityManager->refresh($membership, LockMode::PESSIMISTIC_WRITE);

            try {
                $effect();
            } catch (ApiException $exception) {
                return $exception;
            }

            return null;
        });

        if (null !== $refused) {
            throw $refused;
        }
    }

    /** @param array<string, array{0: mixed, 1: mixed}> $changes */
    private function record(string $action, Membership $membership, User $by, array $changes): void
    {
        $this->auditor->record($action, 'Membership', $membership->getId(), Actor::User, $by->getId(), $by->getName(), $changes);
    }
}

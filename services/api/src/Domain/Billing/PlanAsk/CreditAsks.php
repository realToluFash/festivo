<?php

declare(strict_types=1);

namespace App\Domain\Billing\PlanAsk;

use App\Domain\Billing\PlanAsk\Mail\PlanAskMailer;
use App\Entity\Organisation;
use App\Entity\User;
use App\Enum\Permission;
use App\Http\Access\Interfaces\MembershipDirectoryInterface;
use App\Http\Exception\ApiException;
use Closure;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Component\Uid\Uuid;

/** Ask an owner past too few credits (sc-114844): each owner is emailed the link to Plan and billing, from the hourly budget a plan limit's ask spends too. */
final readonly class CreditAsks
{
    public function __construct(
        private EntityManagerInterface $entityManager,
        private MembershipDirectoryInterface $membershipDirectory,
        private OwnerAsk $ownerAsk,
        private PlanAskMailer $planAskMailer,
    ) {
    }

    /** @return int how many owners the email was queued to; none when nobody could be emailed, and nothing is spent */
    public function send(Uuid $organisationId, User $by, ?string $eventId): int
    {
        $organisation = $this->entityManager->find(Organisation::class, $organisationId);

        if (null === $organisation || $organisation->isDeleted()) {
            throw ApiException::forbidden();
        }

        $grants = $this->membershipDirectory->grantsIn($by, $organisationId) ?? throw ApiException::forbidden();

        // Whoever can add credits is offered Add credits instead.
        if ($grants->holds(Permission::BillingManage)) {
            throw ApiException::forbidden();
        }

        // The roster's reminder card shows the shortfall, and its ask, to whoever can see the event's staff.
        $event = $this->ownerAsk->event($organisation, $by, $eventId, Permission::StaffRead);

        return $this->ownerAsk->send(
            $organisation,
            $by,
            fn (): Closure => function (User $owner, string $address) use ($organisation, $by, $event): void {
                $this->planAskMailer->aboutCredits($owner, $address, $organisation, $by->getName(), $event);
            },
        );
    }
}

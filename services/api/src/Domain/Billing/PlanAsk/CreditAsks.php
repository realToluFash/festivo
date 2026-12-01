<?php

declare(strict_types=1);

namespace App\Domain\Billing\PlanAsk;

use App\Domain\Billing\PlanAsk\Mail\PlanAskMailer;
use App\Entity\Event;
use App\Entity\Organisation;
use App\Entity\User;
use App\Enum\ErrorCode;
use App\Enum\Permission;
use App\Http\Access\Interfaces\MembershipDirectoryInterface;
use App\Http\Exception\ApiException;
use App\Repository\EventRepository;
use Doctrine\ORM\EntityManagerInterface;
use Psl\Iter;
use Symfony\Component\RateLimiter\RateLimiterFactoryInterface;
use Symfony\Component\Uid\Uuid;
use Symfony\Contracts\Translation\TranslatorInterface;

/** Ask an owner past too few credits (sc-114844): each owner is emailed the link to Plan and billing, from the hourly budget a plan limit's ask spends too. */
final readonly class CreditAsks
{
    public function __construct(
        private EntityManagerInterface $entityManager,
        private MembershipDirectoryInterface $membershipDirectory,
        private OwnerAddresses $ownerAddresses,
        private EventRepository $eventRepository,
        private PlanAskMailer $planAskMailer,
        private RateLimiterFactoryInterface $planAskLimiter,
        private TranslatorInterface $translator,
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

        $event = $this->event($organisation, $by, $eventId);
        // The same key as a plan limit's ask, so the two count together.
        $budget = $this->planAskLimiter->create($by->getId()->toRfc4122() . ':' . $organisationId->toRfc4122());

        $sent = $this->entityManager->wrapInTransaction(function () use ($organisation, $by, $event, $budget): int|ApiException {
            $recipients = $this->ownerAddresses->of($organisation);

            // Spent only once there is somebody to email, so an ask that sends nothing costs nothing.
            if ([] === $recipients) {
                return 0;
            }

            $spent = $budget->consume();

            if (!$spent->isAccepted()) {
                // Returned, not thrown: a throw inside the transaction closes the entity manager.
                return ApiException::tooManyAttempts('limits.plan_ask', $spent->getRetryAfter());
            }

            foreach ($recipients as [$owner, $address]) {
                $this->planAskMailer->aboutCredits($owner, $address, $organisation, $by->getName(), $event);
            }

            return Iter\count($recipients);
        });

        if ($sent instanceof ApiException) {
            throw $sent;
        }

        return $sent;
    }

    /** One the sender cannot open reads the same as one that does not exist. */
    private function event(Organisation $organisation, User $by, ?string $eventId): Event
    {
        if (null !== $eventId && Uuid::isValid($eventId)) {
            $id = Uuid::fromString($eventId);
            $event = $this->eventRepository->find($id);

            if (
                null !== $event
                && $event->getOrganisation()->getId()->equals($organisation->getId())
                && true === $this->membershipDirectory->grantsOnEvent($by, $organisation->getId(), $id)?->holds(
                    Permission::MessagesManage,
                )
            ) {
                return $event;
            }
        }

        throw ApiException::validation([[
            'propertyPath' => 'eventId',
            'message' => $this->translator->trans('validation.plan_ask_event'),
            'code' => ErrorCode::ValidationFailed->value,
        ]]);
    }
}

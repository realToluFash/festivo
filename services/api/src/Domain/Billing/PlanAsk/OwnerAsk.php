<?php

declare(strict_types=1);

namespace App\Domain\Billing\PlanAsk;

use App\Entity\Event;
use App\Entity\Organisation;
use App\Entity\User;
use App\Enum\ErrorCode;
use App\Enum\Permission;
use App\Http\Access\Interfaces\MembershipDirectoryInterface;
use App\Http\Exception\ApiException;
use App\Repository\EventRepository;
use Closure;
use Doctrine\ORM\EntityManagerInterface;
use Psl\Iter;
use Symfony\Component\RateLimiter\RateLimiterFactoryInterface;
use Symfony\Component\Uid\Uuid;
use Symfony\Contracts\Translation\TranslatorInterface;

/** What a plan limit's ask and a credits ask share: one hourly budget per person and organisation, the owners emailed, and the event named. */
final readonly class OwnerAsk
{
    public function __construct(
        private EntityManagerInterface $entityManager,
        private MembershipDirectoryInterface $membershipDirectory,
        private OwnerAddresses $ownerAddresses,
        private EventRepository $eventRepository,
        private RateLimiterFactoryInterface $planAskLimiter,
        private TranslatorInterface $translator,
    ) {
    }

    /**
     * @param Closure(): (Closure(User, string): void|null) $mail called in the transaction; the mail to each owner, or null when there is nothing to send
     *
     * @return int how many owners the email was queued to; none when nobody could be emailed, and nothing is spent
     */
    public function send(Organisation $organisation, User $by, Closure $mail): int
    {
        $budget = $this->planAskLimiter->create(
            $by->getId()->toRfc4122() . ':' . $organisation->getId()->toRfc4122(),
        );

        $sent = $this->entityManager->wrapInTransaction(function () use ($organisation, $budget, $mail): int|ApiException {
            $each = $mail();

            if (null === $each) {
                return 0;
            }

            $recipients = $this->ownerAddresses->of($organisation);

            if ([] === $recipients) {
                return 0;
            }

            // Spent only once there is somebody to email, so an ask that sends nothing costs nothing.
            $spent = $budget->consume();

            if (!$spent->isAccepted()) {
                // Returned, not thrown: a throw inside the transaction closes the entity manager.
                return ApiException::tooManyAttempts('limits.plan_ask', $spent->getRetryAfter());
            }

            foreach ($recipients as [$owner, $address]) {
                $each($owner, $address);
            }

            return Iter\count($recipients);
        });

        if ($sent instanceof ApiException) {
            throw $sent;
        }

        return $sent;
    }

    /** One the sender cannot open reads the same as one that does not exist. */
    public function event(Organisation $organisation, User $by, ?string $eventId, Permission $needed): Event
    {
        if (null !== $eventId && Uuid::isValid($eventId)) {
            $id = Uuid::fromString($eventId);
            $event = $this->eventRepository->find($id);

            if (
                null !== $event
                && $event->getOrganisation()->getId()->equals($organisation->getId())
                && true === $this->membershipDirectory->grantsOnEvent($by, $organisation->getId(), $id)?->holds($needed)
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

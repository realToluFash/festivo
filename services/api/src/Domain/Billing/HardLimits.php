<?php

declare(strict_types=1);

namespace App\Domain\Billing;

use App\Domain\Billing\Catalogue\Catalogue;
use App\Domain\Billing\Catalogue\Model\Allowance;
use App\Domain\Billing\Interfaces\HardLimitsInterface;
use App\Domain\Billing\PlanChange\Contracts;
use App\Domain\User\Mail\UserMailer;
use App\Entity\Event;
use App\Entity\Organisation;
use App\Entity\SupportOverride;
use App\Entity\User;
use App\Enum\CatalogueLimit;
use App\Enum\ErrorCode;
use App\Enum\Plan;
use App\Http\Exception\ApiException;
use App\Repository\EventRepository;
use App\Repository\GuestRepository;
use App\Repository\InvitationRepository;
use App\Repository\MembershipRepository;
use App\Repository\SubscriptionRepository;
use App\Repository\SupportOverrideRepository;
use DateTimeImmutable;
use DateTimeInterface;
use DateTimeZone;
use Doctrine\DBAL\LockMode;
use Doctrine\ORM\EntityManagerInterface;
use LogicException;
use Psl\Iter;
use Psl\Math;
use Psl\Type;
use Psl\Vec;
use Psr\Clock\ClockInterface;
use Symfony\Bundle\SecurityBundle\Security;
use Symfony\Contracts\Translation\TranslatorInterface;

/** Counts what each limit counts, against the organisation's entitlement (sc-3927, sc-3928); the ceiling is the one number no plan sets. */
final readonly class HardLimits implements HardLimitsInterface
{
    public const int EVENT_CAPACITY = 10_000;

    public function __construct(
        private Entitlements $entitlements,
        private EventRepository $eventRepository,
        private GuestRepository $guestRepository,
        private MembershipRepository $membershipRepository,
        private InvitationRepository $invitationRepository,
        private EntityManagerInterface $entityManager,
        private TranslatorInterface $translator,
        private ClockInterface $clock,
        private SubscriptionRepository $subscriptionRepository,
        private Contracts $contracts,
        private Catalogue $catalogue,
        private SupportOverrideRepository $supportOverrideRepository,
        private UserMailer $userMailer,
        private Security $security,
    ) {
    }

    /** People per event as a person is told them: a plan with no limit of its own, or one above the ceiling, reads the ceiling (sc-223959). */
    public static function peopleAllowed(?int $planAllows): int
    {
        return Math\minva(self::EVENT_CAPACITY, $planAllows ?? self::EVENT_CAPACITY);
    }

    public function requireLiveRoom(Organisation $organisation): void
    {
        [$plan, $allowance] = $this->allowance($organisation, CatalogueLimit::LiveEvents);

        if ($allowance->isUnlimited()) {
            return;
        }

        $this->entityManager->lock($organisation, LockMode::PESSIMISTIC_WRITE);
        $now = $this->clock->now();
        $used = $this->eventRepository->countActiveIn($organisation, $now);

        if ($allowance->covers($used + 1)) {
            return;
        }

        $first = $this->eventRepository->findFirstToCloseIn($organisation, $now);
        $raise = $this->raiseOf($organisation, CatalogueLimit::LiveEvents, $allowance);

        if (null !== $first && $used - 1 >= self::allowedAt($first->getEndsAt(), $allowance, $raise)) {
            $first = null;
        }

        throw $this->reached($organisation, CatalogueLimit::LiveEvents, $plan, $used, $allowance, 'event.plan_limit', [
            'event' => null === $first ? null : [
                'id' => $first->getId()->toRfc4122(),
                'name' => $first->getName(),
                'endsAt' => $first->getEndsAt()->setTimezone(new DateTimeZone($first->getTimeZone()))->format(DateTimeInterface::ATOM),
                'timeZone' => $first->getTimeZone(),
            ],
        ]);
    }

    public function requirePeopleRoom(Event $event, int $adding): void
    {
        if ($adding <= 0) {
            return;
        }

        $this->requireRoom($event->getOrganisation(), $this->guestRepository->countPeople($event), $adding, 'guest.capacity_reached', 'guest.plan_limit');
    }

    public function peopleRoom(Event $event): array
    {
        $organisation = $event->getOrganisation();
        [$plan, $allowance] = $this->allowance($organisation, CatalogueLimit::GuestsPerEvent);
        $raised = $this->raisedMember($organisation, CatalogueLimit::GuestsPerEvent, $allowance);
        $onContract = $this->onContract($organisation);

        return [
            'plan' => $plan->value,
            'allowed' => $allowance->amount,
            'people' => $this->guestRepository->countPeople($event),
            'raised' => $raised,
            'organisationId' => $organisation->getId()->toRfc4122(),
            'onContract' => $onContract,
            ...$this->peopleCapacity($organisation, null !== $raised || $onContract),
        ];
    }

    public function requireRoomForCopy(Organisation $organisation, int $people): void
    {
        if ($people <= 0) {
            return;
        }

        $this->requireRoom($organisation, 0, $people, 'event.copy_capacity_reached', 'event.copy_plan_limit');
    }

    public function requireSeatToInvite(Organisation $organisation): void
    {
        $this->requireSeatToAdd($organisation, 'members.plan_limit_seats');
    }

    public function requireSeatToApprove(Organisation $organisation): void
    {
        $this->requireSeatToAdd($organisation, 'members.approve_plan_limit_seats');
    }

    public function requireSeatToRestore(Organisation $organisation): void
    {
        $this->requireSeatToAdd($organisation, 'members.restore_plan_limit_seats');
    }

    public function requireSeatToAccept(Organisation $organisation): void
    {
        [$plan, $allowance] = $this->allowance($organisation, CatalogueLimit::TeamSeats);

        if ($allowance->isUnlimited()) {
            return;
        }

        $used = $this->seatsTaken($organisation);

        if ($allowance->covers($used)) {
            return;
        }

        throw new ApiException(
            ErrorCode::PlanLimitReached,
            $this->translator->trans('invitations.seats_in_use', ['organisation' => $organisation->getName()]),
            members: [...$this->members($organisation, CatalogueLimit::TeamSeats, $plan, $used, $allowance), 'organisation' => $organisation->getName()],
        );
    }

    /** The ceiling first: no plan lifts it, so offering Change plan for it would lift nothing. */
    private function requireRoom(Organisation $organisation, int $people, int $adding, string $overCeiling, string $overPlan): void
    {
        if ($people + $adding > self::EVENT_CAPACITY) {
            throw new ApiException(
                ErrorCode::EventCapacityReached,
                $this->translator->trans($overCeiling, ['ceiling' => self::EVENT_CAPACITY, 'count' => $adding]),
                members: ['ceiling' => self::EVENT_CAPACITY, 'onEvent' => $people, 'adding' => $adding],
            );
        }

        [$plan, $allowance] = $this->allowance($organisation, CatalogueLimit::GuestsPerEvent);

        if ($allowance->covers($people + $adding)) {
            return;
        }

        throw $this->reached($organisation, CatalogueLimit::GuestsPerEvent, $plan, $people, $allowance, $overPlan, ['adding' => $adding]);
    }

    private function requireSeatToAdd(Organisation $organisation, string $key): void
    {
        [$plan, $allowance] = $this->allowance($organisation, CatalogueLimit::TeamSeats);

        if ($allowance->isUnlimited()) {
            return;
        }

        $used = $this->seatsTaken($organisation);

        if ($allowance->covers($used + 1)) {
            return;
        }

        throw $this->reached($organisation, CatalogueLimit::TeamSeats, $plan, $used, $allowance, $key);
    }

    public function seatsUsed(Organisation $organisation): int
    {
        return $this->membershipRepository->countActiveIn($organisation) + $this->invitationRepository->countPendingIn($organisation, $this->clock->now());
    }

    public function standing(Organisation $organisation, CatalogueLimit $limit, ?Event $event): array
    {
        $now = $this->clock->now();
        [$plan, $allowance] = $this->allowance($organisation, $limit);
        $raise = $this->raiseOf($organisation, $limit, $allowance, $now);
        $used = match ($limit) {
            CatalogueLimit::LiveEvents => $this->eventRepository->countActiveIn($organisation, $now),
            CatalogueLimit::GuestsPerEvent => $this->guestRepository->countPeople(Type\instance_of(Event::class)->coerce($event)),
            CatalogueLimit::TeamSeats => $this->seatsUsed($organisation),
            default => throw new LogicException('Only a hard limit has a standing.'),
        };

        return [
            'plan' => $plan->value,
            'used' => $used,
            'allowed' => $allowance->amount,
            'raised' => null === $raise ? null : [
                'planAllowed' => $raise['planAllowed'],
                'endsAt' => $raise['override']->getEndsAt(),
            ],
        ];
    }

    /** Taken under a lock on the organisation, held to the end of the caller's transaction. */
    private function seatsTaken(Organisation $organisation): int
    {
        $this->entityManager->lock($organisation, LockMode::PESSIMISTIC_WRITE);

        return $this->seatsUsed($organisation);
    }

    /** @return array{Plan, Allowance} */
    private function allowance(Organisation $organisation, CatalogueLimit $limit): array
    {
        $entitlement = $this->entitlements->of($organisation->getId());

        return [$entitlement->plan, $entitlement->terms->limit($limit)->allowance];
    }

    /** @param array<string, mixed> $extra */
    private function reached(Organisation $organisation, CatalogueLimit $limit, Plan $plan, int $used, Allowance $allowance, string $key, array $extra = []): ApiException
    {
        $raised = $this->raisedMember($organisation, $limit, $allowance);
        $parameters = ['limit' => $allowance->amount ?? 0, 'count' => $extra['adding'] ?? $used, 'plan' => $plan->label($this->translator)];
        $members = $this->members($organisation, $limit, $plan, $used, $allowance);
        $lift = null === $raised && !$members['onContract']
            ? $this->limitLift($organisation, $limit, $used + Type\int()->coerce($extra['adding'] ?? 1))
            : null;

        return new ApiException(
            ErrorCode::PlanLimitReached,
            null === $raised
                ? $this->translator->trans($key, $parameters)
                : $this->translator->trans(self::raisedKey($key), [
                    ...$parameters,
                    'planLimit' => $raised['planAllowed'],
                    'until' => $raised['until'],
                ]),
            members: [
                ...$members,
                'raised' => $raised,
                'lift' => $lift,
                ...(CatalogueLimit::GuestsPerEvent === $limit
                    ? $this->peopleCapacity($organisation, null !== $raised || $members['onContract'])
                    : []),
                ...$extra,
            ],
        );
    }

    /** @return array{ceiling: int, higherAllowances: list<array{plan: string, allowed: int}>} */
    private function peopleCapacity(Organisation $organisation, bool $fixed): array
    {
        $options = [];
        if (!$fixed) {
            $subscription = $this->subscriptionRepository->findCurrentOf($organisation->getId());
            $options = Vec\map(
                $this->catalogue->soldTo($subscription)->higherAllowances($subscription->getPlan(), CatalogueLimit::GuestsPerEvent),
                static fn (array $option): array => ['plan' => $option['plan'], 'allowed' => self::peopleAllowed($option['allowed'])],
            );
        }

        return ['ceiling' => self::EVENT_CAPACITY, 'higherAllowances' => $options];
    }

    /** @return ?array{plan: string, allowed: ?int} */
    public function limitLift(Organisation $organisation, CatalogueLimit $limit, int $needed): ?array
    {
        if (CatalogueLimit::GuestsPerEvent === $limit && $needed > self::EVENT_CAPACITY) {
            return null;
        }

        $subscription = $this->subscriptionRepository->findCurrentOf($organisation->getId());

        $lift = $this->catalogue->soldTo($subscription)->limitLift($subscription->getPlan(), $limit, $needed);

        return null === $lift || CatalogueLimit::GuestsPerEvent !== $limit
            ? $lift
            : ['plan' => $lift['plan'], 'allowed' => self::peopleAllowed($lift['allowed'])];
    }

    /** @return ?array{planAllowed: int, endsAt: string, until: string} */
    private function raisedMember(Organisation $organisation, CatalogueLimit $limit, Allowance $allowance): ?array
    {
        $raise = $this->raiseOf($organisation, $limit, $allowance);
        if (null === $raise) {
            return null;
        }

        $endsAt = $raise['override']->getEndsAt();

        return [
            'planAllowed' => $raise['planAllowed'],
            'endsAt' => $endsAt->format(DateTimeInterface::ATOM),
            'until' => $this->until($endsAt),
        ];
    }

    private static function raisedKey(string $key): string
    {
        return match ($key) {
            'event.plan_limit' => 'event.plan_limit_raised',
            'guest.plan_limit' => 'guest.plan_limit_raised',
            'event.copy_plan_limit' => 'event.copy_plan_limit_raised',
            'members.plan_limit_seats' => 'members.plan_limit_seats_raised',
            'members.approve_plan_limit_seats' => 'members.approve_plan_limit_seats_raised',
            'members.restore_plan_limit_seats' => 'members.restore_plan_limit_seats_raised',
            default => throw new LogicException('Only a plan limit has a raised refusal.'),
        };
    }

    /**
     * Support's override when its value is the one in force (sc-169213): a plan that gives as much or more has overtaken it.
     *
     * @return ?array{override: SupportOverride, planAllowed: int}
     */
    private function raiseOf(Organisation $organisation, CatalogueLimit $limit, Allowance $allowance, ?DateTimeImmutable $at = null): ?array
    {
        $subscription = $this->subscriptionRepository->findCurrentOf($organisation->getId());
        $planAllowed = $this->catalogue->soldTo($subscription)->plan($subscription->getPlan())->limit($limit)->allowance->amount;

        if (null === $planAllowed || null === $allowance->amount || $allowance->amount <= $planAllowed) {
            return null;
        }

        $override = Iter\search(
            $this->supportOverrideRepository->findActiveOf($organisation->getId(), $at ?? $this->clock->now()),
            static fn (SupportOverride $active): bool => $limit === $active->getLimit() && $active->getValue() === $allowance->amount,
        );

        return null === $override ? null : ['override' => $override, 'planAllowed' => $planAllowed];
    }

    /** @param ?array{override: SupportOverride, planAllowed: int} $raise */
    private static function allowedAt(DateTimeImmutable $at, Allowance $allowance, ?array $raise): int
    {
        if (null === $raise) {
            return $allowance->amount ?? 0;
        }

        return $at < $raise['override']->getEndsAt() ? $allowance->amount ?? 0 : $raise['planAllowed'];
    }

    /** The override's last minute as its start email writes it, for the caller. */
    private function until(DateTimeImmutable $endsAt): string
    {
        $lastMinute = $endsAt->modify('-1 minute');
        $caller = $this->security->getUser();

        return $caller instanceof User
            ? $this->userMailer->deadline($lastMinute, $caller, $this->userMailer->answeredFormattingLocale())
            : $this->userMailer->deadlineInUtc($lastMinute, $this->userMailer->answeredFormattingLocale());
    }

    /**
     * The organisation and whether it is on a contract go too: Ask an owner names the first and never shows on the second (sc-100169).
     *
     * @return array{limit: string, plan: string, used: int, allowed: int, organisationId: string, onContract: bool}
     */
    private function members(Organisation $organisation, CatalogueLimit $limit, Plan $plan, int $used, Allowance $allowance): array
    {
        return [
            'limit' => $limit->value,
            'plan' => $plan->value,
            'used' => $used,
            'allowed' => $allowance->amount ?? 0,
            'organisationId' => $organisation->getId()->toRfc4122(),
            'onContract' => $this->onContract($organisation),
        ];
    }

    private function onContract(Organisation $organisation): bool
    {
        return $this->contracts->covers($this->subscriptionRepository->findCurrentOf($organisation->getId()));
    }
}

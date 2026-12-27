<?php

declare(strict_types=1);

namespace App\Domain\Organisation\Controller;

use App\Domain\Organisation\Members\OwnerCheck;
use App\Domain\Organisation\Retention\GuestDataRetentions;
use App\Domain\Organisation\Retention\Model\RunEvent;
use App\Domain\User\Mail\UserMailer;
use App\Entity\GuestDataHold;
use App\Entity\GuestDataRetention;
use App\Entity\Organisation;
use App\Entity\User;
use App\Enum\ErrorCode;
use App\Enum\Permission;
use App\Enum\PlanFeature;
use App\Http\Access\Policy\InOrganisation;
use App\Http\Exception\ApiException;
use App\Http\Input;
use App\Repository\OrganisationRepository;
use DateTimeImmutable;
use Psl\Dict;
use Psl\Type;
use Psl\Vec;
use Psr\Clock\ClockInterface;
use Symfony\Bundle\SecurityBundle\Security;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\Routing\Attribute\Route;

/** Settings › Data and control › Delete guest data after an event (sc-30194), for an Owner or an Admin; a Member is refused, and off Enterprise every change is refused `plan_required` by the access layer. Never on Enterprise, it reads the fixed period and its next run (sc-150569). */
#[InOrganisation(Permission::OrganisationManage, feature: PlanFeature::GuestDataDeletion)]
final readonly class GuestDataRetentionController
{
    public function __construct(
        private Security $security,
        private OrganisationRepository $organisationRepository,
        private GuestDataRetentions $guestDataRetentions,
        private OwnerCheck $ownerCheck,
        private UserMailer $userMailer,
        private ClockInterface $clock,
    ) {
    }

    #[Route('/api/orgs/{organisationId}/guest-data-retention', name: 'orgs_guest_data_retention', methods: ['GET'])]
    public function show(string $organisationId): JsonResponse
    {
        return new JsonResponse($this->page($this->organisation($organisationId)));
    }

    /** `periodDays` null is Off. Refused `owner_required` to an Admin. */
    #[Route('/api/orgs/{organisationId}/guest-data-retention', name: 'orgs_guest_data_retention_set', methods: ['PUT'])]
    public function set(Request $request, string $organisationId): JsonResponse
    {
        $organisation = $this->organisation($organisationId);
        $body = Input::body($request, Type\shape(['periodDays' => Type\nullable(Type\int())]));
        $this->guestDataRetentions->setPeriod($organisation, $this->user(), $body['periodDays']);

        return new JsonResponse($this->page($organisation));
    }

    #[Route('/api/orgs/{organisationId}/guest-data-retention/holds', name: 'orgs_guest_data_retention_hold', methods: ['POST'])]
    public function hold(Request $request, string $organisationId): JsonResponse
    {
        $organisation = $this->organisation($organisationId);
        $body = Input::body($request, Type\shape(['eventId' => Type\string(), 'reason' => Type\string()]));
        $this->guestDataRetentions->hold($organisation, $this->user(), $body['eventId'], $body['reason']);

        return new JsonResponse($this->page($organisation));
    }

    #[Route('/api/orgs/{organisationId}/guest-data-retention/holds/{eventId}', name: 'orgs_guest_data_retention_release', methods: ['DELETE'])]
    public function release(string $organisationId, string $eventId): JsonResponse
    {
        $organisation = $this->organisation($organisationId);
        $this->guestDataRetentions->release($organisation, $this->user(), $eventId);

        return new JsonResponse($this->page($organisation));
    }

    /** @return array<string, mixed> each instant twice: as it is, and written in the reader's own zone (sc-868) */
    private function page(Organisation $organisation): array
    {
        $user = $this->user();
        $retention = $this->guestDataRetentions->retentionOf($organisation);
        $fixed = $this->guestDataRetentions->hasFixedPeriod($organisation);
        $unlocked = !$fixed && $this->guestDataRetentions->unlocked($organisation);
        $runAt = match (true) {
            $fixed => $retention?->getRunAt() ?? $this->guestDataRetentions->runAfter(null === $retention ? $organisation->getCreatedAt() : $this->clock->now()),
            $unlocked => $retention?->getRunAt(),
            default => null,
        };
        $events = null === $retention ? [] : $this->guestDataRetentions->nextRunEvents($retention);

        if (null !== $retention && null !== $runAt && [] === $events) {
            $followingAt = $this->guestDataRetentions->runAfter($runAt);
            $projected = $this->guestDataRetentions->projectedEvents($retention, $followingAt);
            [$runAt, $events] = [] === $projected ? [$runAt, []] : [$followingAt, $projected];
        }

        [$firstRunAt, $firstRuns] = $this->guestDataRetentions->firstRuns($organisation);
        $event = fn (RunEvent $event): array => [
            'id' => $event->id,
            'name' => $event->name,
            'endedAt' => $event->endedAt->format(\DATE_ATOM),
            'ended' => $this->userMailer->day($event->endedAt, $user, $this->userMailer->formattingLocaleFor($user), year: true),
            'guests' => $event->guests,
            'staffing' => $event->staffing,
            'service' => $event->service,
            'serviceReport' => $event->serviceReport,
            'door' => $event->door,
        ];

        return [
            'plan' => match (true) {
                $unlocked => 'enterprise',
                $this->guestDataRetentions->isConfigured($organisation) => 'left',
                default => 'free',
            },
            ...$this->instant('leftEnterpriseAt', 'leftEnterprise', $unlocked ? null : $retention?->getLeftEnterpriseAt(), $user),
            'ownerChanges' => $this->ownerCheck->holds($organisation, $user),
            'periodDays' => $fixed ? GuestDataRetention::FIXED_DAYS : $retention?->getPeriodDays(),
            'nextRun' => null === $runAt ? null : [
                ...$this->instant('at', 'written', $runAt, $user),
                ...$this->instant('followingAt', 'following', $this->guestDataRetentions->runAfter($runAt), $user),
                'events' => Vec\map($events, $event),
            ],
            'firstRun' => $unlocked ? [
                ...$this->instant('at', 'written', $firstRunAt, $user),
                'events' => Dict\map($firstRuns, static fn (array $events): array => Vec\map($events, $event)),
            ] : null,
            'held' => Vec\map($this->guestDataRetentions->holds($organisation), fn (GuestDataHold $hold): array => [
                'eventId' => $hold->getEvent()->getId()->toRfc4122(),
                'name' => $hold->getEvent()->getName(),
                'by' => $hold->getHeldByName(),
                ...$this->instant('heldAt', 'held', $hold->getHeldAt(), $user),
                'reason' => $hold->getReason(),
            ]),
        ];
    }

    /** @return array<string, ?string> */
    private function instant(string $atKey, string $writtenKey, ?DateTimeImmutable $at, User $user): array
    {
        return [
            $atKey => $at?->format(\DATE_ATOM),
            $writtenKey => null === $at ? null : $this->userMailer->deadline($at, $user, $this->userMailer->formattingLocaleFor($user)),
        ];
    }

    private function organisation(string $id): Organisation
    {
        return $this->organisationRepository->find($id) ?? throw ApiException::notFound('access.not_found');
    }

    private function user(): User
    {
        $user = $this->security->getUser();

        return $user instanceof User ? $user : throw new ApiException(ErrorCode::Unauthenticated, 'access.sign_in');
    }
}

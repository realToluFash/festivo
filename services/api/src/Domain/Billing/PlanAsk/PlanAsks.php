<?php

declare(strict_types=1);

namespace App\Domain\Billing\PlanAsk;

use App\Domain\Billing\Interfaces\HardLimitsInterface;
use App\Domain\Billing\PlanAsk\Mail\PlanAskMailer;
use App\Domain\Billing\PlanAsk\Model\AskedBy;
use App\Entity\Event;
use App\Entity\Organisation;
use App\Entity\User;
use App\Enum\CatalogueLimit;
use App\Enum\ErrorCode;
use App\Enum\InvitationStatus;
use App\Enum\Permission;
use App\Enum\Plan;
use App\Enum\PlanFeature;
use App\Http\Access\Interfaces\MembershipDirectoryInterface;
use App\Http\Access\Interfaces\PlanFeaturesInterface;
use App\Http\Exception\ApiException;
use App\Repository\InvitationRepository;
use Closure;
use Doctrine\ORM\EntityManagerInterface;
use Psl\Iter;
use Psr\Clock\ClockInterface;
use Symfony\Component\Uid\Uuid;
use Symfony\Contracts\Translation\TranslatorInterface;

/** Ask an owner (sc-100169): somebody refused by a plan limit has each owner emailed the link to Compare plans. */
final readonly class PlanAsks
{
    /** The limits a refusal can name; the ceiling is no plan's limit. */
    private const array LIMITS = [
        CatalogueLimit::LiveEvents,
        CatalogueLimit::GuestsPerEvent,
        CatalogueLimit::TeamSeats,
    ];

    public function __construct(
        private EntityManagerInterface $entityManager,
        private MembershipDirectoryInterface $membershipDirectory,
        private OwnerAsk $ownerAsk,
        private InvitationRepository $invitationRepository,
        private HardLimitsInterface $hardLimits,
        private PlanFeaturesInterface $planFeatures,
        private PlanAskMailer $planAskMailer,
        private TranslatorInterface $translator,
        private ClockInterface $clock,
    ) {
    }

    public function sendForFeature(Uuid $organisationId, User $by, PlanFeature $feature, ?Event $event = null): int
    {
        $organisation = $this->entityManager->find(Organisation::class, $organisationId);

        if (null === $organisation || $organisation->isDeleted()) {
            throw ApiException::forbidden();
        }

        return $this->ownerAsk->send($organisation, $by, function () use ($organisation, $by, $feature, $event): ?Closure {
            $organisationId = $organisation->getId();
            $unlocked = null === $event
                ? $this->planFeatures->unlocks($organisationId, $feature)
                : $this->planFeatures->unlocksOn($event, $feature);
            $plan = $unlocked ? null : $this->planFeatures->availableOn($organisationId, $feature);

            return null === $plan ? null : function (User $owner, string $address) use ($organisation, $by, $feature, $plan): void {
                $this->planAskMailer->aboutFeature($owner, $address, $organisation, $by->getName(), $feature, $plan);
            };
        });
    }

    /** @return int how many owners the email was queued to */
    public function send(Uuid $organisationId, User $by, string $limit, ?string $eventId, ?int $needed = null): int
    {
        $organisation = $this->entityManager->find(Organisation::class, $organisationId);

        if (null === $organisation || $organisation->isDeleted()) {
            throw ApiException::forbidden();
        }

        $asker = $this->asker($organisation, $by);
        $met = $this->limit($limit);

        // An invitee is refused at acceptance, which only the team seats do.
        if ($asker->invitee && CatalogueLimit::TeamSeats !== $met) {
            throw ApiException::forbidden();
        }

        $event = CatalogueLimit::GuestsPerEvent === $met
            ? $this->ownerAsk->event($organisation, $by, $eventId, Permission::EventsRead)
            : null;

        return $this->ownerAsk->send($organisation, $by, function () use ($organisation, $asker, $met, $event, $needed): ?Closure {
            $standing = $this->hardLimits->standing($organisation, $met, $event);

            // A plan with no such limit has no figures to put in the email, so nobody is sent it.
            if (null === $standing['allowed']) {
                return null;
            }

            $lift = !$asker->invitee && null === $standing['raised'] && null !== $needed && $needed > $standing['allowed']
                ? $this->hardLimits->limitLift($organisation, $met, $needed)
                : null;

            return function (User $owner, string $address) use ($organisation, $asker, $met, $event, $standing, $lift): void {
                $this->planAskMailer->send(
                    $owner,
                    $address,
                    $organisation,
                    $asker,
                    $met,
                    $standing['plan'],
                    $standing['used'],
                    $standing['allowed'],
                    $event,
                    $standing['raised'],
                    null === $lift ? null : Plan::from($lift['plan']),
                );
            };
        });
    }

    private function asker(Organisation $organisation, User $by): AskedBy
    {
        if (null !== $this->membershipDirectory->grantsIn($by, $organisation->getId())) {
            return AskedBy::member($by->getName());
        }

        foreach ($by->getEmailAddresses() as $address) {
            if (!$address->isVerified()) {
                continue;
            }

            $invitation = $this->invitationRepository->findPending($organisation, $address->getAddress());

            if (null !== $invitation && InvitationStatus::Pending === $invitation->getStatusAt($this->clock->now())) {
                return AskedBy::invitee($invitation->getEmail());
            }
        }

        throw ApiException::forbidden();
    }

    private function limit(string $limit): CatalogueLimit
    {
        $met = CatalogueLimit::tryFrom($limit);

        if (null === $met || !Iter\contains(self::LIMITS, $met)) {
            throw $this->invalid('limit', 'validation.plan_ask_limit');
        }

        return $met;
    }

    private function invalid(string $field, string $message): ApiException
    {
        return ApiException::validation([[
            'propertyPath' => $field,
            'message' => $this->translator->trans($message),
            'code' => ErrorCode::ValidationFailed->value,
        ]]);
    }
}

<?php

declare(strict_types=1);

namespace App\Domain\Billing\PlanAsk;

use App\Domain\Billing\PlanAsk\Mail\PlanAskMailer;
use App\Domain\Billing\PlanAsk\Model\LockedPage;
use App\Entity\User;
use App\Http\Access\Interfaces\PlanFeaturesInterface;
use App\Http\Exception\ApiException;
use App\Repository\SubscriptionRepository;
use Doctrine\DBAL\LockMode;
use Doctrine\ORM\EntityManagerInterface;
use Psl\Iter;
use Psr\Clock\ClockInterface;
use Symfony\Component\Uid\Uuid;

/** Ask an owner from a locked Enterprise page (sc-72241): the owners are emailed at most once in 24 hours for an organisation, whichever page and whichever admin. */
final readonly class EnterpriseAsks
{
    private const string WINDOW = '-24 hours';

    public function __construct(
        private EntityManagerInterface $entityManager,
        private SubscriptionRepository $subscriptionRepository,
        private PlanFeaturesInterface $planFeatures,
        private OwnerAddresses $ownerAddresses,
        private PlanAskMailer $planAskMailer,
        private ClockInterface $clock,
    ) {
    }

    /** @return array{sent: bool, owners: int} not sent, with the owners an earlier ask went to, within 24 hours of it; no owners when nobody could be emailed */
    public function send(Uuid $organisationId, User $by, LockedPage $page): array
    {
        if ($this->planFeatures->unlocks($organisationId, $page->feature())) {
            throw ApiException::forbidden();
        }

        $subscription = $this->subscriptionRepository->findCurrentOf($organisationId);

        return $this->entityManager->wrapInTransaction(function () use ($subscription, $by, $page): array {
            // Locked and read again, so two admins pressing at once send one email.
            $this->entityManager->refresh($subscription, LockMode::PESSIMISTIC_WRITE);
            $organisation = $subscription->getOrganisation();
            $recipients = $this->ownerAddresses->of($organisation);
            $now = $this->clock->now();
            $last = $subscription->getEnterpriseAskSentAt();

            if (null !== $last && $last > $now->modify(self::WINDOW)) {
                return ['sent' => false, 'owners' => Iter\count($recipients)];
            }

            // Nobody to email starts no 24 hours, so the ask can be pressed again.
            if ([] === $recipients) {
                return ['sent' => false, 'owners' => 0];
            }

            $subscription->setEnterpriseAskSentAt($now);

            foreach ($recipients as [$owner, $address]) {
                $this->planAskMailer->aboutEnterprise($owner, $address, $organisation, $by->getName(), $page);
            }

            return ['sent' => true, 'owners' => Iter\count($recipients)];
        });
    }
}
